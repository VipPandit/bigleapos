import { Router } from "express";
import multer from "multer";
import path from "node:path";
import { Approval, AuditLog, Client, ContentVersion, Post, PublishingLog, Task, Workflow } from "../models/index.js";
import { toUtcIso } from "../seed.js";
import { dispatchPostPublish } from "../services/publishers/index.js";
import { GENERATED_IMAGES_DIR, runSelectiveRegenerate } from "../services/aiAgents.js";
import { saveFileToGridFs } from "../services/gridfsBackup.js";
import { uploadToCloudinary } from "../services/cloudinaryStorage.js";
import { runWithAiProgress } from "../services/aiProgress.js";
import { sendApprovalReminder } from "../services/notifications.js";
import { runSchedulerTick } from "../services/scheduler.js";
import { canAccessClient } from "../middleware/auth.js";

const postMediaStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, GENERATED_IMAGES_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase() || (file.mimetype?.includes("webm") ? ".webm" : ".mp4");
    const safePostId = String(req.params.id || "POST").replace(/[^a-zA-Z0-9_-]/g, "_");
    cb(null, `${safePostId}-${Date.now().toString().slice(-6)}${ext}`);
  },
});

const uploadPostMedia = multer({
  storage: postMediaStorage,
  limits: { fileSize: 80 * 1024 * 1024 },
});

export const postsRouter = Router();

export function formatPost(doc) {
  if (!doc) return null;
  return {
    id: doc.id,
    clientId: doc.clientId,
    clientName: doc.clientName,
    platform: doc.platform,
    topic: doc.topic,
    caption: doc.caption,
    contentType: doc.contentType || "",
    postFormat: doc.postFormat || "",
    cta: doc.cta || "",
    dayLabel: doc.dayLabel || "",
    parentGroupId: doc.parentGroupId || "",
    distributionMode: doc.distributionMode || "independent",
    isLinked: Boolean(doc.isLinked),
    pillar: doc.pillar || "",
    objective: doc.objective || "",
    keywords: doc.keywords || [],
    creativeBrief: doc.creativeBrief || "",
    carouselSlides: doc.carouselSlides || [],
    carouselSlideCount: doc.carouselSlideCount || 5,
    carouselSlideItems: doc.carouselSlideItems || [],
    reelDuration: doc.reelDuration || "30s",
    reelScenes: doc.reelScenes || [],
    script: doc.script || "",
    researchSourceIds: doc.researchSourceIds || [],
    publishMode: doc.publishMode || "auto",
    mediaUrl: doc.mediaUrl,
    mediaType: doc.mediaType,
    scheduledDate: doc.scheduledDate,
    scheduledTime: doc.scheduledTime,
    scheduledAt: doc.scheduledAt,
    timezone: doc.timezone,
    status: doc.status,
    assignee: doc.assignee,
    assignedUserId: doc.assignedUserId ?? null,
    imagePrompt: doc.imagePrompt || "",
    imageStyle: doc.imageStyle || "",
    imageDos: doc.imageDos || "",
    imageDonts: doc.imageDonts || "",
    logoVariantUsed: doc.logoVariantUsed || "",
    calendarApproved: Boolean(doc.calendarApproved),
    titleMaxWords: doc.titleMaxWords || 0,
    captionMaxWords: doc.captionMaxWords || 0,
    hashtagCount: doc.hashtagCount || 0,
    aiScore: doc.aiScore,
    version: doc.version,
    versionLocked: Boolean(doc.versionLocked),
    platformPostId: doc.platformPostId,
    postUrl: doc.postUrl,
    publishedAt: doc.publishedAt,
    errorMessage: doc.errorMessage,
    retryCount: doc.retryCount,
    approvalRequestedAt: doc.approvalRequestedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function generatePostId(clientId, platform) {
  const platCodeMap = {
    LinkedIn: "LI",
    Instagram: "IG",
    Facebook: "FB",
    X: "X",
    YouTube: "YT",
    "Google Business": "GB",
  };
  const prefix = clientId.toUpperCase();
  const plat = platCodeMap[platform] || "SM";
  const count = (await Post.countDocuments()) + 1;
  const suffix = String(count).padStart(3, "0");
  return `${prefix}-${plat}-${suffix}-${Date.now().toString().slice(-3)}`;
}

postsRouter.get("/", async (req, res, next) => {
  try {
    const { clientId, status, platform } = req.query;
    const filter = {};
    if (clientId && clientId !== "all") filter.clientId = clientId;
    if (status && status !== "all") filter.status = status;
    if (platform && platform !== "all") filter.platform = platform;

    const rows = (await Post.find(filter).sort({ scheduledAt: 1, createdAt: -1 }).lean()).filter((r) =>
      canAccessClient(req.user, r.clientId)
    );
    res.json({ posts: rows.map(formatPost) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/", async (req, res, next) => {
  try {
    const {
      clientId,
      platform,
      platforms,
      distributionMode = "independent",
      topic,
      caption = "",
      contentType = "",
      postFormat = "",
      cta = "",
      pillar = "",
      objective = "",
      creativeBrief = "",
      publishMode = "auto",
      mediaUrl = "",
      mediaType = "none",
      scheduledDate,
      scheduledTime = "10:00",
      timezone = "Asia/Kolkata",
      status = "scheduled",
      assignee = "Priya S.",
      aiScore = 88,
    } = req.body || {};

    const targetPlatforms = Array.isArray(platforms) && platforms.length > 0 ? platforms : platform ? [platform] : [];
    if (!clientId || targetPlatforms.length === 0 || !topic || !scheduledDate) {
      return res.status(400).json({ error: "clientId, platform(s), topic, and scheduledDate are required" });
    }
    if (!canAccessClient(req.user, clientId)) {
      return res.status(403).json({ error: "Access denied: project is not assigned to you" });
    }

    const client = await Client.findOne({ id: clientId }).lean();
    if (!client) return res.status(404).json({ error: "Client not found" });

    const scheduledAt = toUtcIso(scheduledDate, scheduledTime, timezone);
    const versionLocked = status === "scheduled";
    const approvalRequestedAt = status === "client-approval" ? new Date().toISOString() : null;
    const isLinked = targetPlatforms.length > 1 && distributionMode !== "independent";
    const parentGroupId = isLinked ? `GRP-${Date.now().toString().slice(-6)}` : "";

    const createdList = [];
    for (const plat of targetPlatforms) {
      const id = await generatePostId(clientId, plat);
      const created = await Post.create({
        id,
        clientId: client.id,
        clientName: client.name,
        platform: plat,
        topic,
        caption,
        contentType,
        postFormat,
        cta,
        parentGroupId,
        distributionMode,
        isLinked,
        pillar,
        objective,
        creativeBrief,
        publishMode,
        mediaUrl,
        mediaType,
        scheduledDate,
        scheduledTime,
        scheduledAt,
        timezone,
        status,
        assignee,
        aiScore: Number(aiScore) || 0,
        version: 1,
        versionLocked,
        approvalRequestedAt,
      });

      await ContentVersion.create({
        postId: id,
        version: 1,
        topic,
        caption,
        mediaUrl,
        changedBy: req.user?.name || assignee,
        changeNote: `Created (${status}${isLinked ? ` • linked ${distributionMode}` : ""})`,
      });
      createdList.push(formatPost(created));
    }

    await AuditLog.create({
      clientId: client.id,
      userId: req.user?.id || "",
      userName: req.user?.name || assignee,
      action: "post.create",
      entityType: "post",
      entityId: createdList[0].id,
      details: `Created ${createdList.length} post(s) on ${targetPlatforms.join(", ")}`,
    });

    await Workflow.updateOne({ id: "WF-16" }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
    res.status(201).json({ post: createdList[0], posts: createdList });
  } catch (err) {
    next(err);
  }
});

postsRouter.use("/:id", async (req, res, next) => {
  try {
    const p = await Post.findOne({ id: req.params.id }).select("clientId").lean();
    if (p && !canAccessClient(req.user, p.clientId)) {
      return res.status(403).json({ error: "Access denied: post belongs to an unassigned project" });
    }
    next();
  } catch (err) {
    next(err);
  }
});

postsRouter.patch("/:id", async (req, res, next) => {
  try {
    const existing = await Post.findOne({ id: req.params.id });
    if (!existing) return res.status(404).json({ error: "Post not found" });

    const {
      topic = existing.topic,
      caption = existing.caption,
      contentType = existing.contentType,
      postFormat = existing.postFormat,
      cta = existing.cta,
      pillar = existing.pillar,
      imagePrompt = existing.imagePrompt,
      carouselSlideCount = existing.carouselSlideCount,
      carouselSlides = existing.carouselSlides,
      carouselSlideItems = existing.carouselSlideItems,
      reelDuration = existing.reelDuration,
      reelScenes = existing.reelScenes,
      script = existing.script,
      calendarApproved = existing.calendarApproved,
      mediaUrl = existing.mediaUrl,
      mediaType = existing.mediaType,
      scheduledDate = existing.scheduledDate,
      scheduledTime = existing.scheduledTime,
      timezone = existing.timezone,
      status,
      assignee = existing.assignee,
      changedBy = "Team",
    } = req.body || {};

    const contentChanged = topic !== existing.topic || caption !== existing.caption || mediaUrl !== existing.mediaUrl;
    let nextStatus = status || existing.status;
    let nextVersion = existing.version;
    let nextLocked = existing.versionLocked;

    if (contentChanged && (existing.versionLocked || existing.status === "scheduled")) {
      nextVersion += 1;
      nextLocked = false;
      if (!status) nextStatus = "internal-approval";
    } else if (contentChanged) {
      nextVersion += 1;
    }

    if (nextStatus === "scheduled") {
      nextLocked = true;
    }

    const scheduledAt = toUtcIso(scheduledDate, scheduledTime, timezone);
    const approvalRequestedAt =
      nextStatus === "client-approval" && existing.status !== "client-approval"
        ? new Date().toISOString()
        : existing.approvalRequestedAt;

    existing.topic = topic;
    existing.caption = caption;
    existing.contentType = contentType;
    existing.postFormat = postFormat;
    existing.cta = cta;
    existing.pillar = pillar;
    existing.imagePrompt = imagePrompt;
    existing.carouselSlideCount = Math.min(10, Math.max(2, Number(carouselSlideCount) || 5));
    if (Array.isArray(carouselSlides)) existing.carouselSlides = carouselSlides;
    if (Array.isArray(carouselSlideItems)) existing.carouselSlideItems = carouselSlideItems;
    existing.reelDuration = reelDuration || existing.reelDuration || "30s";
    if (Array.isArray(reelScenes)) existing.reelScenes = reelScenes;
    existing.script = script ?? existing.script;
    existing.calendarApproved = Boolean(calendarApproved);
    existing.mediaUrl = mediaUrl;
    existing.mediaType = mediaType;
    existing.scheduledDate = scheduledDate;
    existing.scheduledTime = scheduledTime;
    existing.scheduledAt = scheduledAt;
    existing.timezone = timezone;
    existing.status = nextStatus;
    existing.assignee = assignee;
    existing.version = nextVersion;
    existing.versionLocked = nextLocked;
    existing.approvalRequestedAt = approvalRequestedAt;
    await existing.save();

    if (contentChanged) {
      await ContentVersion.create({
        postId: existing.id,
        version: nextVersion,
        topic,
        caption,
        mediaUrl,
        changedBy,
        changeNote: "Content updated",
      });
    }

    if (req.body?.updateLinked && existing.parentGroupId) {
      const siblings = await Post.find({ parentGroupId: existing.parentGroupId, id: { $ne: existing.id } });
      for (const sib of siblings) {
        sib.topic = topic;
        sib.caption = caption;
        sib.mediaUrl = mediaUrl;
        sib.mediaType = mediaType;
        if (contentChanged && (sib.versionLocked || sib.status === "scheduled")) {
          sib.version = (sib.version || 1) + 1;
          sib.versionLocked = false;
          sib.status = "internal-approval";
        }
        await sib.save();
        await ContentVersion.create({
          postId: sib.id,
          version: sib.version,
          topic,
          caption,
          mediaUrl,
          changedBy,
          changeNote: `Linked update from ${existing.id}`,
        });
      }
    }

    res.json({ post: formatPost(existing) });
  } catch (err) {
    next(err);
  }
});

postsRouter.delete("/:id", async (req, res, next) => {
  try {
    const info = await Post.deleteOne({ id: req.params.id });
    if (info.deletedCount === 0) return res.status(404).json({ error: "Post not found" });
    await Promise.all([
      ContentVersion.deleteMany({ postId: req.params.id }),
      Approval.deleteMany({ postId: req.params.id }),
    ]);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/publish-now", async (req, res) => {
  try {
    const outcome = await dispatchPostPublish(req.params.id, { force: Boolean(req.body?.force) });
    res.json({
      ok: true,
      skipped: outcome.skipped,
      mode: outcome.mode,
      post: formatPost(outcome.post),
      result: outcome.result,
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

postsRouter.post("/:id/retry", async (req, res) => {
  try {
    const outcome = await dispatchPostPublish(req.params.id, { force: true });
    res.json({ ok: true, mode: outcome.mode, post: formatPost(outcome.post), result: outcome.result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

postsRouter.post("/:id/approve", async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });

    const {
      stage = "client",
      approver = "Approver",
      comment = "",
      scheduledDate = post.scheduledDate,
      scheduledTime = post.scheduledTime,
      timezone = post.timezone || "Asia/Kolkata",
    } = req.body || {};

    const clientDoc = await Client.findOne({ id: post.clientId }).select("clientApprovalEnabled").lean();
    const needsClientStage = clientDoc ? clientDoc.clientApprovalEnabled !== false : true;
    const nextStatus = stage === "internal" && needsClientStage ? "client-approval" : "scheduled";
    const versionLocked = nextStatus === "scheduled";
    const approvalRequestedAt = nextStatus === "client-approval" ? new Date().toISOString() : post.approvalRequestedAt;
    const nextScheduledAt = toUtcIso(scheduledDate, scheduledTime, timezone);

    post.status = nextStatus;
    post.versionLocked = versionLocked;
    post.approvalRequestedAt = approvalRequestedAt;
    post.scheduledDate = scheduledDate;
    post.scheduledTime = scheduledTime;
    post.scheduledAt = nextScheduledAt;
    post.timezone = timezone;
    await post.save();

    await Approval.create({
      postId: post.id,
      stage,
      approver: req.user?.name || approver,
      decision: "approved",
      comment,
      version: post.version,
    });

    await AuditLog.create({
      clientId: post.clientId,
      userId: req.user?.id || "",
      userName: req.user?.name || approver,
      action: `post.approve.${stage}`,
      entityType: "post",
      entityId: post.id,
      details: `Approved v${post.version} -> ${nextStatus}`,
    });

    if (nextStatus === "client-approval") {
      await sendApprovalReminder(post, "initial_request").catch(() => { });
    }

    await Workflow.updateOne(
      { id: stage === "internal" ? "WF-13" : "WF-16" },
      { $inc: { runs: 1 }, $set: { lastRun: "Just now" } }
    );

    if (nextStatus === "scheduled" && nextScheduledAt <= new Date().toISOString()) {
      await runSchedulerTick().catch(() => { });
    }

    const updated = await Post.findOne({ id: post.id }).lean();
    res.json({ post: formatPost(updated) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/bulk-approve", async (req, res, next) => {
  try {
    const { postIds = [], stage = "internal" } = req.body || {};
    if (!Array.isArray(postIds) || postIds.length === 0) {
      return res.status(400).json({ error: "postIds array is required" });
    }
    const updated = [];
    for (const pid of postIds) {
      const post = await Post.findOne({ id: pid });
      if (!post || !canAccessClient(req.user, post.clientId)) continue;
      const clientDoc = await Client.findOne({ id: post.clientId }).select("clientApprovalEnabled").lean();
      const needsClientStage = clientDoc ? clientDoc.clientApprovalEnabled !== false : true;
      const nextStatus = stage === "internal" && needsClientStage ? "client-approval" : "scheduled";
      post.status = nextStatus;
      post.versionLocked = nextStatus === "scheduled";
      if (nextStatus === "client-approval") post.approvalRequestedAt = new Date().toISOString();
      await post.save();
      await Approval.create({
        postId: post.id,
        stage,
        approver: req.user?.name || "Bulk Approver",
        decision: "approved",
        comment: "Bulk approved",
        version: post.version,
      });
      updated.push(formatPost(post.toObject()));
    }
    res.json({ ok: true, count: updated.length, posts: updated });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/request-changes", async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });

    const { stage = "internal", approver = "Reviewer", comment = "Revisions requested" } = req.body || {};
    post.status = "revision";
    post.versionLocked = false;
    await post.save();

    await Approval.create({
      postId: post.id,
      stage,
      approver,
      decision: "changes_requested",
      comment,
      version: post.version,
    });

    const taskId = `T-REV-${Date.now().toString().slice(-4)}`;
    await Task.create({
      id: taskId,
      title: `${post.clientName} – Revise ${post.id}: ${comment.slice(0, 60)}`,
      client: post.clientName,
      clientId: post.clientId,
      postId: post.id,
      assignee: post.assignee || "Priya S.",
      priority: "high",
      due: "Today",
      status: "pending",
    });

    await Workflow.updateOne({ id: "WF-14" }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
    res.json({ post: formatPost(post), createdTaskId: taskId });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/send-reminder", async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id }).lean();
    if (!post) return res.status(404).json({ error: "Post not found" });

    const result = await sendApprovalReminder(post, "manual_reminder");
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

// ContentOS v1.1: Duplicate, Lock/Unlock, Unlink, Linked Sibling Updates, Selective Regenerate, Version Undo & Manual Publish Confirm
postsRouter.post("/:id/duplicate", async (req, res, next) => {
  try {
    const src = await Post.findOne({ id: req.params.id }).lean();
    if (!src) return res.status(404).json({ error: "Post not found" });
    const nextDate = req.body?.scheduledDate || src.scheduledDate;
    const nextPlatform = req.body?.platform || src.platform;
    const newId = await generatePostId(src.clientId, nextPlatform);
    const created = await Post.create({
      ...src,
      _id: undefined,
      id: newId,
      platform: nextPlatform,
      topic: `${src.topic} (Copy)`,
      scheduledDate: nextDate,
      scheduledAt: toUtcIso(nextDate, src.scheduledTime || "10:00", src.timezone || "Asia/Kolkata"),
      status: "draft",
      version: 1,
      versionLocked: false,
      platformPostId: "",
      postUrl: "",
      publishedAt: null,
      createdAt: undefined,
      updatedAt: undefined,
    });
    await ContentVersion.create({
      postId: newId,
      version: 1,
      topic: created.topic,
      caption: created.caption,
      mediaUrl: created.mediaUrl,
      changedBy: req.user?.name || "Team",
      changeNote: `Duplicated from ${src.id}`,
    });
    res.status(201).json({ post: formatPost(created.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/lock", async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });
    post.versionLocked = req.body?.locked !== undefined ? Boolean(req.body.locked) : !post.versionLocked;
    await post.save();
    res.json({ post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/upload-media", uploadPostMedia.single("file"), async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });
    if (!req.file) return res.status(400).json({ error: "Media file (.mp4, .webm, .mov, .png, .jpg) is required" });

    const up = await uploadToCloudinary({
      localPath: req.file.path,
      folder: "big-leap-os/media",
      publicId: `media_${req.file.filename}`,
      mimeType: req.file.mimetype || "application/octet-stream",
      originalName: req.file.originalname || req.file.filename,
    });

    const publicBase = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
    let mediaUrl = `${publicBase}/api/media/generated/${req.file.filename}`;
    if (up.ok && up.secureUrl) {
      mediaUrl = up.secureUrl;
      post.cloudinaryPublicId = up.publicId || "";
      post.cloudinaryResourceType = up.resourceType || "";
    } else {
      await saveFileToGridFs("media_files", req.file.filename, req.file.path, {
        postId: post.id,
        clientId: post.clientId,
        originalName: req.file.originalname || req.file.filename,
        mimeType: req.file.mimetype || "application/octet-stream",
      });
    }

    const isVideo =
      (req.file.mimetype || "").startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(req.file.originalname || "");

    post.mediaUrl = mediaUrl;
    post.mediaType = isVideo ? "video" : "image";
    post.version = (post.version || 1) + 1;
    await post.save();

    await ContentVersion.create({
      postId: post.id,
      version: post.version,
      topic: post.topic,
      caption: post.caption,
      mediaUrl,
      changedBy: req.user?.name || "Media Upload",
      changeNote: isVideo ? "Uploaded / compiled Reel video" : "Uploaded creative image",
    });

    res.json({ ok: true, mediaUrl, mediaType: post.mediaType, post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/unlink", async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });
    post.isLinked = false;
    post.parentGroupId = "";
    post.distributionMode = "independent";
    await post.save();
    res.json({ post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/upload-media", uploadPostMedia.single("file"), async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });
    if (!req.file) return res.status(400).json({ error: "Media file (.mp4, .webm, .mov, .png, .jpg) is required" });

    const up = await uploadToCloudinary({
      localPath: req.file.path,
      folder: "big-leap-os/media",
      publicId: `media_${req.file.filename}`,
      mimeType: req.file.mimetype || "application/octet-stream",
      originalName: req.file.originalname || req.file.filename,
    });

    const publicBase = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
    let mediaUrl = `${publicBase}/api/media/generated/${req.file.filename}`;
    if (up.ok && up.secureUrl) {
      mediaUrl = up.secureUrl;
      post.cloudinaryPublicId = up.publicId || "";
      post.cloudinaryResourceType = up.resourceType || "";
    } else {
      await saveFileToGridFs("media_files", req.file.filename, req.file.path, {
        postId: post.id,
        clientId: post.clientId,
        originalName: req.file.originalname || req.file.filename,
        mimeType: req.file.mimetype || "application/octet-stream",
      });
    }

    const isVideo =
      (req.file.mimetype || "").startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(req.file.originalname || "");

    post.mediaUrl = mediaUrl;
    post.mediaType = isVideo ? "video" : "image";
    post.version = (post.version || 1) + 1;
    await post.save();

    await ContentVersion.create({
      postId: post.id,
      version: post.version,
      topic: post.topic,
      caption: post.caption,
      mediaUrl,
      changedBy: req.user?.name || "Media Upload",
      changeNote: isVideo ? "Uploaded / compiled Reel video" : "Uploaded creative image",
    });

    res.json({ ok: true, mediaUrl, mediaType: post.mediaType, post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/regenerate", async (req, res, next) => {
  try {
    const { mode = "caption" } = req.body || {};
    const updated = await runWithAiProgress(req, { label: `Regenerate ${mode} (${req.params.id})`, totalSteps: 2 }, () =>
      runSelectiveRegenerate({
        postId: req.params.id,
        mode,
        userName: req.user?.name || "AI Studio",
      })
    );
    res.json({ post: formatPost(updated) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

postsRouter.get("/:id/versions", async (req, res, next) => {
  try {
    const versions = await ContentVersion.find({ postId: req.params.id }).sort({ version: -1 }).lean();
    res.json({ versions });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/restore-version", async (req, res, next) => {
  try {
    const { version } = req.body || {};
    const target = await ContentVersion.findOne({ postId: req.params.id, version: Number(version) }).lean();
    if (!target) return res.status(404).json({ error: "Requested version not found" });
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });

    post.topic = target.topic || post.topic;
    post.caption = target.caption || post.caption;
    post.mediaUrl = target.mediaUrl ?? post.mediaUrl;
    post.version = (post.version || 1) + 1;
    post.versionLocked = false;
    if (["scheduled", "published"].includes(post.status)) {
      post.status = "draft";
    }
    await post.save();

    await ContentVersion.create({
      postId: post.id,
      version: post.version,
      topic: post.topic,
      caption: post.caption,
      mediaUrl: post.mediaUrl,
      changedBy: req.user?.name || "Team",
      changeNote: `Restored v${target.version}`,
    });

    res.json({ post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/upload-media", uploadPostMedia.single("file"), async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });
    if (!req.file) return res.status(400).json({ error: "Media file (.mp4, .webm, .mov, .png, .jpg) is required" });

    const up = await uploadToCloudinary({
      localPath: req.file.path,
      folder: "big-leap-os/media",
      publicId: `media_${req.file.filename}`,
      mimeType: req.file.mimetype || "application/octet-stream",
      originalName: req.file.originalname || req.file.filename,
    });

    const publicBase = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
    let mediaUrl = `${publicBase}/api/media/generated/${req.file.filename}`;
    if (up.ok && up.secureUrl) {
      mediaUrl = up.secureUrl;
      post.cloudinaryPublicId = up.publicId || "";
      post.cloudinaryResourceType = up.resourceType || "";
    } else {
      await saveFileToGridFs("media_files", req.file.filename, req.file.path, {
        postId: post.id,
        clientId: post.clientId,
        originalName: req.file.originalname || req.file.filename,
        mimeType: req.file.mimetype || "application/octet-stream",
      });
    }

    const isVideo =
      (req.file.mimetype || "").startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(req.file.originalname || "");

    post.mediaUrl = mediaUrl;
    post.mediaType = isVideo ? "video" : "image";
    post.version = (post.version || 1) + 1;
    await post.save();

    await ContentVersion.create({
      postId: post.id,
      version: post.version,
      topic: post.topic,
      caption: post.caption,
      mediaUrl,
      changedBy: req.user?.name || "Media Upload",
      changeNote: isVideo ? "Uploaded / compiled Reel video" : "Uploaded creative image",
    });

    res.json({ ok: true, mediaUrl, mediaType: post.mediaType, post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/manual-publish", async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });
    const nowIso = new Date().toISOString();
    const { postUrl = "" } = req.body || {};
    post.status = "published";
    post.publishMode = "manual";
    post.publishedAt = nowIso;
    post.platformPostId = `manual_${Date.now()}`;
    post.postUrl = postUrl || `https://manual-confirmed.local/${post.id}`;
    post.versionLocked = true;
    await post.save();

    await PublishingLog.create({
      postId: post.id,
      clientId: post.clientId,
      platform: post.platform,
      mode: "manual",
      status: "success",
      platformPostId: post.platformPostId,
      postUrl: post.postUrl,
      executedAt: nowIso,
    });
    res.json({ post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});

postsRouter.post("/:id/upload-media", uploadPostMedia.single("file"), async (req, res, next) => {
  try {
    const post = await Post.findOne({ id: req.params.id });
    if (!post) return res.status(404).json({ error: "Post not found" });
    if (!req.file) return res.status(400).json({ error: "Media file (.mp4, .webm, .mov, .png, .jpg) is required" });

    const up = await uploadToCloudinary({
      localPath: req.file.path,
      folder: "big-leap-os/media",
      publicId: `media_${req.file.filename}`,
      mimeType: req.file.mimetype || "application/octet-stream",
      originalName: req.file.originalname || req.file.filename,
    });

    const publicBase = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
    let mediaUrl = `${publicBase}/api/media/generated/${req.file.filename}`;
    if (up.ok && up.secureUrl) {
      mediaUrl = up.secureUrl;
      post.cloudinaryPublicId = up.publicId || "";
      post.cloudinaryResourceType = up.resourceType || "";
    } else {
      await saveFileToGridFs("media_files", req.file.filename, req.file.path, {
        postId: post.id,
        clientId: post.clientId,
        originalName: req.file.originalname || req.file.filename,
        mimeType: req.file.mimetype || "application/octet-stream",
      });
    }

    const isVideo =
      (req.file.mimetype || "").startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(req.file.originalname || "");

    post.mediaUrl = mediaUrl;
    post.mediaType = isVideo ? "video" : "image";
    post.version = (post.version || 1) + 1;
    await post.save();

    await ContentVersion.create({
      postId: post.id,
      version: post.version,
      topic: post.topic,
      caption: post.caption,
      mediaUrl,
      changedBy: req.user?.name || "Media Upload",
      changeNote: isVideo ? "Uploaded / compiled Reel video" : "Uploaded creative image",
    });

    res.json({ ok: true, mediaUrl, mediaType: post.mediaType, post: formatPost(post.toObject()) });
  } catch (err) {
    next(err);
  }
});
