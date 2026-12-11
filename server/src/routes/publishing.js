import { Router } from "express";
import { Client, Post, PublishingLog, SocialAccount } from "../models/index.js";
import { encryptJson, decryptJson, maskCredentialsObject } from "../utils/crypto.js";
import { dispatchPostPublish } from "../services/publishers/index.js";
import { getSchedulerStatus, runSchedulerTick } from "../services/scheduler.js";
import { formatPost } from "./posts.js";
import { canAccessClient, requireAdmin } from "../middleware/auth.js";

export const publishingRouter = Router();

publishingRouter.get("/overview", async (req, res, next) => {
  try {
    const [schedRaw, pubRaw, failRaw, logsRaw, accRaw, clientsRaw, scheduler] = await Promise.all([
      Post.find({ status: "scheduled" }).sort({ scheduledAt: 1 }).lean(),
      Post.find({ status: "published" }).sort({ publishedAt: -1 }).limit(30).lean(),
      Post.find({ status: "failed" }).sort({ updatedAt: -1 }).lean(),
      PublishingLog.find().sort({ executedAt: -1 }).limit(50).lean(),
      SocialAccount.find().sort({ clientId: 1, platform: 1 }).lean(),
      Client.find().select("id name publishingPaused").lean(),
      getSchedulerStatus(),
    ]);

    const clientMap = Object.fromEntries(clientsRaw.map((c) => [c.id, c]));

    const scheduled = schedRaw.filter((r) => canAccessClient(req.user, r.clientId)).map(formatPost);
    const published = pubRaw.filter((r) => canAccessClient(req.user, r.clientId)).map(formatPost);
    const failed = failRaw.filter((r) => canAccessClient(req.user, r.clientId)).map(formatPost);

    const logs = logsRaw
      .filter((l) => canAccessClient(req.user, l.clientId))
      .map((l) => ({
        id: String(l._id),
        post_id: l.postId,
        client_id: l.clientId,
        platform: l.platform,
        mode: l.mode,
        status: l.status,
        platform_post_id: l.platformPostId,
        post_url: l.postUrl,
        error_message: l.errorMessage,
        executed_at: l.executedAt,
      }));

    const accounts = accRaw
      .filter((a) => canAccessClient(req.user, a.clientId))
      .map((a) => {
        const cl = clientMap[a.clientId];
        return {
          id: String(a._id),
          clientId: a.clientId,
          clientName: cl?.name || a.clientId,
          platform: a.platform,
          accountName: a.accountName,
          accountId: a.accountId,
          mode: a.mode,
          status: a.status,
          publishingPaused: Boolean(cl?.publishingPaused),
          credentialsMasked: maskCredentialsObject(decryptJson(a.encryptedCredentials)),
          updatedAt: a.updatedAt,
        };
      });

    res.json({ scheduled, published, failed, logs, accounts, scheduler });
  } catch (err) {
    next(err);
  }
});

publishingRouter.get("/accounts", async (req, res, next) => {
  try {
    const { clientId } = req.query;
    const filter = clientId ? { clientId } : {};
    const rows = (await SocialAccount.find(filter).sort({ clientId: 1, platform: 1 }).lean()).filter((a) =>
      canAccessClient(req.user, a.clientId)
    );

    res.json({
      accounts: rows.map((a) => ({
        id: String(a._id),
        clientId: a.clientId,
        platform: a.platform,
        accountName: a.accountName,
        accountId: a.accountId,
        mode: a.mode,
        status: a.status,
        credentialsMasked: maskCredentialsObject(decryptJson(a.encryptedCredentials)),
        updatedAt: a.updatedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

publishingRouter.put("/accounts", requireAdmin, async (req, res, next) => {
  try {
    const { clientId, platform, accountName, accountId, mode = "sandbox", credentials } = req.body || {};
    if (!clientId || !platform) {
      return res.status(400).json({ error: "clientId and platform are required" });
    }

    const existing = await SocialAccount.findOne({ clientId, platform });
    const prevCreds = existing?.encryptedCredentials ? decryptJson(existing.encryptedCredentials) : {};
    const mergedCreds = { ...prevCreds };

    if (credentials && typeof credentials === "object") {
      for (const [k, v] of Object.entries(credentials)) {
        if (typeof v === "string" && !v.includes("••••") && v.trim() !== "") {
          mergedCreds[k] = v.trim();
        }
      }
    }

    const encrypted = encryptJson(mergedCreds);

    let saved;
    if (existing) {
      existing.accountName = accountName ?? existing.accountName;
      existing.accountId = accountId ?? existing.accountId;
      existing.mode = mode;
      existing.encryptedCredentials = encrypted;
      existing.status = "connected";
      saved = await existing.save();
    } else {
      saved = await SocialAccount.create({
        clientId,
        platform,
        accountName: accountName || `${clientId} ${platform}`,
        accountId: accountId || "",
        mode,
        encryptedCredentials: encrypted,
        status: "connected",
      });
    }

    res.json({
      ok: true,
      account: {
        id: String(saved._id),
        clientId: saved.clientId,
        platform: saved.platform,
        accountName: saved.accountName,
        accountId: saved.accountId,
        mode: saved.mode,
        status: saved.status,
        credentialsMasked: maskCredentialsObject(decryptJson(saved.encryptedCredentials)),
      },
    });
  } catch (err) {
    next(err);
  }
});

publishingRouter.delete("/accounts/:id", requireAdmin, async (req, res, next) => {
  try {
    const info = await SocialAccount.deleteOne({ _id: req.params.id });
    if (info.deletedCount === 0) return res.status(404).json({ error: "Social account not found" });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

publishingRouter.post("/tick", async (_req, res, next) => {
  try {
    const result = await runSchedulerTick();
    const scheduler = await getSchedulerStatus();
    res.json({ ok: true, ...result, scheduler });
  } catch (err) {
    next(err);
  }
});

publishingRouter.post("/publish-all-scheduled", requireAdmin, async (_req, res, next) => {
  try {
    const scheduled = await Post.find({ status: "scheduled" }).sort({ scheduledAt: 1 }).select("id").lean();
    const outcomes = [];
    for (const row of scheduled) {
      try {
        const r = await dispatchPostPublish(row.id);
        outcomes.push({ id: row.id, ok: true, mode: r.mode, postUrl: r.post?.postUrl });
      } catch (err) {
        outcomes.push({ id: row.id, ok: false, error: err.message });
      }
    }
    res.json({ ok: true, count: outcomes.length, outcomes });
  } catch (err) {
    next(err);
  }
});
