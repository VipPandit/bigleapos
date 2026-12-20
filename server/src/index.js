import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

import { connectMongo, disconnectMongo, getActiveMongoUri, MONGODB_URI } from "./mongo.js";
import { Approval, Post } from "./models/index.js";
import { seedIfEmpty, seedUsersIfEmpty, toUtcIso } from "./seed.js";
import { requireAuth } from "./middleware/auth.js";
import { authRouter, usersRouter } from "./routes/auth.js";
import { postsRouter } from "./routes/posts.js";
import { publishingRouter } from "./routes/publishing.js";
import { clientsRouter } from "./routes/clients.js";
import { workspaceRouter } from "./routes/workspace.js";
import { pmRouter } from "./routes/pm.js";
import { chatRouter, userNotificationsRouter } from "./routes/chat.js";
import { ensureDefaultGeneralChannel, emitWorkspaceUpdate } from "./services/realtime.js";
import { startScheduler, getSchedulerStatus, runSchedulerTick } from "./services/scheduler.js";
import { GENERATED_IMAGES_DIR } from "./services/aiAgents.js";
import { verifyApprovalToken } from "./services/notifications.js";
import { ensureFileOnDiskFromGridFs } from "./services/gridfsBackup.js";
import {
  checkAndAutoOffloadAtThreshold,
  ensureCloudinaryMigratedInBackground,
  getCloudinaryConfig,
  getGridFsStorageSummary,
  getLastMigrationStatus,
  getMongoStorageBreakdown,
} from "./services/cloudinaryStorage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "10mb" }));
  app.use(express.text({ type: "text/plain", limit: "64kb" }));

  // Lightweight gzip compression for JSON API payloads >= 1 KB (saves ~70-80% Render bandwidth)
  app.use((req, res, next) => {
    const accept = String(req.headers["accept-encoding"] || "");
    if (!accept.includes("gzip")) return next();
    const origJson = res.json.bind(res);
    res.json = (body) => {
      try {
        const jsonStr = JSON.stringify(body);
        if (!jsonStr || jsonStr.length < 1024 || res.headersSent) {
          return origJson(body);
        }
        const gz = zlib.gzipSync(Buffer.from(jsonStr, "utf8"));
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        return res.send(gz);
      } catch {
        return origJson(body);
      }
    };
    next();
  });

  // Auto-broadcast real-time workspace sync events for any successful mutation
  // so every connected team tab auto-refreshes without manual F5 reloads.
  app.use("/api", (req, res, next) => {
    const method = String(req.method || "").toUpperCase();
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return next();

    const p = String(req.path || "");
    if (
      p.startsWith("/auth/admin/login") ||
      p.startsWith("/auth/user/login") ||
      p.startsWith("/auth/forgot-password") ||
      p.startsWith("/auth/logout") ||
      p.startsWith("/chat/typing") ||
      p.startsWith("/chat/presence") ||
      p.startsWith("/chat/seen") ||
      p.startsWith("/chat/call/signal") ||
      p.startsWith("/notifications/read")
    ) {
      return next();
    }

    res.on("finish", () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      let entity = "workspace";
      if (p.startsWith("/clients")) entity = "clients";
      else if (p.startsWith("/posts")) entity = "posts";
      else if (p.startsWith("/pm")) entity = "pm";
      else if (p.startsWith("/tasks")) entity = "tasks";
      else if (p.startsWith("/users") || p.startsWith("/team") || p.startsWith("/auth/profile")) entity = "users";
      else if (p.startsWith("/settings")) entity = "settings";
      else if (p.startsWith("/ai")) entity = "ai";
      else if (p.startsWith("/publishing") || p.startsWith("/approvals")) entity = "publishing";
      else if (p.startsWith("/reels")) entity = "reels";
      else if (p.startsWith("/reminders")) entity = "reminders";
      else if (p.startsWith("/chat")) entity = "chat";

      emitWorkspaceUpdate(entity, {
        path: p,
        method,
        actorUserId: req.user?.id ? String(req.user.id) : "",
      });
    });

    next();
  });

  app.get("/api/health", async (req, res) => {
    const scheduler = await getSchedulerStatus().catch(() => ({}));
    const payload = {
      ok: true,
      service: "big-leap-os-backend",
      database: "mongodb",
      mongoUri: MONGODB_URI.replace(/\/\/([^:@]+):([^@]+)@/, "//***:***@"),
      scheduler,
      migration: getLastMigrationStatus(),
      now: new Date().toISOString(),
    };

    if (String(req.query?.details || "") === "1") {
      const [cfg, gridfs, mongoStats] = await Promise.all([
        getCloudinaryConfig().catch(() => ({ configured: false, source: "none", cloudName: "" })),
        getGridFsStorageSummary().catch(() => ({ buckets: {}, totalFiles: 0, totalBytes: 0 })),
        getMongoStorageBreakdown().catch(() => ({ ok: false, topCollections: [] })),
      ]);
      const toMb = (bytes = 0) => Number(((Number(bytes) || 0) / (1024 * 1024)).toFixed(2));
      payload.storage = {
        cloudinaryConfigured: Boolean(cfg.configured),
        cloudinarySource: cfg.source || "none",
        cloudName: cfg.cloudName || "",
        mongoDataMb: toMb(mongoStats.dataSizeBytes),
        mongoStorageSizeMb: toMb(mongoStats.storageSizeBytes),
        mongoIndexMb: toMb(mongoStats.indexSizeBytes),
        mongoTotalUsedMb: toMb(mongoStats.totalUsedBytes),
        mongoEffectiveUsedMb: toMb(mongoStats.effectiveUsedBytes || mongoStats.totalUsedBytes),
        mongoUsedPct: mongoStats.usedPct ?? 0,
        mongoDataUsedPct: mongoStats.dataUsedPct ?? 0,
        mongoAllocatedPct: mongoStats.allocatedPct ?? 0,
        mediaGridFsMb: toMb(mongoStats.mediaGridFsBytes),
        textAndAppMb: toMb(mongoStats.textAndAppBytes),
        gridfsFiles: gridfs.totalFiles || 0,
        gridfsReportedMb: toMb(gridfs.totalBytes),
        buckets: gridfs.buckets || {},
        topCollections: (mongoStats.topCollections || []).slice(0, 8).map((c) => ({
          name: c.name,
          count: c.count,
          dataMb: toMb(c.dataBytes),
          storageMb: toMb(c.storageBytes),
        })),
      };
    }

    res.json(payload);
  });

  // Serve generated images & uploaded post media (restores automatically from MongoDB GridFS if disk reset)
  app.get("/api/media/generated/:filename", async (req, res, next) => {
    try {
      const safeName = path.basename(req.params.filename || "");
      const fullPath = path.join(GENERATED_IMAGES_DIR, safeName);
      const exists = safeName ? await ensureFileOnDiskFromGridFs("media_files", safeName, fullPath) : false;
      if (!exists) {
        return res.status(404).json({ error: "Generated media not found" });
      }
      res.sendFile(fullPath);
    } catch (err) {
      next(err);
    }
  });

  // 1-Click signed Email Approval endpoint
  app.get("/api/approvals/email-action", async (req, res) => {
    const { postId = "", action = "approve", token = "" } = req.query;
    if (!verifyApprovalToken(String(postId), String(token))) {
      return res.status(403).send("<h2>Invalid or expired approval link.</h2>");
    }
    const post = await Post.findOne({ id: String(postId) });
    if (!post) return res.status(404).send("<h2>Post not found.</h2>");

    if (action === "approve") {
      const scheduledAt = toUtcIso(post.scheduledDate, post.scheduledTime, post.timezone || "Asia/Kolkata");
      post.status = "scheduled";
      post.versionLocked = true;
      post.scheduledAt = scheduledAt;
      await post.save();

      await Approval.create({
        postId: post.id,
        stage: "email",
        approver: "Email Approver",
        decision: "approved",
        comment: "Approved via email link",
        version: post.version,
      });

      if (scheduledAt <= new Date().toISOString()) {
        await runSchedulerTick().catch(() => {});
      }
      const updated = await Post.findOne({ id: post.id }).lean();
      return res.send(
        `<h2>Approved!</h2><p>Post <strong>${updated.id}</strong> (${updated.platform}) status is now: <strong>${updated.status}</strong>.</p>`
      );
    }

    post.status = "revision";
    post.versionLocked = false;
    await post.save();
    await Approval.create({
      postId: post.id,
      stage: "email",
      approver: "Email Approver",
      decision: "changes_requested",
      comment: "Revision requested via email link",
      version: post.version,
    });
    return res.send(`<h2>Revision Requested</h2><p>Post <strong>${post.id}</strong> moved back to revision.</p>`);
  });

  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/posts", requireAuth, postsRouter);
  app.use("/api/publishing", requireAuth, publishingRouter);
  app.use("/api/clients", requireAuth, clientsRouter);
  app.use("/api/pm", requireAuth, pmRouter);
  app.use("/api/chat", requireAuth, chatRouter);
  app.use("/api/notifications", requireAuth, userNotificationsRouter);
  app.use("/api", requireAuth, workspaceRouter);

  const distDir = path.resolve(__dirname, "../../dist");
  const distIndexPath = path.join(distDir, "index.html");
  if (fs.existsSync(distDir)) {
    let cachedHtmlBuf = null;
    let cachedHtmlGz = null;
    let cachedHtmlEtag = "";
    if (fs.existsSync(distIndexPath)) {
      cachedHtmlBuf = fs.readFileSync(distIndexPath);
      cachedHtmlGz = zlib.gzipSync(cachedHtmlBuf);
      cachedHtmlEtag = `"${crypto.createHash("sha1").update(cachedHtmlBuf).digest("hex").slice(0, 16)}"`;
    }

    app.use(express.static(distDir, { index: false, maxAge: "1d" }));
    app.get("/{*splat}", (req, res) => {
      if (!cachedHtmlBuf) {
        return res.sendFile(distIndexPath);
      }
      res.setHeader("ETag", cachedHtmlEtag);
      res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
      res.setHeader("Vary", "Accept-Encoding");
      if (req.headers["if-none-match"] === cachedHtmlEtag) {
        return res.status(304).end();
      }
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      if (String(req.headers["accept-encoding"] || "").includes("gzip") && cachedHtmlGz) {
        res.setHeader("Content-Encoding", "gzip");
        return res.send(cachedHtmlGz);
      }
      return res.send(cachedHtmlBuf);
    });
  }

  app.use((err, _req, res, _next) => {
    console.error("[API Error]", err);
    res.status(err.status || 500).json({ ok: false, error: err.message || "Internal server error" });
  });

  return app;
}

export async function startServer({ mongoUri = MONGODB_URI, port = PORT } = {}) {
  await connectMongo(mongoUri);
  console.log(`[Big Leap OS MongoDB] connected (${getActiveMongoUri().replace(/\/\/([^:@]+):([^@]+)@/, "//***:***@")})`);
  await seedIfEmpty();
  await seedUsersIfEmpty();
  await ensureDefaultGeneralChannel();

  const app = createApp();
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`[Big Leap OS Backend] listening on http://0.0.0.0:${port}`);
    startScheduler();
    console.log(`[Big Leap OS Scheduler] active (polling every 15s for due scheduled posts)`);
    // Delay background migration & 80% auto-offload check briefly so Render startup /api/health passes fast
    setTimeout(() => {
      void checkAndAutoOffloadAtThreshold({ thresholdPct: 80, reason: "startup" });
    }, 15000);
  });

  const shutdown = async () => {
    try {
      server.close();
      await disconnectMongo();
    } catch {}
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  process.on("unhandledRejection", (reason) => {
    console.error("[Unhandled Promise Rejection]", reason?.message || reason);
  });
  process.on("uncaughtException", (err) => {
    console.error("[Uncaught Exception]", err?.message || err);
  });

  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  startServer().catch((err) => {
    console.error("[Big Leap OS MongoDB Connection Failed]", err.message);
    console.error("Set MONGODB_URI in .env (MongoDB Atlas) or start a local MongoDB server on 127.0.0.1:27017.");
    process.exit(1);
  });
}
