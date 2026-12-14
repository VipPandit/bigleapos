import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { ChatMessage, Client, ClientFile, Post, Setting } from "../models/index.js";
import { decryptJson } from "../utils/crypto.js";
import { deleteGridFsFiles, getGridFsBucket } from "./gridfsBackup.js";

export async function getCloudinaryConfig() {
  let vault = {};
  try {
    const row = await Setting.findOne({ key: "api_keys" }).lean();
    vault = row ? decryptJson(row.valueEncrypted) : {};
  } catch {
    vault = {};
  }

  const envCloud = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const envKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
  const envSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();

  const vaultCloud = String(vault.cloudinaryCloudName || "").trim();
  const vaultKey = String(vault.cloudinaryApiKey || "").trim();
  const vaultSecret = String(vault.cloudinaryApiSecret || "").trim();

  const cloudName = vaultCloud || envCloud;
  const apiKey = vaultKey || envKey;
  const apiSecret = vaultSecret || envSecret;

  const source =
    vaultCloud && vaultKey && vaultSecret
      ? "vault"
      : envCloud && envKey && envSecret
      ? "env"
      : "none";

  return {
    configured: Boolean(cloudName && apiKey && apiSecret),
    cloudName,
    apiKey,
    apiSecret,
    source,
  };
}

export function detectCloudinaryResourceType(mimeType = "", filename = "") {
  const m = String(mimeType || "").toLowerCase();
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (m.startsWith("image/") || /\.(png|jpg|jpeg|webp|gif|svg|bmp|avif|ico)$/.test(ext)) {
    return "image";
  }
  if (
    m.startsWith("video/") ||
    m.startsWith("audio/") ||
    /\.(mp4|webm|mov|m4v|avi|mkv|mp3|wav|ogg|m4a|aac)$/.test(ext)
  ) {
    return "video";
  }
  return "raw";
}

function sanitizePublicId(rawName = "") {
  const clean = String(rawName || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 70);
  return clean || `file_${Date.now().toString(36)}`;
}

function signCloudinaryParams(params, apiSecret) {
  const pairs = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`);
  return crypto.createHash("sha1").update(`${pairs.join("&")}${apiSecret}`).digest("hex");
}

export async function uploadToCloudinary({
  localPath = "",
  buffer = null,
  folder = "big-leap-os/general",
  publicId = "",
  mimeType = "application/octet-stream",
  originalName = "file",
}) {
  const cfg = await getCloudinaryConfig();
  if (!cfg.configured) {
    return { ok: false, error: "Cloudinary credentials not configured" };
  }

  let dataBuf = buffer;
  if (!dataBuf && localPath && fs.existsSync(localPath)) {
    dataBuf = fs.readFileSync(localPath);
  }
  if (!dataBuf || !dataBuf.length) {
    return { ok: false, error: "File buffer missing for Cloudinary upload" };
  }

  const resourceType = detectCloudinaryResourceType(mimeType, originalName);
  const timestamp = Math.floor(Date.now() / 1000);
  const resolvedPublicId =
    sanitizePublicId(publicId || originalName) +
    (resourceType === "raw" ? path.extname(String(originalName || "")) : "");

  const signPayload = {
    folder,
    public_id: resolvedPublicId,
    timestamp,
  };
  const signature = signCloudinaryParams(signPayload, cfg.apiSecret);

  const fd = new FormData();
  const blob = new Blob([dataBuf], { type: mimeType || "application/octet-stream" });
  fd.append("file", blob, originalName || "upload");
  fd.append("api_key", cfg.apiKey);
  fd.append("timestamp", String(timestamp));
  fd.append("folder", folder);
  fd.append("public_id", resolvedPublicId);
  fd.append("signature", signature);

  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`, {
      method: "POST",
      body: fd,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.secure_url) {
      return {
        ok: false,
        error: json?.error?.message || `Cloudinary HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      secureUrl: json.secure_url,
      publicId: json.public_id,
      resourceType: json.resource_type || resourceType,
      bytes: Number(json.bytes) || dataBuf.length,
      format: json.format || "",
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Cloudinary network error" };
  }
}

export async function deleteFromCloudinary(publicId, resourceType = "image") {
  if (!publicId) return false;
  const cfg = await getCloudinaryConfig();
  if (!cfg.configured) return false;
  const rType = resourceType || "image";
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ public_id: publicId, timestamp }, cfg.apiSecret);
  const fd = new FormData();
  fd.append("public_id", publicId);
  fd.append("api_key", cfg.apiKey);
  fd.append("timestamp", String(timestamp));
  fd.append("signature", signature);

  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/${rType}/destroy`, {
      method: "POST",
      body: fd,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getCloudinaryUsage() {
  const cfg = await getCloudinaryConfig();
  if (!cfg.configured) {
    return { ok: false, configured: false, error: "Cloudinary not configured" };
  }
  try {
    const auth = Buffer.from(`${cfg.apiKey}:${cfg.apiSecret}`).toString("base64");
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/usage`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        cloudName: cfg.cloudName,
        error: data?.error?.message || `Cloudinary usage HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      configured: true,
      cloudName: cfg.cloudName,
      plan: data.plan || "Free",
      creditsUsed: Number(data.credits?.usage || 0),
      creditsLimit: Number(data.credits?.limit || 25),
      creditsUsedPct: Number(data.credits?.used_percent || 0),
      storageBytes: Number(data.storage?.usage || 0),
      bandwidthBytes: Number(data.bandwidth?.usage || 0),
      objectsCount: Number(data.objects?.usage || 0),
      resourcesCount: Number(data.resources || 0),
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      cloudName: cfg.cloudName,
      error: err?.message || "Could not fetch Cloudinary usage",
    };
  }
}

export async function getGridFsStorageSummary() {
  const buckets = ["chat_files", "media_files", "client_files"];
  const stats = {};
  let totalFiles = 0;
  let totalBytes = 0;

  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return { buckets: {}, totalFiles: 0, totalBytes: 0 };
  }

  for (const name of buckets) {
    try {
      const agg = await mongoose.connection.db
        .collection(`${name}.files`)
        .aggregate([{ $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: "$length" } } }])
        .toArray();
      const count = Number(agg[0]?.count || 0);
      const bytes = Number(agg[0]?.bytes || 0);
      stats[name] = { count, bytes };
      totalFiles += count;
      totalBytes += bytes;
    } catch {
      stats[name] = { count: 0, bytes: 0 };
    }
  }
  return { buckets: stats, totalFiles, totalBytes };
}

async function readBufferFromGridFs(bucketName, filename) {
  const bucket = getGridFsBucket(bucketName);
  if (!bucket || !filename) return null;
  const found = await bucket.find({ filename }).limit(1).toArray();
  if (!found || found.length === 0) return null;
  return new Promise((resolve) => {
    const chunks = [];
    const ds = bucket.openDownloadStreamByName(filename);
    ds.on("data", (c) => chunks.push(c));
    ds.on("error", () => resolve(null));
    ds.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

export async function migrateGridFsToCloudinary({ cleanGridFsAfter = false } = {}) {
  const cfg = await getCloudinaryConfig();
  if (!cfg.configured) {
    throw new Error("Cloudinary credentials are not configured yet.");
  }

  const summary = {
    migratedChatFiles: 0,
    migratedPostMedia: 0,
    migratedClientFiles: 0,
    freedGridFsEntries: 0,
    failed: 0,
    errors: [],
  };

  // 1. Migrate ChatMessage attachments backed by GridFS
  const chatMsgs = await ChatMessage.find({ "attachments.url": { $regex: "^/api/chat/files/" } });
  for (const msg of chatMsgs) {
    let dirty = false;
    for (const att of msg.attachments || []) {
      if (!att?.url || !att.url.startsWith("/api/chat/files/")) continue;
      const storedName = att.storedName || decodeURIComponent(att.url.split("/api/chat/files/")[1] || "");
      const buf = await readBufferFromGridFs("chat_files", storedName);
      if (!buf) continue;
      const up = await uploadToCloudinary({
        buffer: buf,
        folder: "big-leap-os/chat",
        publicId: `chat_${storedName}`,
        mimeType: att.mimeType || "application/octet-stream",
        originalName: att.originalName || storedName,
      });
      if (up.ok) {
        att.url = up.secureUrl;
        att.cloudinaryPublicId = up.publicId;
        att.cloudinaryResourceType = up.resourceType;
        dirty = true;
        summary.migratedChatFiles += 1;
        if (cleanGridFsAfter) {
          await deleteGridFsFiles("chat_files", { filename: storedName });
          summary.freedGridFsEntries += 1;
        }
      } else {
        summary.failed += 1;
        summary.errors.push(`Chat ${storedName}: ${up.error}`);
      }
    }
    if (dirty) await msg.save();
  }

  // 2. Migrate Post media & carousel slides referencing /api/media/generated/
  const posts = await Post.find({
    $or: [
      { mediaUrl: { $regex: "/api/media/generated/" } },
      { "carouselSlideItems.mediaUrl": { $regex: "/api/media/generated/" } },
    ],
  });
  for (const post of posts) {
    let dirty = false;
    const migrateMediaUrl = async (urlStr) => {
      const m = String(urlStr || "").match(/\/api\/media\/generated\/([^/?#]+)/);
      if (!m) return null;
      const fname = decodeURIComponent(m[1]);
      const buf = await readBufferFromGridFs("media_files", fname);
      if (!buf) return null;
      const isVid = /\.(mp4|webm|mov|m4v)$/i.test(fname);
      const up = await uploadToCloudinary({
        buffer: buf,
        folder: "big-leap-os/media",
        publicId: `media_${fname}`,
        mimeType: isVid ? "video/mp4" : "image/png",
        originalName: fname,
      });
      if (!up.ok) {
        summary.failed += 1;
        summary.errors.push(`Post media ${fname}: ${up.error}`);
        return null;
      }
      if (cleanGridFsAfter) {
        await deleteGridFsFiles("media_files", { filename: fname });
        summary.freedGridFsEntries += 1;
      }
      summary.migratedPostMedia += 1;
      return up;
    };

    if (post.mediaUrl && /\/api\/media\/generated\//.test(post.mediaUrl)) {
      const up = await migrateMediaUrl(post.mediaUrl);
      if (up) {
        post.mediaUrl = up.secureUrl;
        post.cloudinaryPublicId = up.publicId;
        post.cloudinaryResourceType = up.resourceType;
        dirty = true;
      }
    }
    if (Array.isArray(post.carouselSlideItems)) {
      for (const slide of post.carouselSlideItems) {
        if (slide?.mediaUrl && /\/api\/media\/generated\//.test(slide.mediaUrl)) {
          const up = await migrateMediaUrl(slide.mediaUrl);
          if (up) {
            slide.mediaUrl = up.secureUrl;
            dirty = true;
          }
        }
      }
    }
    if (dirty) await post.save();
  }

  // 3. Migrate ClientFiles & Brand Logos
  const clientFiles = await ClientFile.find({
    $or: [{ cloudinaryUrl: "" }, { cloudinaryUrl: { $exists: false } }],
  });
  const migratedByFileId = new Map();
  for (const cf of clientFiles) {
    const gridKey = `${cf.clientId}/${cf.storedName}`;
    let buf = await readBufferFromGridFs("client_files", gridKey);
    if (!buf && cf.filePath && fs.existsSync(cf.filePath)) {
      buf = fs.readFileSync(cf.filePath);
    }
    if (!buf) continue;
    const up = await uploadToCloudinary({
      buffer: buf,
      folder: `big-leap-os/clients/${cf.clientId}`,
      publicId: `client_${cf.storedName}`,
      mimeType: cf.mimeType || "application/octet-stream",
      originalName: cf.originalName || cf.storedName,
    });
    if (up.ok) {
      cf.cloudinaryUrl = up.secureUrl;
      cf.cloudinaryPublicId = up.publicId;
      cf.cloudinaryResourceType = up.resourceType;
      await cf.save();
      migratedByFileId.set(String(cf._id), up.secureUrl);
      summary.migratedClientFiles += 1;
      if (cleanGridFsAfter) {
        await deleteGridFsFiles("client_files", { filename: gridKey });
        summary.freedGridFsEntries += 1;
      }
    } else {
      summary.failed += 1;
      summary.errors.push(`ClientFile ${cf.originalName}: ${up.error}`);
    }
  }

  if (migratedByFileId.size > 0) {
    const clients = await Client.find({ "logos.url": { $regex: "/files/" } });
    for (const c of clients) {
      let dirty = false;
      for (const logo of c.logos || []) {
        const match = String(logo?.url || "").match(/\/files\/([a-f0-9]{24})/i);
        if (match && migratedByFileId.has(match[1])) {
          logo.url = migratedByFileId.get(match[1]);
          dirty = true;
        }
      }
      if (c.logoUrl) {
        const m = String(c.logoUrl).match(/\/files\/([a-f0-9]{24})/i);
        if (m && migratedByFileId.has(m[1])) {
          c.logoUrl = migratedByFileId.get(m[1]);
          dirty = true;
        }
      }
      if (dirty) await c.save();
    }
  }

  return summary;
}
