import crypto from "node:crypto";
import { ChatChannel, User, UserNotification } from "../models/index.js";

// Map<userId, Set<express.Response>>
const sseClientsByUser = new Map();

export function isUserOnline(userId) {
  const uid = String(userId || "");
  const bucket = uid ? sseClientsByUser.get(uid) : null;
  return Boolean(bucket && bucket.size > 0);
}

export function getOnlineUserIds() {
  const ids = [];
  for (const [uid, bucket] of sseClientsByUser.entries()) {
    if (bucket && bucket.size > 0) ids.push(uid);
  }
  return ids;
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

export function addSseClient(userId, res) {
  const uid = String(userId || "");
  if (!uid) return () => {};
  if (!sseClientsByUser.has(uid)) {
    sseClientsByUser.set(uid, new Set());
  }
  const bucket = sseClientsByUser.get(uid);
  const wasOffline = bucket.size === 0;
  bucket.add(res);
  if (wasOffline) {
    void recordUserLastSeen(uid, true);
  }

  return () => {
    bucket.delete(res);
    if (bucket.size === 0) {
      sseClientsByUser.delete(uid);
      void recordUserLastSeen(uid, false);
    }
  };
}

export function pushToUsers(userIds, eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  if (userIds === "*") {
    for (const bucket of sseClientsByUser.values()) {
      for (const res of bucket) {
        try {
          res.write(frame);
        } catch {}
      }
    }
    return;
  }

  const targetIds = new Set((Array.isArray(userIds) ? userIds : [userIds]).map(String).filter(Boolean));
  for (const uid of targetIds) {
    const bucket = sseClientsByUser.get(uid);
    if (!bucket) continue;
    for (const res of bucket) {
      try {
        res.write(frame);
      } catch {}
    }
  }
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
  if (channel.type === "general") {
    return activeUsers;
  }
  if (channel.type === "project") {
    const explicitSet = new Set((channel.memberUserIds || []).map(String));
    return activeUsers.filter((u) => {
      const uid = String(u._id);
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
  if (channel.type === "general") return true;
  if (channel.type === "dm") {
    return (channel.memberUserIds || []).map(String).includes(String(user.id));
  }
  if (user.role === "super_admin" || user.role === "admin") return true;
  if (channel.clientId && Array.isArray(user.assignedClients) && user.assignedClients.includes(channel.clientId)) {
    return true;
  }
  return (channel.memberUserIds || []).map(String).includes(String(user.id));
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
    lastMessageText: "Welcome to Big Leap Team Chat! Project channels create karein aur instant Chrome alerts paayein.",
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
