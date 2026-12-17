import crypto from "node:crypto";
import { ChatChannel, User, UserNotification } from "../models/index.js";

// Map<userId, Set<{ res: express.Response, tabId: string, lastPingMs: number }>>
const sseClientsByUser = new Map();
// Map<userId, Map<tabId, number>> for tabs actively heartbeating even while SSE reconnects
const activeHeartbeatsByUser = new Map();
// Track last time we persisted automatic active-session seconds per user
const lastActivePersistByUser = new Map();

function getTodayIstString() {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function persistActiveTimeTick(uid) {
  const now = Date.now();
  const prevMs = lastActivePersistByUser.get(uid) || 0;
  if (!prevMs) {
    lastActivePersistByUser.set(uid, now);
    return;
  }
  const elapsedSec = Math.floor((now - prevMs) / 1000);
  if (elapsedSec < 15) return; // debounce writes to at most once every 15s
  lastActivePersistByUser.set(uid, now);
  const deltaSec = Math.min(45, elapsedSec); // cap single tick at 45s so sleep doesn't inflate
  const todayStr = getTodayIstString();
  try {
    const u = await User.findById(uid).select("activeTodayDate activeTodaySeconds activeTotalSeconds").lean();
    if (!u) return;
    const isSameDay = u.activeTodayDate === todayStr;
    const nextTodaySec = (isSameDay ? Number(u.activeTodaySeconds) || 0 : 0) + deltaSec;
    const nextTotalSec = (Number(u.activeTotalSeconds) || 0) + deltaSec;
    await User.updateOne(
      { _id: uid },
      {
        $set: {
          activeTodayDate: todayStr,
          activeTodaySeconds: nextTodaySec,
          activeTotalSeconds: nextTotalSec,
          lastSeenAt: new Date().toISOString(),
        },
      }
    );
  } catch {}
}

function hasActiveTabs(uid) {
  const sseBucket = sseClientsByUser.get(uid);
  const now = Date.now();
  if (sseBucket) {
    for (const entry of sseBucket) {
      if (!entry.res.writableEnded && !entry.res.destroyed && now - entry.lastPingMs <= 50000) {
        return true;
      }
    }
  }
  const hbBucket = activeHeartbeatsByUser.get(uid);
  if (hbBucket) {
    for (const ts of hbBucket.values()) {
      if (now - ts <= 45000) return true;
    }
  }
  return false;
}

export function isUserOnline(userId) {
  const uid = String(userId || "");
  if (!uid) return false;
  return hasActiveTabs(uid);
}

export function getOnlineUserIds() {
  const ids = new Set();
  for (const uid of sseClientsByUser.keys()) {
    if (hasActiveTabs(uid)) ids.add(uid);
  }
  for (const uid of activeHeartbeatsByUser.keys()) {
    if (hasActiveTabs(uid)) ids.add(uid);
  }
  return Array.from(ids);
}

export async function recordUserLastSeen(userId, online = null) {
  const uid = String(userId || "");
  if (!uid) return "";
  const nowIso = new Date().toISOString();
  try {
    await User.updateOne({ _id: uid }, { $set: { lastSeenAt: nowIso } });
  } catch {}
  if (online !== null) {
    pushToUsers("*", "user_presence", {
      userId: uid,
      online: Boolean(online),
      lastSeenAt: nowIso,
    });
  }
  return nowIso;
}

export function touchUserPresence(userId, { tabId = "", online = true } = {}) {
  const uid = String(userId || "");
  if (!uid) return false;
  const cleanTab = String(tabId || "default");
  const wasOnline = hasActiveTabs(uid);

  if (online) {
    const now = Date.now();
    if (!activeHeartbeatsByUser.has(uid)) {
      activeHeartbeatsByUser.set(uid, new Map());
    }
    activeHeartbeatsByUser.get(uid).set(cleanTab, now);
    const sseBucket = sseClientsByUser.get(uid);
    if (sseBucket) {
      for (const entry of sseBucket) {
        if (!tabId || entry.tabId === cleanTab) {
          entry.lastPingMs = now;
        }
      }
    }
    void persistActiveTimeTick(uid);
    if (!wasOnline) {
      void recordUserLastSeen(uid, true);
    }
    return true;
  }

  // Immediate explicit offline (tab close / sendBeacon)
  const hbBucket = activeHeartbeatsByUser.get(uid);
  if (hbBucket) {
    if (tabId) hbBucket.delete(cleanTab);
    else hbBucket.clear();
    if (hbBucket.size === 0) activeHeartbeatsByUser.delete(uid);
  }
  const sseBucket = sseClientsByUser.get(uid);
  if (sseBucket) {
    for (const entry of Array.from(sseBucket)) {
      if (!tabId || entry.tabId === cleanTab) {
        sseBucket.delete(entry);
        try {
          entry.res.end();
        } catch {}
      }
    }
    if (sseBucket.size === 0) sseClientsByUser.delete(uid);
  }
  const stillOnline = hasActiveTabs(uid);
  if (!stillOnline) {
    lastActivePersistByUser.delete(uid);
  }
  if (wasOnline && !stillOnline) {
    void recordUserLastSeen(uid, false);
  }
  return stillOnline;
}

export function disconnectUserPresence(userId) {
  touchUserPresence(userId, { tabId: "", online: false });
}

export function addSseClient(userId, res, tabId = "") {
  const uid = String(userId || "");
  if (!uid) return () => {};
  const cleanTab = String(tabId || `tab-${Date.now().toString(36)}`);
  if (!sseClientsByUser.has(uid)) {
    sseClientsByUser.set(uid, new Set());
  }
  const bucket = sseClientsByUser.get(uid);
  const wasOnline = hasActiveTabs(uid);
  const entry = { res, tabId: cleanTab, lastPingMs: Date.now() };
  bucket.add(entry);

  if (!activeHeartbeatsByUser.has(uid)) {
    activeHeartbeatsByUser.set(uid, new Map());
  }
  activeHeartbeatsByUser.get(uid).set(cleanTab, Date.now());

  if (!wasOnline) {
    void recordUserLastSeen(uid, true);
  }

  return () => {
    bucket.delete(entry);
    if (bucket.size === 0) {
      sseClientsByUser.delete(uid);
    }
    const hb = activeHeartbeatsByUser.get(uid);
    if (hb) {
      hb.delete(cleanTab);
      if (hb.size === 0) activeHeartbeatsByUser.delete(uid);
    }
    if (!hasActiveTabs(uid)) {
      void recordUserLastSeen(uid, false);
    }
  };
}

// Reap stale / half-open proxy SSE sockets every 15s so dropped WiFi / crashed tabs go Offline promptly
const presenceSweepInterval = setInterval(() => {
  const now = Date.now();
  const affectedUsers = new Set();
  for (const [uid, bucket] of sseClientsByUser.entries()) {
    for (const entry of Array.from(bucket)) {
      if (entry.res.writableEnded || entry.res.destroyed || now - entry.lastPingMs > 50000) {
        bucket.delete(entry);
        try {
          entry.res.end();
        } catch {}
        affectedUsers.add(uid);
      }
    }
    if (bucket.size === 0) sseClientsByUser.delete(uid);
  }
  for (const [uid, hbBucket] of activeHeartbeatsByUser.entries()) {
    for (const [tab, ts] of Array.from(hbBucket.entries())) {
      if (now - ts > 45000) {
        hbBucket.delete(tab);
        affectedUsers.add(uid);
      }
    }
    if (hbBucket.size === 0) activeHeartbeatsByUser.delete(uid);
  }
  for (const uid of affectedUsers) {
    if (!hasActiveTabs(uid)) {
      void recordUserLastSeen(uid, false);
    }
  }
}, 15000);
if (typeof presenceSweepInterval.unref === "function") {
  presenceSweepInterval.unref();
}

export function pushToUsers(userIds, eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  if (userIds === "*") {
    for (const bucket of sseClientsByUser.values()) {
      for (const entry of bucket) {
        try {
          entry.res.write(frame);
        } catch {}
      }
    }
    return;
  }

  const targetIds = new Set((Array.isArray(userIds) ? userIds : [userIds]).map(String).filter(Boolean));
  for (const uid of targetIds) {
    const bucket = sseClientsByUser.get(uid);
    if (!bucket) continue;
    for (const entry of bucket) {
      try {
        entry.res.write(frame);
      } catch {}
    }
  }
}

export function emitWorkspaceUpdate(entity, detail = {}) {
  pushToUsers("*", "workspace_updated", {
    entity: String(entity || "workspace"),
    ...detail,
    at: new Date().toISOString(),
  });
}

export function formatUserNotification(doc) {
  return {
    id: doc.id,
    recipientUserId: doc.recipientUserId,
    recipientName: doc.recipientName || "",
    actorUserId: doc.actorUserId || "",
    actorName: doc.actorName || "Team",
    type: doc.type || "task_assigned",
    title: doc.title,
    message: doc.message || "",
    clientId: doc.clientId || "",
    projectName: doc.projectName || "",
    taskId: doc.taskId || "",
    channelId: doc.channelId || "",
    isRead: Boolean(doc.isRead),
    readAt: doc.readAt || "",
    createdAt: doc.createdAt || new Date().toISOString(),
  };
}

export async function resolveAssigneeUser({ assignedUserId = "", assignee = "" } = {}) {
  const activeUsers = await User.find({ isActive: true }).lean();
  if (assignedUserId) {
    const byId = activeUsers.find((u) => String(u._id) === String(assignedUserId));
    if (byId) return byId;
  }
  const cleanName = String(assignee || "").trim().toLowerCase();
  if (!cleanName) return null;

  const exact = activeUsers.find(
    (u) => u.name.trim().toLowerCase() === cleanName || u.email.trim().toLowerCase() === cleanName
  );
  if (exact) return exact;

  const firstToken = cleanName.split(/\s+/)[0];
  if (firstToken && firstToken.length >= 2) {
    return activeUsers.find((u) => u.name.trim().toLowerCase().startsWith(firstToken)) || null;
  }
  return null;
}

export async function getProjectMemberUsers(clientId, extraUserIds = []) {
  const activeUsers = await User.find({ isActive: true }).lean();
  const extraSet = new Set((extraUserIds || []).map(String));
  return activeUsers.filter((u) => {
    const uid = String(u._id);
    if (u.role === "super_admin" || u.role === "admin") return true;
    if (clientId && Array.isArray(u.assignedClients) && u.assignedClients.includes(clientId)) return true;
    if (extraSet.has(uid)) return true;
    return false;
  });
}

export async function getChannelMemberUsers(channel, prefetchedActiveUsers = null) {
  if (!channel) return [];
  const activeUsers = Array.isArray(prefetchedActiveUsers)
    ? prefetchedActiveUsers
    : await User.find({ isActive: true }).lean();
  const excludedSet = new Set((channel.excludedUserIds || []).map(String));

  if (channel.type === "general") {
    if (channel.id === "ch-general") return activeUsers;
    return activeUsers.filter((u) => !excludedSet.has(String(u._id)));
  }
  if (channel.type === "custom") {
    const memberSet = new Set((channel.memberUserIds || []).map(String));
    return activeUsers.filter((u) => {
      const uid = String(u._id);
      return memberSet.has(uid) && !excludedSet.has(uid);
    });
  }
  if (channel.type === "project") {
    const explicitSet = new Set((channel.memberUserIds || []).map(String));
    return activeUsers.filter((u) => {
      const uid = String(u._id);
      if (excludedSet.has(uid)) return false;
      if (u.role === "super_admin" || u.role === "admin") return true;
      if (channel.clientId && Array.isArray(u.assignedClients) && u.assignedClients.includes(channel.clientId)) {
        return true;
      }
      return explicitSet.has(uid);
    });
  }
  const dmSet = new Set((channel.memberUserIds || []).map(String));
  return activeUsers.filter((u) => dmSet.has(String(u._id)));
}

export function canUserAccessChannel(user, channel) {
  if (!user || !channel) return false;
  const uid = String(user.id || "");
  const excludedSet = new Set((channel.excludedUserIds || []).map(String));
  if (channel.id !== "ch-general" && excludedSet.has(uid)) {
    return false;
  }
  if (channel.type === "general") return true;
  if (channel.type === "dm") {
    return (channel.memberUserIds || []).map(String).includes(uid);
  }
  if (channel.type === "custom") {
    return (channel.memberUserIds || []).map(String).includes(uid);
  }
  if (user.role === "super_admin" || user.role === "admin") return true;
  if (channel.clientId && Array.isArray(user.assignedClients) && user.assignedClients.includes(channel.clientId)) {
    return true;
  }
  return (channel.memberUserIds || []).map(String).includes(uid);
}

let generalEnsured = false;

export async function ensureDefaultGeneralChannel() {
  if (generalEnsured) return;
  const existing = await ChatChannel.findOne({ id: "ch-general" }).lean();
  if (existing) {
    generalEnsured = true;
    return existing;
  }
  const created = await ChatChannel.create({
    id: "ch-general",
    name: "general",
    slug: "general",
    type: "general",
    clientId: "",
    clientName: "All Workspace",
    color: "#10b981",
    description: "Company-wide announcements, quick sync & team chat",
    memberUserIds: [],
    createdById: "system",
    createdByName: "Big Leap OS",
    lastMessageAt: new Date().toISOString(),
    lastMessageText: "Welcome to Big Leap Team Chat! Create project channels and receive instant Chrome alerts.",
    lastSenderName: "Big Leap Bot",
  });
  generalEnsured = true;
  return created.toObject();
}

export async function createAndPushNotifications({
  recipientUsers = [],
  actor = null,
  type = "task_assigned",
  title,
  message = "",
  clientId = "",
  projectName = "",
  taskId = "",
  channelId = "",
}) {
  if (!Array.isArray(recipientUsers) || recipientUsers.length === 0 || !title) return [];

  const uniqueById = new Map();
  for (const u of recipientUsers) {
    if (!u) continue;
    const uid = String(u._id || u.id || "");
    if (!uid) continue;
    uniqueById.set(uid, u);
  }

  const docs = [];
  for (const [uid, u] of uniqueById.entries()) {
    docs.push({
      id: `NT-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
      recipientUserId: uid,
      recipientName: u.name || "",
      actorUserId: actor?.id ? String(actor.id) : "",
      actorName: actor?.name || "System",
      type,
      title,
      message,
      clientId,
      projectName,
      taskId,
      channelId,
      isRead: false,
      readAt: "",
    });
  }

  if (docs.length === 0) return [];
  const saved = await UserNotification.insertMany(docs);
  for (const item of saved) {
    const formatted = formatUserNotification(item.toObject ? item.toObject() : item);
    pushToUsers([formatted.recipientUserId], "notification", formatted);
  }
  return saved;
}
