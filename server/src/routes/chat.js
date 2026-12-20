import { Router } from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import { ChatChannel, ChatMessage, Client, User, UserNotification } from "../models/index.js";
import { canAccessClient, isAdminUser } from "../middleware/auth.js";
import {
  addSseClient,
  canUserAccessChannel,
  createAndPushNotifications,
  ensureDefaultGeneralChannel,
  formatUserNotification,
  getChannelMemberUsers,
  getOnlineUserIds,
  isUserOnline,
  pushToUsers,
  recordUserLastSeen,
  touchUserPresence,
} from "../services/realtime.js";
import {
  deleteGridFsFiles,
  ensureFileOnDiskFromGridFs,
  saveFileToGridFs,
} from "../services/gridfsBackup.js";
import {
  checkAndAutoOffloadAtThreshold,
  deleteFromCloudinary,
  fetchCloudinaryResponse,
  uploadToCloudinary,
} from "../services/cloudinaryStorage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CHAT_UPLOADS_DIR = path.resolve(__dirname, "../../data/chat_uploads");
fs.mkdirSync(CHAT_UPLOADS_DIR, { recursive: true });

const chatStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, CHAT_UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").slice(0, 16);
    const base = path
      .basename(file.originalname || "file", ext)
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 40);
    cb(null, `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}-${base}${ext}`);
  },
});

const uploadChatFiles = multer({
  storage: chatStorage,
  limits: { fileSize: 100 * 1024 * 1024, files: 10 },
});

function detectAttachmentKind(mime = "", originalName = "") {
  const m = String(mime || "").toLowerCase();
  const ext = path.extname(originalName || "").toLowerCase();
  if (m.startsWith("image/") || /\.(png|jpg|jpeg|gif|webp|svg|bmp|avif)$/.test(ext)) return "image";
  if (m.startsWith("video/") || /\.(mp4|webm|mov|m4v|avi|mkv)$/.test(ext)) return "video";
  if (m.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac)$/.test(ext)) return "audio";
  return "file";
}

export const chatRouter = Router();
export const userNotificationsRouter = Router();

function sanitizeReplyTo(raw) {
  if (!raw || typeof raw !== "object") return null;
  const messageId = String(raw.messageId || raw.id || "").trim();
  if (!messageId) return null;
  return {
    messageId,
    senderName: String(raw.senderName || "Team").trim().slice(0, 80),
    text: String(raw.text || "").trim().slice(0, 220),
    attachmentName: String(raw.attachmentName || "").trim().slice(0, 120),
  };
}

function formatMessage(m) {
  return {
    id: m.id,
    channelId: m.channelId,
    clientId: m.clientId || "",
    senderUserId: m.senderUserId || "",
    senderName: m.senderName,
    senderRole: m.senderRole || "user",
    text: m.text || "",
    taskId: m.taskId || "",
    replyTo: m.replyTo?.messageId ? m.replyTo : null,
    forwardedFrom: m.forwardedFrom?.messageId || m.forwardedFrom?.senderName ? m.forwardedFrom : null,
    editedAt: m.editedAt || "",
    seenBy: Array.isArray(m.seenBy) ? m.seenBy.map(String) : [],
    reactions: Array.isArray(m.reactions) ? m.reactions : [],
    attachments: Array.isArray(m.attachments) ? m.attachments : [],
    createdAt: m.createdAt || new Date().toISOString(),
  };
}

async function markChannelMessagesSeen(channelDoc, viewerUser) {
  if (!channelDoc?.id || !viewerUser?.id) return false;
  const viewerId = String(viewerUser.id);
  const res = await ChatMessage.updateMany(
    { channelId: channelDoc.id, seenBy: { $ne: viewerId } },
    { $addToSet: { seenBy: viewerId } }
  );
  if (res?.modifiedCount > 0) {
    const members = await getChannelMemberUsers(channelDoc);
    const memberIds = members.map((u) => String(u._id));
    pushToUsers(memberIds, "chat_seen", {
      channelId: channelDoc.id,
      viewerUserId: viewerId,
      viewerName: viewerUser.name || "Team",
      seenAt: new Date().toISOString(),
    });
    return true;
  }
  return false;
}

function resolveBestLastSeenIso(u, latestMsgByUser = new Map()) {
  const uid = String(u._id || u.id || "");
  const candidates = [u.lastSeenAt, latestMsgByUser.get(uid), u.updatedAt];
  let bestMs = 0;
  for (const val of candidates) {
    if (!val) continue;
    const ms = new Date(val).getTime();
    if (Number.isFinite(ms) && ms > bestMs) bestMs = ms;
  }
  return bestMs > 0 ? new Date(bestMs).toISOString() : "";
}

async function formatChannelForUser(
  channel,
  currentUserId,
  unreadByChannel = new Map(),
  prefetchedActiveUsers = null,
  latestMsgByUser = new Map()
) {
  const memberUsers = await getChannelMemberUsers(channel, prefetchedActiveUsers);
  let displayName = channel.name;
  if (channel.type === "dm") {
    const other = memberUsers.find((u) => String(u._id || u.id) !== String(currentUserId));
    displayName = other ? other.name : channel.name;
  }

  return {
    id: channel.id,
    name: displayName,
    rawName: channel.name,
    slug: channel.slug,
    type: channel.type,
    clientId: channel.clientId || "",
    clientName: channel.clientName || "",
    color: channel.color || "#4f46e5",
    description: channel.description || "",
    createdById: channel.createdById || "",
    createdByName: channel.createdByName || "",
    lastMessageAt: channel.lastMessageAt || channel.updatedAt || channel.createdAt,
    lastMessageText: channel.lastMessageText || "",
    lastSenderName: channel.lastSenderName || "",
    unreadCount: unreadByChannel.get(channel.id) || 0,
    memberCount: memberUsers.length,
    members: memberUsers.map((u) => {
      const uid = String(u._id || u.id);
      const online = isUserOnline(uid);
      return {
        id: uid,
        name: u.name,
        role: u.role,
        jobTitle: u.jobTitle || "Team Member",
        online,
        lastSeenAt: online ? new Date().toISOString() : resolveBestLastSeenIso(u, latestMsgByUser),
      };
    }),
  };
}

// Server-Sent Events stream for instant chat messages, channel updates & Chrome notifications
chatRouter.get("/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }

  const tabId = String(req.query.tabId || "");
  const remove = addSseClient(req.user.id, res, tabId);
  res.write(
    `event: connected\ndata: ${JSON.stringify({
      ok: true,
      userId: String(req.user.id),
      onlineUserIds: getOnlineUserIds(),
      now: new Date().toISOString(),
    })}\n\n`
  );
  const keepAlive = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {}
  }, 20000);

  req.on("close", () => {
    clearInterval(keepAlive);
    remove();
  });
});

// Explicit heartbeat / tab-close beacon for accurate real-time Online & Offline presence
chatRouter.post("/presence", (req, res) => {
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  const tabId = String(body?.tabId || req.query.tabId || "");
  const online = body?.online !== false;
  touchUserPresence(req.user.id, { tabId, online });
  res.json({ ok: true, online: isUserOnline(req.user.id), onlineUserIds: getOnlineUserIds() });
});

// Real-time typing indicator broadcast ("typing..." in place of Online/Offline)
chatRouter.post("/typing", async (req, res, next) => {
  try {
    const channelId = String(req.body?.channelId || "").trim();
    const isTyping = Boolean(req.body?.isTyping);
    if (!channelId) {
      return res.status(400).json({ error: "channelId is required" });
    }
    if (channelId === "ch-general") {
      await ensureDefaultGeneralChannel();
    }
    const ch = await ChatChannel.findOne({ id: channelId }).lean();
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (!(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied for this channel" });
    }

    const recipients = await getChannelMemberUsers(ch);
    const otherIds = recipients.map((u) => String(u._id)).filter((id) => id !== String(req.user.id));
    if (otherIds.length > 0) {
      pushToUsers(otherIds, "chat_typing", {
        channelId: ch.id,
        userId: String(req.user.id),
        userName: req.user.name || "Team",
        isTyping,
        at: new Date().toISOString(),
      });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Bootstrap channels, team directory, projects & unread counts
chatRouter.get("/bootstrap", async (req, res, next) => {
  try {
    await ensureDefaultGeneralChannel();

    const [channelsRaw, clientsRaw, usersRaw, unreadNotifsRaw, latestMsgsAgg] = await Promise.all([
      ChatChannel.find().sort({ lastMessageAt: -1, createdAt: 1 }).lean(),
      Client.find().sort({ pilot: -1, name: 1 }).lean(),
      User.find({ isActive: true }).sort({ createdAt: 1 }).lean(),
      UserNotification.find({ recipientUserId: String(req.user.id), isRead: false })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      ChatMessage.aggregate([
        { $match: { senderUserId: { $ne: "" } } },
        { $group: { _id: "$senderUserId", lastMsgAt: { $max: "$createdAt" } } },
      ]),
    ]);

    const latestMsgByUser = new Map();
    for (const row of latestMsgsAgg || []) {
      if (row?._id && row?.lastMsgAt) {
        latestMsgByUser.set(String(row._id), row.lastMsgAt);
      }
    }

    const visibleClients = (isAdminUser(req.user)
      ? clientsRaw
      : clientsRaw.filter((c) => canAccessClient(req.user, c.id))
    ).map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color || "#4f46e5",
      industry: c.industry || "",
      logo: c.logo || "",
    }));

    const accessibleChannelsRaw = channelsRaw.filter((ch) => canUserAccessChannel(req.user, ch));

    const unreadByChannel = new Map();
    for (const n of unreadNotifsRaw) {
      if (n.channelId) {
        unreadByChannel.set(n.channelId, (unreadByChannel.get(n.channelId) || 0) + 1);
      }
    }

    const channels = await Promise.all(
      accessibleChannelsRaw.map((ch) =>
        formatChannelForUser(ch, req.user.id, unreadByChannel, usersRaw, latestMsgByUser)
      )
    );

    const typeOrder = { general: 0, project: 1, custom: 2, dm: 3 };
    channels.sort((a, b) => {
      const ta = typeOrder[a.type] ?? 9;
      const tb = typeOrder[b.type] ?? 9;
      if (ta !== tb) return ta - tb;
      return String(b.lastMessageAt || "").localeCompare(String(a.lastMessageAt || ""));
    });

    const teamUsers = usersRaw.map((u) => {
      const uid = String(u._id);
      const online = isUserOnline(uid);
      return {
        id: uid,
        name: u.name,
        role: u.role,
        jobTitle: u.jobTitle || "Team Member",
        assignedClients: u.assignedClients || [],
        online,
        lastSeenAt: online ? new Date().toISOString() : resolveBestLastSeenIso(u, latestMsgByUser),
      };
    });

    res.json({
      ok: true,
      channels,
      projects: visibleClients,
      users: teamUsers,
      notifications: unreadNotifsRaw.map(formatUserNotification),
      unreadNotificationsCount: unreadNotifsRaw.length,
    });
  } catch (err) {
    next(err);
  }
});

// Create a Project Channel, Custom Channel (with optional Custom Project Name), or General Team Channel
chatRouter.post("/channels", async (req, res, next) => {
  try {
    const {
      name = "",
      type = "custom",
      clientId = "",
      customProjectName = "",
      description = "",
      memberUserIds = [],
      excludedUserIds = [],
    } = req.body || {};

    let resolvedType =
      type === "general" ? "general" : type === "project" ? "project" : "custom";
    let resolvedClient = null;
    if (clientId) {
      resolvedClient = await Client.findOne({ id: clientId }).lean();
      if (!resolvedClient) {
        return res.status(404).json({ error: "Selected project not found" });
      }
      if (!canAccessClient(req.user, resolvedClient.id)) {
        return res.status(403).json({ error: "Access denied for selected project" });
      }
      resolvedType = "project";
    }

    const cleanProjectLabel = String(customProjectName || "").trim().slice(0, 80);
    const resolvedProjectName = resolvedClient?.name || cleanProjectLabel;
    const cleanName = String(name || resolvedProjectName || "").trim();
    if (!cleanName) {
      return res.status(400).json({ error: "Channel name is required" });
    }

    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
        .slice(0, 32) || "channel";

    const id = `ch-${slug}-${crypto.randomBytes(2).toString("hex")}`;
    const adminActor = isAdminUser(req.user);
    const excludedSet = adminActor
      ? new Set(
          (Array.isArray(excludedUserIds) ? excludedUserIds : [])
            .map(String)
            .filter((uid) => uid && uid !== String(req.user.id))
        )
      : new Set();
    const explicitMembers = adminActor
      ? Array.from(
          new Set([String(req.user.id), ...(Array.isArray(memberUserIds) ? memberUserIds.map(String) : [])])
        ).filter((uid) => uid && !excludedSet.has(uid))
      : [String(req.user.id)];

    const created = await ChatChannel.create({
      id,
      name: cleanName,
      slug,
      type: resolvedType,
      clientId: resolvedClient?.id || "",
      clientName: resolvedProjectName,
      color: resolvedClient?.color || (resolvedType === "custom" ? "#7c3aed" : "#4f46e5"),
      description:
        String(description || "").trim() ||
        (resolvedProjectName ? `Channel for ${resolvedProjectName}` : "Custom team channel"),
      memberUserIds: explicitMembers,
      excludedUserIds: Array.from(excludedSet),
      createdById: String(req.user.id),
      createdByName: req.user.name,
      lastMessageAt: new Date().toISOString(),
      lastMessageText: `Channel #${slug} created by ${req.user.name}`,
      lastSenderName: req.user.name,
    });

    await ChatMessage.create({
      id: `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
      channelId: created.id,
      clientId: created.clientId,
      senderUserId: String(req.user.id),
      senderName: req.user.name,
      senderRole: req.user.role,
      text: resolvedProjectName
        ? `Created channel #${slug} (${resolvedProjectName}). Members in this channel will receive instant Chrome notifications.`
        : `Created channel #${slug}.`,
    });

    const channelDoc = created.toObject();
    const formattedChannel = await formatChannelForUser(channelDoc, req.user.id);
    const recipients = await getChannelMemberUsers(channelDoc);
    const recipientIds = recipients.map((u) => String(u._id));

    pushToUsers(recipientIds, "channel_created", formattedChannel);

    const others = recipients.filter((u) => String(u._id) !== String(req.user.id));
    if (others.length > 0) {
      await createAndPushNotifications({
        recipientUsers: others,
        actor: req.user,
        type: "channel_message",
        title: `New Channel: #${slug}`,
        message: `${req.user.name} created ${resolvedProjectName ? `${resolvedProjectName} channel ` : ""}#${slug}`,
        clientId: created.clientId,
        projectName: created.clientName,
        channelId: created.id,
      });
    }

    res.status(201).json({ ok: true, channel: formattedChannel });
  } catch (err) {
    next(err);
  }
});

// Edit channel name, custom project name, or description
chatRouter.patch("/channels/:id", async (req, res, next) => {
  try {
    const ch = await ChatChannel.findOne({ id: req.params.id });
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (ch.id === "ch-general" || ch.type === "dm") {
      return res.status(400).json({ error: "This channel cannot be renamed" });
    }
    if (!isAdminUser(req.user) && String(ch.createdById) !== String(req.user.id)) {
      return res.status(403).json({ error: "Only Admin or channel creator can edit this channel" });
    }

    const { name, customProjectName, description } = req.body || {};
    if (name !== undefined) {
      const cleanName = String(name || "").trim();
      if (!cleanName) return res.status(400).json({ error: "Channel name cannot be empty" });
      ch.name = cleanName.slice(0, 80);
      ch.slug =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)/g, "")
          .slice(0, 32) || ch.slug;
    }
    if (customProjectName !== undefined) {
      ch.clientName = String(customProjectName || "").trim().slice(0, 80);
    }
    if (description !== undefined) {
      ch.description = String(description || "").trim().slice(0, 240);
    }
    await ch.save();

    const channelDoc = ch.toObject();
    const formatted = await formatChannelForUser(channelDoc, req.user.id);
    const members = await getChannelMemberUsers(channelDoc);
    pushToUsers(
      members.map((u) => String(u._id)),
      "channel_updated",
      formatted
    );
    res.json({ ok: true, channel: formatted });
  } catch (err) {
    next(err);
  }
});

// Add or remove users from a channel (real-time update + removal notification)
chatRouter.patch("/channels/:id/members", async (req, res, next) => {
  try {
    const ch = await ChatChannel.findOne({ id: req.params.id });
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (ch.id === "ch-general" || ch.type === "dm") {
      return res.status(400).json({ error: "Members cannot be added or removed in #general or direct messages" });
    }

    if (!isAdminUser(req.user)) {
      return res.status(403).json({ error: "Only Admin or Super Admin can add or remove users" });
    }

    const { addUserIds = [], removeUserIds = [] } = req.body || {};
    const addIds = Array.from(new Set((Array.isArray(addUserIds) ? addUserIds : []).map(String).filter(Boolean)));
    const removeIds = Array.from(new Set((Array.isArray(removeUserIds) ? removeUserIds : []).map(String).filter(Boolean)));

    const activeUsers = await User.find({ isActive: true }).lean();
    const currentMembers = await getChannelMemberUsers(ch.toObject(), activeUsers);
    const currentMemberIds = new Set(currentMembers.map((u) => String(u._id)));

    const nextMemberIds = new Set((ch.memberUserIds || []).map(String));
    const nextExcludedIds = new Set((ch.excludedUserIds || []).map(String));

    // Preserve existing members for general/project when removing specific users
    if (ch.type === "custom" && nextMemberIds.size === 0) {
      for (const uid of currentMemberIds) nextMemberIds.add(uid);
    }

    const addedNames = [];
    for (const uid of addIds) {
      nextExcludedIds.delete(uid);
      nextMemberIds.add(uid);
      if (!currentMemberIds.has(uid)) {
        const uObj = activeUsers.find((u) => String(u._id) === uid);
        if (uObj) addedNames.push(uObj.name);
      }
    }

    const removedNames = [];
    for (const uid of removeIds) {
      nextMemberIds.delete(uid);
      nextExcludedIds.add(uid);
      if (currentMemberIds.has(uid)) {
        const uObj = activeUsers.find((u) => String(u._id) === uid);
        if (uObj) removedNames.push(uObj.name);
      }
    }

    // Ensure channel stays accessible to at least 1 member
    const previewDoc = {
      ...ch.toObject(),
      memberUserIds: Array.from(nextMemberIds),
      excludedUserIds: Array.from(nextExcludedIds),
    };
    const nextMembers = await getChannelMemberUsers(previewDoc, activeUsers);
    if (nextMembers.length === 0) {
      return res.status(400).json({ error: "At least 1 member must remain in the channel" });
    }

    ch.memberUserIds = Array.from(nextMemberIds);
    ch.excludedUserIds = Array.from(nextExcludedIds);

    const actions = [];
    if (addedNames.length > 0) actions.push(`added ${addedNames.join(", ")}`);
    if (removedNames.length > 0) actions.push(`removed ${removedNames.join(", ")}`);

    if (actions.length > 0) {
      const noticeText = `${req.user.name} ${actions.join(" and ")}.`;
      ch.lastMessageAt = new Date().toISOString();
      ch.lastMessageText = noticeText;
      ch.lastSenderName = req.user.name;
      await ch.save();

      await ChatMessage.create({
        id: `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
        channelId: ch.id,
        clientId: ch.clientId || "",
        senderUserId: String(req.user.id),
        senderName: req.user.name,
        senderRole: req.user.role,
        text: noticeText,
      });
    } else {
      await ch.save();
    }

    const updatedDoc = ch.toObject();
    const formatted = await formatChannelForUser(updatedDoc, req.user.id, new Map(), activeUsers);

    const nextIds = nextMembers.map((u) => String(u._id));
    pushToUsers(nextIds, "channel_updated", formatted);
    if (removeIds.length > 0) {
      pushToUsers(removeIds, "channel_removed", { channelId: ch.id });
    }

    const newlyAddedUsers = activeUsers.filter(
      (u) => addIds.includes(String(u._id)) && !currentMemberIds.has(String(u._id)) && String(u._id) !== String(req.user.id)
    );
    if (newlyAddedUsers.length > 0) {
      await createAndPushNotifications({
        recipientUsers: newlyAddedUsers,
        actor: req.user,
        type: "channel_message",
        title: `Added to #${ch.slug}`,
        message: `${req.user.name} added you to ${ch.clientName ? `${ch.clientName} ` : ""}#${ch.slug}`,
        clientId: ch.clientId || "",
        projectName: ch.clientName || "",
        channelId: ch.id,
      });
    }

    res.json({ ok: true, channel: formatted });
  } catch (err) {
    next(err);
  }
});

// Open or create a 1-on-1 Direct Message channel with a teammate (single fast round-trip)
chatRouter.post("/dm", async (req, res, next) => {
  try {
    const targetUserId = String(req.body?.targetUserId || "").trim();
    if (!targetUserId) {
      return res.status(400).json({ error: "targetUserId is required" });
    }
    if (targetUserId === String(req.user.id)) {
      return res.status(400).json({ error: "Cannot open DM with yourself" });
    }

    const pair = [String(req.user.id), targetUserId].sort();
    const pairId = `dm-${pair[0]}-${pair[1]}`;

    const [targetUser, existingChannel] = await Promise.all([
      User.findById(targetUserId).lean(),
      ChatChannel.findOne({ id: pairId }).lean(),
    ]);
    if (!targetUser || !targetUser.isActive) {
      return res.status(404).json({ error: "Target user not found or inactive" });
    }

    let channelDoc = existingChannel;
    let isNew = false;
    if (!channelDoc) {
      const created = await ChatChannel.create({
        id: pairId,
        name: `${req.user.name} & ${targetUser.name}`,
        slug: `dm-${pair[0].slice(-4)}-${pair[1].slice(-4)}`,
        type: "dm",
        clientId: "",
        clientName: "Direct Message",
        color: "#0ea5e9",
        description: `Direct chat between ${req.user.name} and ${targetUser.name}`,
        memberUserIds: pair,
        createdById: String(req.user.id),
        createdByName: req.user.name,
        lastMessageAt: new Date().toISOString(),
        lastMessageText: "",
        lastSenderName: "",
      });
      channelDoc = created.toObject();
      isNew = true;
    }

    const [messagesRaw] = await Promise.all([
      ChatMessage.find({ channelId: pairId }).sort({ createdAt: -1 }).limit(100).lean(),
      UserNotification.updateMany(
        { recipientUserId: String(req.user.id), channelId: pairId, isRead: false },
        { $set: { isRead: true, readAt: new Date().toISOString() } }
      ).catch(() => {}),
    ]);
    await markChannelMessagesSeen(channelDoc, req.user).catch(() => {});
    const viewerId = String(req.user.id);
    messagesRaw.forEach((m) => {
      if (!Array.isArray(m.seenBy)) m.seenBy = [viewerId];
      else if (!m.seenBy.includes(viewerId)) m.seenBy.push(viewerId);
    });
    messagesRaw.reverse();

    const formatted = await formatChannelForUser(channelDoc, req.user.id, new Map(), [req.user, targetUser]);
    if (isNew) {
      pushToUsers(pair, "channel_created", formatted);
    }
    res.json({ ok: true, channel: formatted, messages: messagesRaw.map(formatMessage) });
  } catch (err) {
    next(err);
  }
});

// Delete a custom channel (admin or creator, never ch-general)
chatRouter.delete("/channels/:id", async (req, res, next) => {
  try {
    if (req.params.id === "ch-general") {
      return res.status(400).json({ error: "Default #general channel cannot be deleted" });
    }
    const ch = await ChatChannel.findOne({ id: req.params.id }).lean();
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (!isAdminUser(req.user) && String(ch.createdById) !== String(req.user.id)) {
      return res.status(403).json({ error: "Only Admin or channel creator can delete this channel" });
    }
    const oldMsgs = await ChatMessage.find({ channelId: ch.id }, { attachments: 1 }).lean();
    for (const m of oldMsgs) {
      for (const att of m.attachments || []) {
        if (att?.cloudinaryPublicId) {
          const stillUsedElsewhere = await ChatMessage.exists({
            channelId: { $ne: ch.id },
            "attachments.cloudinaryPublicId": att.cloudinaryPublicId,
          });
          if (!stillUsedElsewhere) {
            void deleteFromCloudinary(att.cloudinaryPublicId, att.cloudinaryResourceType || "image");
          }
        }
        for (const p of att?.cloudinaryParts || []) {
          if (p?.publicId) {
            void deleteFromCloudinary(p.publicId, "raw");
          }
        }
      }
    }
    const oldMembers = await getChannelMemberUsers(ch).catch(() => []);
    await ChatChannel.deleteOne({ id: ch.id });
    await ChatMessage.deleteMany({ channelId: ch.id });
    await deleteGridFsFiles("chat_files", { "metadata.channelId": ch.id });
    pushToUsers(
      oldMembers.map((u) => String(u._id)),
      "channel_removed",
      { channelId: ch.id }
    );
    res.json({ ok: true, deleted: true, id: ch.id });
  } catch (err) {
    next(err);
  }
});

// Fetch messages for a channel (and mark unread channel notifications read)
chatRouter.get("/channels/:id/messages", async (req, res, next) => {
  try {
    if (req.params.id === "ch-general") {
      await ensureDefaultGeneralChannel();
    }
    const ch = await ChatChannel.findOne({ id: req.params.id }).lean();
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (!(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied for this channel" });
    }

    const limit = Math.min(200, Math.max(20, Number(req.query.limit) || 100));
    const [messagesRaw] = await Promise.all([
      ChatMessage.find({ channelId: ch.id }).sort({ createdAt: -1 }).limit(limit).lean(),
      UserNotification.updateMany(
        { recipientUserId: String(req.user.id), channelId: ch.id, isRead: false },
        { $set: { isRead: true, readAt: new Date().toISOString() } }
      ).catch(() => {}),
    ]);
    await markChannelMessagesSeen(ch, req.user).catch(() => {});
    const viewerId = String(req.user.id);
    messagesRaw.forEach((m) => {
      if (!Array.isArray(m.seenBy)) m.seenBy = [viewerId];
      else if (!m.seenBy.includes(viewerId)) m.seenBy.push(viewerId);
    });
    messagesRaw.reverse();

    res.json({
      ok: true,
      channel: req.query.messagesOnly === "1" ? undefined : await formatChannelForUser(ch, req.user.id),
      messages: messagesRaw.map(formatMessage),
    });
  } catch (err) {
    next(err);
  }
});

async function publishChannelMessage({
  channel,
  actorUser,
  text = "",
  taskId = "",
  replyTo = null,
  forwardedFrom = null,
  attachments = [],
}) {
  const nowIso = new Date().toISOString();
  const cleanText = String(text || "").trim();
  const cleanReply = sanitizeReplyTo(replyTo);
  const cleanForward =
    forwardedFrom && typeof forwardedFrom === "object" && (forwardedFrom.messageId || forwardedFrom.senderName)
      ? {
          messageId: String(forwardedFrom.messageId || ""),
          senderName: String(forwardedFrom.senderName || "Team").slice(0, 80),
        }
      : null;
  const summary =
    cleanText ||
    (attachments.length === 1
      ? `📎 ${attachments[0].originalName}`
      : `📎 ${attachments.length} attachments`);

  const created = await ChatMessage.create({
    id: `msg-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
    channelId: channel.id,
    clientId: channel.clientId || "",
    senderUserId: String(actorUser.id),
    senderName: actorUser.name,
    senderRole: actorUser.role,
    text: cleanText,
    taskId: String(taskId || ""),
    replyTo: cleanReply,
    forwardedFrom: cleanForward,
    seenBy: [String(actorUser.id)],
    attachments,
  });

  channel.lastMessageAt = nowIso;
  channel.lastMessageText = summary.slice(0, 140);
  channel.lastSenderName = actorUser.name;
  await channel.save();
  void recordUserLastSeen(actorUser.id, null);

  const formattedMsg = formatMessage(created);
  const recipients = await getChannelMemberUsers(channel);
  const recipientIds = recipients.map((u) => String(u._id));
  const otherTypingClearIds = recipientIds.filter((id) => id !== String(actorUser.id));
  if (otherTypingClearIds.length > 0) {
    pushToUsers(otherTypingClearIds, "chat_typing", {
      channelId: channel.id,
      userId: String(actorUser.id),
      userName: actorUser.name || "Team",
      isTyping: false,
      at: nowIso,
    });
  }

  pushToUsers(recipientIds, "chat_message", {
    channelId: channel.id,
    channelName: channel.name,
    channelType: channel.type,
    clientId: channel.clientId || "",
    clientName: channel.clientName || "",
    message: formattedMsg,
  });

  const otherMembers = recipients.filter((u) => String(u._id) !== String(actorUser.id));
  if (otherMembers.length > 0) {
    const lowerText = cleanText.toLowerCase();
    const tagAll = lowerText.includes("@everyone") || lowerText.includes("@channel");
    const mentionedUsers = tagAll
      ? otherMembers
      : otherMembers.filter((u) => {
          const uname = String(u.name || "").trim().toLowerCase();
          return uname && lowerText.includes(`@${uname}`);
        });
    const mentionedIds = new Set(mentionedUsers.map((u) => String(u._id)));
    const regularUsers = otherMembers.filter((u) => !mentionedIds.has(String(u._id)));

    if (mentionedUsers.length > 0 && channel.type !== "dm") {
      await createAndPushNotifications({
        recipientUsers: mentionedUsers,
        actor: actorUser,
        type: "channel_message",
        title: `${actorUser.name} tagged you in #${channel.slug}`,
        message: summary.slice(0, 180),
        clientId: channel.clientId || "",
        projectName: channel.clientName || "",
        taskId: String(taskId || ""),
        channelId: channel.id,
      });
    }

    if (regularUsers.length > 0) {
      const notifTitle =
        channel.type === "dm"
          ? `Message from ${actorUser.name}`
          : channel.type === "project"
          ? `#${channel.slug} (${channel.clientName || channel.name}) — ${actorUser.name}`
          : `#${channel.slug} — ${actorUser.name}`;

      await createAndPushNotifications({
        recipientUsers: regularUsers,
        actor: actorUser,
        type: channel.type === "dm" ? "dm_message" : "channel_message",
        title: notifTitle,
        message: summary.slice(0, 180),
        clientId: channel.clientId || "",
        projectName: channel.clientName || "",
        taskId: String(taskId || ""),
        channelId: channel.id,
      });
    }
  }

  return formattedMsg;
}

async function streamResolvedChatAttachment({ res, att, safeName = "", forceDownload = false, requestedName = "" }) {
  const dlName = path.basename(String(requestedName || att?.originalName || safeName || "file")).replace(/"/g, "");
  const disposition = `${forceDownload ? "attachment" : "inline"}; filename="${dlName}"`;

  if (att && Array.isArray(att.cloudinaryParts) && att.cloudinaryParts.length > 0) {
    res.setHeader("Content-Type", att.mimeType || "application/octet-stream");
    if (att.sizeBytes > 0) res.setHeader("Content-Length", String(att.sizeBytes));
    res.setHeader("Content-Disposition", disposition);
    for (const part of att.cloudinaryParts) {
      if (!part?.url) continue;
      const partRes = await fetchCloudinaryResponse({
        url: part.url,
        publicId: part.publicId || "",
        resourceType: "raw",
      });
      if (!partRes) {
        if (!res.headersSent) {
          res.status(502).json({ error: "Failed to stream cloud file part" });
        } else {
          res.end();
        }
        return true;
      }
      const buf = Buffer.from(await partRes.arrayBuffer());
      res.write(buf);
    }
    res.end();
    return true;
  }

  if (att?.url && /^https?:\/\//i.test(att.url)) {
    // Serve inline Cloudinary image/video assets directly from Cloudinary CDN (0 server egress bandwidth)
    if (!forceDownload && att.cloudinaryResourceType !== "raw") {
      res.setHeader("Cache-Control", "private, max-age=300");
      res.redirect(302, att.url);
      return true;
    }
    const remoteRes = await fetchCloudinaryResponse({
      url: att.url,
      publicId: att.cloudinaryPublicId || "",
      resourceType: att.cloudinaryResourceType || "",
    });
    if (remoteRes) {
      const buf = Buffer.from(await remoteRes.arrayBuffer());
      res.setHeader("Content-Type", att.mimeType || remoteRes.headers.get("content-type") || "application/octet-stream");
      res.setHeader("Content-Length", String(buf.length));
      res.setHeader("Content-Disposition", disposition);
      res.send(buf);
      return true;
    }
    if (!forceDownload) {
      res.redirect(302, att.url);
      return true;
    }
  }

  const candidates = Array.from(
    new Set(
      [att?.storedName, safeName, safeName ? decodeURIComponentSafe(safeName) : ""]
        .map((v) => (v ? path.basename(String(v)) : ""))
        .filter(Boolean)
    )
  );
  for (const candidate of candidates) {
    const fullPath = path.join(CHAT_UPLOADS_DIR, candidate);
    const exists = await ensureFileOnDiskFromGridFs("chat_files", candidate, fullPath);
    if (exists) {
      if (forceDownload) {
        res.download(fullPath, dlName);
      } else {
        res.sendFile(fullPath);
      }
      return true;
    }
  }
  return false;
}

function decodeURIComponentSafe(val = "") {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

// Universal authenticated attachment download endpoint (works for Cloudinary, signed PDF/ZIP, multi-part & GridFS files)
chatRouter.get("/download", async (req, res, next) => {
  try {
    const messageId = String(req.query.messageId || "").trim();
    const attId = String(req.query.attId || "").trim();
    const rawFile = String(req.query.filename || "").trim();
    const safeName = rawFile ? path.basename(rawFile) : "";
    const forceDownload = req.query.download !== "0";

    let ownerMsg = null;
    if (messageId) {
      ownerMsg = await ChatMessage.findOne({ id: messageId }).lean();
    }
    if (!ownerMsg && safeName) {
      const escaped = safeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const escapedEnc = encodeURIComponent(safeName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      ownerMsg = await ChatMessage.findOne(
        {
          $or: [
            { "attachments.storedName": safeName },
            { "attachments.url": { $regex: `${escaped}|${escapedEnc}` } },
          ],
        },
        { channelId: 1, attachments: 1 }
      ).lean();
    }

    if (ownerMsg?.channelId) {
      const ch = await ChatChannel.findOne({ id: ownerMsg.channelId }).lean();
      if (ch && !(await canUserAccessChannel(req.user, ch))) {
        return res.status(403).json({ error: "Access denied for this attachment" });
      }
    }

    const matchedAtt = ownerMsg
      ? (ownerMsg.attachments || []).find(
          (a) =>
            (attId && a?.id === attId) ||
            (safeName &&
              (a?.storedName === safeName ||
                String(a?.url || "").includes(safeName) ||
                String(a?.url || "").includes(encodeURIComponent(safeName))))
        ) || (ownerMsg.attachments || [])[0]
      : null;

    const served = await streamResolvedChatAttachment({
      res,
      att: matchedAtt,
      safeName: matchedAtt?.storedName || safeName,
      forceDownload,
      requestedName: String(req.query.name || matchedAtt?.originalName || safeName || "file"),
    });
    if (!served) {
      return res.status(404).json({ error: "Chat file not found" });
    }
  } catch (err) {
    next(err);
  }
});

// Serve uploaded chat files (streams Cloudinary/signed/multi-part files cleanly, or restores from MongoDB GridFS)
chatRouter.get("/files/:filename", async (req, res, next) => {
  try {
    const safeName = path.basename(req.params.filename || "");
    if (!safeName) return res.status(404).json({ error: "Chat file not found" });

    const decoded = decodeURIComponentSafe(safeName);
    const escaped = safeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedDec = decoded.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const ownerMsg = await ChatMessage.findOne(
      {
        $or: [
          { "attachments.storedName": safeName },
          { "attachments.storedName": decoded },
          { "attachments.url": { $regex: `${escaped}|${escapedDec}` } },
        ],
      },
      { attachments: 1 }
    ).lean();

    const matchedAtt = ownerMsg
      ? (ownerMsg.attachments || []).find(
          (a) =>
            a?.storedName === safeName ||
            a?.storedName === decoded ||
            String(a?.url || "").includes(safeName) ||
            String(a?.url || "").includes(decoded)
        )
      : null;

    const served = await streamResolvedChatAttachment({
      res,
      att: matchedAtt,
      safeName,
      forceDownload: req.query.download === "1",
      requestedName: String(req.query.name || matchedAtt?.originalName || safeName),
    });
    if (!served) {
      return res.status(404).json({ error: "Chat file not found" });
    }
  } catch (err) {
    next(err);
  }
});

// Send message in a channel & trigger real-time Chrome notifications for all project/channel members
chatRouter.post("/channels/:id/messages", async (req, res, next) => {
  try {
    if (req.params.id === "ch-general") {
      await ensureDefaultGeneralChannel();
    }
    const ch = await ChatChannel.findOne({ id: req.params.id });
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (!(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied for this channel" });
    }

    const text = String(req.body?.text || "").trim();
    const attachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    if (!text && attachments.length === 0) {
      return res.status(400).json({ error: "Message text or attachment is required" });
    }

    const formattedMsg = await publishChannelMessage({
      channel: ch,
      actorUser: req.user,
      text,
      taskId: String(req.body?.taskId || ""),
      replyTo: req.body?.replyTo || null,
      attachments,
    });
    res.status(201).json({ ok: true, message: formattedMsg });
  } catch (err) {
    next(err);
  }
});

// Explicitly mark all messages in a channel as seen by current user (live WhatsApp blue ticks)
chatRouter.post("/channels/:id/seen", async (req, res, next) => {
  try {
    if (req.params.id === "ch-general") {
      await ensureDefaultGeneralChannel();
    }
    const ch = await ChatChannel.findOne({ id: req.params.id }).lean();
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (!(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied for this channel" });
    }
    await Promise.all([
      markChannelMessagesSeen(ch, req.user),
      UserNotification.updateMany(
        { recipientUserId: String(req.user.id), channelId: ch.id, isRead: false },
        { $set: { isRead: true, readAt: new Date().toISOString() } }
      ).catch(() => {}),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Edit a previously sent message (sender only)
chatRouter.patch("/messages/:id", async (req, res, next) => {
  try {
    const msg = await ChatMessage.findOne({ id: req.params.id });
    if (!msg) return res.status(404).json({ error: "Message not found" });
    if (String(msg.senderUserId) !== String(req.user.id)) {
      return res.status(403).json({ error: "Only the sender can edit this message" });
    }
    const ch = await ChatChannel.findOne({ id: msg.channelId });
    if (!ch || !(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied" });
    }

    const cleanText = String(req.body?.text || "").trim();
    const hasAttachments = Array.isArray(msg.attachments) && msg.attachments.length > 0;
    if (!cleanText && !hasAttachments) {
      return res.status(400).json({ error: "Message text cannot be empty" });
    }

    msg.text = cleanText;
    msg.editedAt = new Date().toISOString();
    await msg.save();

    const formattedMsg = formatMessage(msg);
    const recipients = await getChannelMemberUsers(ch);
    const recipientIds = recipients.map((u) => String(u._id));

    pushToUsers(recipientIds, "chat_message_updated", {
      channelId: ch.id,
      message: formattedMsg,
    });

    res.json({ ok: true, message: formattedMsg });
  } catch (err) {
    next(err);
  }
});

// Delete a single message (sender or Admin) + real-time sync + safe media cleanup
chatRouter.delete("/messages/:id", async (req, res, next) => {
  try {
    const msg = await ChatMessage.findOne({ id: req.params.id });
    if (!msg) return res.status(404).json({ error: "Message not found" });
    if (String(msg.senderUserId) !== String(req.user.id) && !isAdminUser(req.user)) {
      return res.status(403).json({ error: "Only the sender or Admin can delete this message" });
    }
    const ch = await ChatChannel.findOne({ id: msg.channelId });
    if (!ch || !(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied" });
    }

    const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
    await ChatMessage.deleteOne({ id: msg.id });

    for (const att of atts) {
      if (att?.cloudinaryPublicId) {
        const stillUsed = await ChatMessage.exists({
          "attachments.cloudinaryPublicId": att.cloudinaryPublicId,
        });
        if (!stillUsed) {
          void deleteFromCloudinary(att.cloudinaryPublicId, att.cloudinaryResourceType || "image");
          for (const p of att?.cloudinaryParts || []) {
            if (p?.publicId) void deleteFromCloudinary(p.publicId, "raw");
          }
        }
      }
      if (att?.storedName) {
        const stillUsedLocal = await ChatMessage.exists({
          "attachments.storedName": att.storedName,
        });
        if (!stillUsedLocal) {
          void deleteGridFsFiles("chat_files", { filename: att.storedName });
        }
      }
    }

    const latest = await ChatMessage.findOne({ channelId: ch.id }).sort({ createdAt: -1 }).lean();
    if (latest) {
      const latestText =
        String(latest.text || "").trim() ||
        (latest.attachments?.length === 1
          ? `📎 ${latest.attachments[0].originalName}`
          : latest.attachments?.length
          ? `📎 ${latest.attachments.length} attachments`
          : "");
      ch.lastMessageAt = latest.createdAt ? new Date(latest.createdAt).toISOString() : ch.lastMessageAt;
      ch.lastMessageText = latestText.slice(0, 140);
      ch.lastSenderName = latest.senderName || "";
    } else {
      ch.lastMessageText = "";
      ch.lastSenderName = "";
    }
    await ch.save();

    const recipients = await getChannelMemberUsers(ch);
    const recipientIds = recipients.map((u) => String(u._id));
    pushToUsers(recipientIds, "chat_message_deleted", {
      channelId: ch.id,
      messageId: msg.id,
      lastMessageAt: ch.lastMessageAt,
      lastMessageText: ch.lastMessageText,
      lastSenderName: ch.lastSenderName,
    });

    res.json({ ok: true, deleted: true, id: msg.id, channelId: ch.id });
  } catch (err) {
    next(err);
  }
});

// Forward any message and/or its attachments to one or more channels or DM teammates
chatRouter.post("/messages/:id/forward", async (req, res, next) => {
  try {
    const srcMsg = await ChatMessage.findOne({ id: req.params.id }).lean();
    if (!srcMsg) return res.status(404).json({ error: "Original message not found" });

    if (srcMsg.channelId === "ch-general") await ensureDefaultGeneralChannel();
    const srcChannel = await ChatChannel.findOne({ id: srcMsg.channelId }).lean();
    if (!srcChannel || !(await canUserAccessChannel(req.user, srcChannel))) {
      return res.status(403).json({ error: "Access denied for original message" });
    }

    const rawChannelIds = Array.isArray(req.body?.targetChannelIds)
      ? req.body.targetChannelIds.map(String).filter(Boolean)
      : [];
    const rawUserIds = Array.isArray(req.body?.targetUserIds)
      ? req.body.targetUserIds.map(String).filter((id) => id && id !== String(req.user.id))
      : [];

    if (rawChannelIds.length === 0 && rawUserIds.length === 0) {
      return res.status(400).json({ error: "Select at least one channel or teammate to forward to." });
    }

    const targetChannelsMap = new Map();

    for (const cid of rawChannelIds) {
      if (cid === "ch-general") await ensureDefaultGeneralChannel();
      const ch = await ChatChannel.findOne({ id: cid });
      if (ch && (await canUserAccessChannel(req.user, ch))) {
        targetChannelsMap.set(ch.id, ch);
      }
    }

    for (const uid of rawUserIds) {
      const targetUser = await User.findById(uid).lean();
      if (!targetUser || !targetUser.isActive) continue;
      const pair = [String(req.user.id), String(targetUser._id)].sort();
      const pairId = `dm-${pair[0]}-${pair[1]}`;
      let dmCh = await ChatChannel.findOne({ id: pairId });
      if (!dmCh) {
        dmCh = await ChatChannel.create({
          id: pairId,
          name: `${req.user.name} & ${targetUser.name}`,
          slug: `dm-${pair[0].slice(-4)}-${pair[1].slice(-4)}`,
          type: "dm",
          clientId: "",
          clientName: "Direct Message",
          color: "#0ea5e9",
          description: `Direct chat between ${req.user.name} and ${targetUser.name}`,
          memberUserIds: pair,
          createdById: String(req.user.id),
          createdByName: req.user.name,
          lastMessageAt: new Date().toISOString(),
          lastMessageText: "",
          lastSenderName: "",
        });
        const formattedNew = await formatChannelForUser(dmCh.toObject(), req.user.id, new Map(), [
          req.user,
          targetUser,
        ]);
        pushToUsers(pair, "channel_created", formattedNew);
      }
      targetChannelsMap.set(dmCh.id, dmCh);
    }

    const targetChannels = Array.from(targetChannelsMap.values());
    if (targetChannels.length === 0) {
      return res.status(400).json({ error: "No valid target chat found" });
    }

    const srcAtts = Array.isArray(srcMsg.attachments) ? srcMsg.attachments : [];
    const createdMessages = [];
    for (const targetCh of targetChannels) {
      const clonedAtts = srcAtts.map((a) => ({
        id: `att-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
        originalName: a.originalName || "file",
        storedName: a.storedName || "",
        url: a.url || "",
        mimeType: a.mimeType || "",
        kind: a.kind || "file",
        sizeBytes: Number(a.sizeBytes) || 0,
        cloudinaryPublicId: a.cloudinaryPublicId || "",
        cloudinaryResourceType: a.cloudinaryResourceType || "",
        cloudinaryParts: Array.isArray(a.cloudinaryParts) ? a.cloudinaryParts : [],
      }));

      const posted = await publishChannelMessage({
        channel: targetCh,
        actorUser: req.user,
        text: srcMsg.text || "",
        forwardedFrom: {
          messageId: srcMsg.id,
          senderName: srcMsg.senderName || "Team",
        },
        attachments: clonedAtts,
      });
      createdMessages.push(posted);
    }

    res.status(201).json({
      ok: true,
      forwardedCount: createdMessages.length,
      targetChannelIds: targetChannels.map((c) => c.id),
      messages: createdMessages,
    });
  } catch (err) {
    next(err);
  }
});

// Toggle / set WhatsApp-style emoji reaction on any message
chatRouter.post("/messages/:id/react", async (req, res, next) => {
  try {
    const emoji = String(req.body?.emoji || "").trim().slice(0, 16);
    if (!emoji) return res.status(400).json({ error: "Emoji is required" });

    const msg = await ChatMessage.findOne({ id: req.params.id });
    if (!msg) return res.status(404).json({ error: "Message not found" });
    const ch = await ChatChannel.findOne({ id: msg.channelId });
    if (!ch || !(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied" });
    }

    const uid = String(req.user.id);
    const list = Array.isArray(msg.reactions)
      ? msg.reactions.map((r) => ({
          emoji: String(r.emoji || ""),
          userId: String(r.userId || ""),
          userName: String(r.userName || "Team"),
        }))
      : [];
    const existingIdx = list.findIndex((r) => String(r.userId) === uid);

    if (existingIdx !== -1 && list[existingIdx].emoji === emoji) {
      list.splice(existingIdx, 1);
    } else if (existingIdx !== -1) {
      list[existingIdx] = { emoji, userId: uid, userName: req.user.name || "Team" };
    } else {
      list.push({ emoji, userId: uid, userName: req.user.name || "Team" });
    }

    msg.reactions = list;
    await msg.save();

    const formattedMsg = formatMessage(msg);
    const recipients = await getChannelMemberUsers(ch);
    const recipientIds = recipients.map((u) => String(u._id));
    pushToUsers(recipientIds, "chat_message_updated", {
      channelId: ch.id,
      message: formattedMsg,
    });

    res.json({ ok: true, message: formattedMsg });
  } catch (err) {
    next(err);
  }
});

// Real-time Audio / Video / Screen-Sharing Call Signaling (1-on-1 & Group Calls)
chatRouter.post("/call/signal", async (req, res, next) => {
  try {
    const {
      callId = "",
      signalType = "",
      targetUserIds = [],
      channelId = "",
      channelName = "",
      mode = "audio",
      payload = null,
    } = req.body || {};

    if (!callId || !signalType) {
      return res.status(400).json({ error: "callId and signalType are required" });
    }

    let resolvedTargets = Array.isArray(targetUserIds)
      ? targetUserIds.map(String).filter((id) => id && id !== String(req.user.id))
      : [];

    if (resolvedTargets.length === 0 && channelId) {
      if (channelId === "ch-general") await ensureDefaultGeneralChannel();
      const ch = await ChatChannel.findOne({ id: String(channelId) }).lean();
      if (ch && (await canUserAccessChannel(req.user, ch))) {
        const members = await getChannelMemberUsers(ch);
        resolvedTargets = members
          .map((u) => String(u._id))
          .filter((id) => id !== String(req.user.id));
      }
    }

    if (resolvedTargets.length > 0) {
      pushToUsers(resolvedTargets, "call_signal", {
        callId: String(callId),
        signalType: String(signalType),
        fromUserId: String(req.user.id),
        fromUserName: req.user.name || "Team Member",
        fromUserRole: req.user.role || "user",
        channelId: String(channelId || ""),
        channelName: String(channelName || ""),
        mode: String(mode || "audio"),
        payload,
        sentAt: new Date().toISOString(),
      });
    }

    res.json({ ok: true, deliveredTo: resolvedTargets.length });
  } catch (err) {
    next(err);
  }
});

// Upload any image, video, audio, PDF, doc, or file into a chat channel
chatRouter.post("/channels/:id/upload", uploadChatFiles.array("files", 10), async (req, res, next) => {
  try {
    if (req.params.id === "ch-general") {
      await ensureDefaultGeneralChannel();
    }
    const ch = await ChatChannel.findOne({ id: req.params.id });
    if (!ch) return res.status(404).json({ error: "Channel not found" });
    if (!(await canUserAccessChannel(req.user, ch))) {
      return res.status(403).json({ error: "Access denied for this channel" });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    const text = String(req.body?.text || "").trim();
    if (files.length === 0 && !text) {
      return res.status(400).json({ error: "Please attach at least one file or enter a message" });
    }

    // Upload to Cloudinary first (fallback cleanly to MongoDB GridFS if unconfigured or unavailable)
    const attachments = await Promise.all(
      files.map(async (f) => {
        const up = await uploadToCloudinary({
          localPath: f.path,
          folder: "big-leap-os/chat",
          publicId: `chat_${f.filename}`,
          mimeType: f.mimetype || "application/octet-stream",
          originalName: f.originalname || f.filename,
        });

        let finalUrl = `/api/chat/files/${encodeURIComponent(f.filename)}`;
        let cloudId = "";
        let cloudType = "";
        let cloudParts = [];

        if (up.ok && up.isMultipart && Array.isArray(up.parts) && up.parts.length > 0) {
          cloudParts = up.parts;
          cloudId = up.parts[0]?.publicId || "";
          cloudType = "raw";
          try {
            if (f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
          } catch {}
        } else if (up.ok && up.secureUrl) {
          finalUrl = up.secureUrl;
          cloudId = up.publicId || "";
          cloudType = up.resourceType || "";
          try {
            if (f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
          } catch {}
        } else {
          await saveFileToGridFs("chat_files", f.filename, f.path, {
            channelId: ch.id,
            originalName: f.originalname || f.filename,
            mimeType: f.mimetype || "application/octet-stream",
          });
          void checkAndAutoOffloadAtThreshold({ thresholdPct: 80, reason: "upload_fallback" });
        }

        return {
          id: `att-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
          originalName: f.originalname || f.filename,
          storedName: f.filename,
          url: finalUrl,
          mimeType: f.mimetype || "application/octet-stream",
          kind: detectAttachmentKind(f.mimetype, f.originalname),
          sizeBytes: Number(f.size) || 0,
          cloudinaryPublicId: cloudId,
          cloudinaryResourceType: cloudType,
          cloudinaryParts: cloudParts,
        };
      })
    );

    let parsedReply = null;
    if (req.body?.replyTo) {
      try {
        parsedReply = typeof req.body.replyTo === "string" ? JSON.parse(req.body.replyTo) : req.body.replyTo;
      } catch {}
    }

    const formattedMsg = await publishChannelMessage({
      channel: ch,
      actorUser: req.user,
      text,
      taskId: String(req.body?.taskId || ""),
      replyTo: parsedReply,
      attachments,
    });

    res.status(201).json({ ok: true, message: formattedMsg, attachments });
  } catch (err) {
    next(err);
  }
});

// Notification Feed & Read Receipts for Tasks + Project Channels + DMs
userNotificationsRouter.get("/feed", async (req, res, next) => {
  try {
    const rows = await UserNotification.find({ recipientUserId: String(req.user.id) })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const notifications = rows.map(formatUserNotification);
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ ok: true, notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

userNotificationsRouter.post("/read", async (req, res, next) => {
  try {
    const { all = false, ids = [], channelId = "", notificationId = "" } = req.body || {};
    const nowIso = new Date().toISOString();
    const filter = { recipientUserId: String(req.user.id), isRead: false };

    if (all) {
      await UserNotification.updateMany(filter, { $set: { isRead: true, readAt: nowIso } });
    } else if (channelId) {
      await UserNotification.updateMany(
        { ...filter, channelId: String(channelId) },
        { $set: { isRead: true, readAt: nowIso } }
      );
    } else if (notificationId) {
      await UserNotification.updateOne(
        { ...filter, id: String(notificationId) },
        { $set: { isRead: true, readAt: nowIso } }
      );
    } else if (Array.isArray(ids) && ids.length > 0) {
      await UserNotification.updateMany(
        { ...filter, id: { $in: ids.map(String) } },
        { $set: { isRead: true, readAt: nowIso } }
      );
    }

    const remaining = await UserNotification.countDocuments({
      recipientUserId: String(req.user.id),
      isRead: false,
    });
    res.json({ ok: true, unreadCount: remaining });
  } catch (err) {
    next(err);
  }
});
