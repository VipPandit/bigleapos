import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import sharp from "sharp";
import { ChatMessage, Client, ClientFile, ContentVersion, Post, Setting } from "../models/index.js";
import { decryptJson } from "../utils/crypto.js";
import { deleteGridFsFiles, getGridFsBucket } from "./gridfsBackup.js";

let lastUploadError = "";
let lastMigrationStatus = null;

export function getLastMigrationStatus() {
  return {
    inProgress: Boolean(activeMigrationPromise),
    lastUploadError,
    lastRun: lastMigrationStatus,
  };
}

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

  let resourceType = detectCloudinaryResourceType(mimeType, originalName);
  let effectiveMime = mimeType || "application/octet-stream";
  let effectiveName = originalName || "upload";

  // Cloudinary Free plan rejects single images > 10 MB; optimize oversized raster images cleanly via sharp
  if (
    resourceType === "image" &&
    dataBuf.length > 9.5 * 1024 * 1024 &&
    !/\.(svg|gif)$/i.test(effectiveName) &&
    effectiveMime !== "image/svg+xml" &&
    effectiveMime !== "image/gif"
  ) {
    try {
      const optimized = await sharp(dataBuf)
        .rotate()
        .resize(3200, 3200, { fit: "inside", withoutEnlargement: true })
        .webp({ quality: 86 })
        .toBuffer();
      if (optimized && optimized.length > 0 && optimized.length < dataBuf.length) {
        dataBuf = optimized;
        effectiveMime = "image/webp";
        effectiveName = `${effectiveName.replace(/\.[^.]+$/, "")}.webp`;
      }
    } catch {
      // keep original buffer if sharp cannot decode
    }
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const resolvedPublicId =
    sanitizePublicId(publicId || effectiveName) +
    (resourceType === "raw" ? path.extname(String(effectiveName || "")) : "");

  const signPayload = {
    folder,
    public_id: resolvedPublicId,
    timestamp,
  };
  const signature = signCloudinaryParams(signPayload, cfg.apiSecret);

  const fd = new FormData();
  const blob = new Blob([dataBuf], { type: effectiveMime });
  fd.append("file", blob, effectiveName);
  fd.append("api_key", cfg.apiKey);
  fd.append("timestamp", String(timestamp));
  fd.append("folder", folder);
  fd.append("public_id", resolvedPublicId);
  fd.append("signature", signature);

  let res;
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`, {
      method: "POST",
      body: fd,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.secure_url) {
      const errMsg = json?.error?.message || `Cloudinary HTTP ${res.status}`;
      lastUploadError = `${new Date().toISOString()} (${resourceType}): ${errMsg}`;
      return {
        ok: false,
        error: errMsg,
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
    const errMsg = err?.message || "Cloudinary network error";
    lastUploadError = `${new Date().toISOString()} (${resourceType}): ${errMsg}`;
    return { ok: false, error: errMsg };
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

export async function getMongoStorageBreakdown() {
  const limitBytes = 512 * 1024 * 1024;
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return {
      ok: false,
      limitBytes,
      dataSizeBytes: 0,
      storageSizeBytes: 0,
      indexSizeBytes: 0,
      totalUsedBytes: 0,
      usedPct: 0,
      mediaGridFsBytes: 0,
      textAndAppBytes: 0,
      topCollections: [],
    };
  }

  const db = mongoose.connection.db;
  let dbStats = {};
  try {
    dbStats = await db.stats({ scale: 1 });
  } catch {
    dbStats = {};
  }

  const colInfos = await db.listCollections().toArray().catch(() => []);
  const gridFsCollectionSet = new Set([
    "chat_files.files",
    "chat_files.chunks",
    "media_files.files",
    "media_files.chunks",
    "client_files.files",
    "client_files.chunks",
  ]);

  const collections = [];
  let mediaGridFsBytes = 0;

  for (const info of colInfos) {
    const name = info?.name;
    if (!name || name.startsWith("system.")) continue;
    let count = 0;
    let dataBytes = 0;
    let storageBytes = 0;
    try {
      const aggStats = await db
        .collection(name)
        .aggregate([{ $collStats: { storageStats: { scale: 1 } } }])
        .toArray();
      const st = aggStats?.[0]?.storageStats;
      if (st) {
        count = Number(st.count || 0);
        dataBytes = Number(st.size || 0);
        storageBytes = Number(st.storageSize || 0);
      }
    } catch {
      try {
        const cs = await db.command({ collStats: name, scale: 1 });
        count = Number(cs.count || 0);
        dataBytes = Number(cs.size || 0);
        storageBytes = Number(cs.storageSize || 0);
      } catch {
        try {
          count = await db.collection(name).estimatedDocumentCount();
          if (count > 0 && count <= 5000) {
            const sumAgg = await db
              .collection(name)
              .aggregate([{ $group: { _id: null, bytes: { $sum: { $bsonSize: "$$ROOT" } } } }])
              .toArray();
            dataBytes = Number(sumAgg?.[0]?.bytes || 0);
          }
        } catch {
          count = 0;
        }
      }
    }
    const isGridFsMedia = gridFsCollectionSet.has(name);
    if (isGridFsMedia) {
      mediaGridFsBytes += dataBytes;
    }
    collections.push({
      name,
      count,
      dataBytes,
      storageBytes,
      isGridFsMedia,
    });
  }

  collections.sort((a, b) => b.dataBytes - a.dataBytes);

  const dataSizeBytes = Number(dbStats.dataSize || collections.reduce((s, c) => s + c.dataBytes, 0));
  const storageSizeBytes = Number(dbStats.storageSize || collections.reduce((s, c) => s + c.storageBytes, 0));
  const indexSizeBytes = Number(dbStats.indexSize || 0);
  const totalUsedBytes = dataSizeBytes + indexSizeBytes;
  const textAndAppBytes = Math.max(0, totalUsedBytes - mediaGridFsBytes);
  const usedPct = Number(((totalUsedBytes / limitBytes) * 100).toFixed(1));

  return {
    ok: true,
    limitBytes,
    dataSizeBytes,
    storageSizeBytes,
    indexSizeBytes,
    totalUsedBytes,
    usedPct,
    mediaGridFsBytes,
    textAndAppBytes,
    topCollections: collections.slice(0, 12),
  };
}

async function readBufferFromGridFs(bucketName, filename) {
  const bucket = getGridFsBucket(bucketName);
  if (!bucket || !filename) return null;
  let resolvedName = filename;
  let found = await bucket.find({ filename: resolvedName }).limit(1).toArray();
  if ((!found || found.length === 0) && filename !== decodeURIComponent(filename)) {
    resolvedName = decodeURIComponent(filename);
    found = await bucket.find({ filename: resolvedName }).limit(1).toArray();
  }
  if (!found || found.length === 0) return null;
  return new Promise((resolve) => {
    const chunks = [];
    const ds = bucket.openDownloadStreamByName(resolvedName);
    ds.on("data", (c) => chunks.push(c));
    ds.on("error", () => resolve(null));
    ds.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

let activeMigrationPromise = null;

export async function migrateGridFsToCloudinary({ cleanGridFsAfter = false } = {}) {
  const cfg = await getCloudinaryConfig();
  if (!cfg.configured) {
    throw new Error("Cloudinary credentials are not configured yet.");
  }

  const summary = {
    migratedChatFiles: 0,
    migratedPostMedia: 0,
    migratedContentVersions: 0,
    migratedClientFiles: 0,
    freedGridFsEntries: 0,
    failed: 0,
    errors: [],
  };

  // Cache uploads by source key within this run so shared URLs (Post + ContentVersion + Client)
  // upload once and update all documents before any GridFS cleanup occurs.
  const chatUploadCache = new Map();
  const mediaUploadCache = new Map();

  try {
    // 1. Migrate ChatMessage attachments backed by GridFS (handles both relative and absolute URLs)
    const chatMsgs = await ChatMessage.find({ "attachments.url": { $regex: "/api/chat/files/" } });
    for (const msg of chatMsgs) {
      let dirty = false;
      for (const att of msg.attachments || []) {
        const m = String(att?.url || "").match(/\/api\/chat\/files\/([^/?#]+)/);
        if (!m) continue;
        const rawTail = m[1];
        const storedName = att.storedName || decodeURIComponent(rawTail);
        let up = chatUploadCache.get(storedName);
        if (!up) {
          const buf =
            (await readBufferFromGridFs("chat_files", storedName)) ||
            (await readBufferFromGridFs("chat_files", rawTail));
          if (!buf) continue;
          up = await uploadToCloudinary({
            buffer: buf,
            folder: "big-leap-os/chat",
            publicId: `chat_${storedName}`,
            mimeType: att.mimeType || "application/octet-stream",
            originalName: att.originalName || storedName,
          });
          if (up.ok) chatUploadCache.set(storedName, up);
        }
        if (up.ok) {
          att.url = up.secureUrl;
          att.cloudinaryPublicId = up.publicId;
          att.cloudinaryResourceType = up.resourceType;
          dirty = true;
          summary.migratedChatFiles += 1;
        } else {
          summary.failed += 1;
          summary.errors.push(`Chat ${storedName}: ${up.error}`);
        }
      }
      if (dirty) await msg.save();
    }

    const migrateGeneratedMediaUrl = async (urlStr, labelPrefix = "Media") => {
      const m = String(urlStr || "").match(/\/api\/media\/generated\/([^/?#]+)/);
      if (!m) return null;
      const rawName = m[1];
      const fname = decodeURIComponent(rawName);
      if (mediaUploadCache.has(fname)) return mediaUploadCache.get(fname);

      const buf = (await readBufferFromGridFs("media_files", fname)) || (await readBufferFromGridFs("media_files", rawName));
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
        summary.errors.push(`${labelPrefix} ${fname}: ${up.error}`);
        return null;
      }
      mediaUploadCache.set(fname, up);
      return up;
    };

    // 2. Migrate Post media, carousel slides & reel scenes referencing /api/media/generated/
    const posts = await Post.find({
      $or: [
        { mediaUrl: { $regex: "/api/media/generated/" } },
        { "carouselSlideItems.mediaUrl": { $regex: "/api/media/generated/" } },
        { "reelScenes.mediaUrl": { $regex: "/api/media/generated/" } },
      ],
    });
    for (const post of posts) {
      let dirty = false;
      if (post.mediaUrl && /\/api\/media\/generated\//.test(post.mediaUrl)) {
        const up = await migrateGeneratedMediaUrl(post.mediaUrl, "Post media");
        if (up) {
          post.mediaUrl = up.secureUrl;
          post.cloudinaryPublicId = up.publicId;
          post.cloudinaryResourceType = up.resourceType;
          summary.migratedPostMedia += 1;
          dirty = true;
        }
      }
      if (Array.isArray(post.carouselSlideItems)) {
        for (const slide of post.carouselSlideItems) {
          if (slide?.mediaUrl && /\/api\/media\/generated\//.test(slide.mediaUrl)) {
            const up = await migrateGeneratedMediaUrl(slide.mediaUrl, "Carousel slide");
            if (up) {
              slide.mediaUrl = up.secureUrl;
              summary.migratedPostMedia += 1;
              dirty = true;
            }
          }
        }
      }
      if (Array.isArray(post.reelScenes)) {
        for (const scene of post.reelScenes) {
          if (scene?.mediaUrl && /\/api\/media\/generated\//.test(scene.mediaUrl)) {
            const up = await migrateGeneratedMediaUrl(scene.mediaUrl, "Reel scene");
            if (up) {
              scene.mediaUrl = up.secureUrl;
              summary.migratedPostMedia += 1;
              dirty = true;
            }
          }
        }
      }
      if (dirty) await post.save();
    }

    // 2b. Migrate ContentVersion media history referencing /api/media/generated/
    const versions = await ContentVersion.find({ mediaUrl: { $regex: "/api/media/generated/" } });
    for (const cv of versions) {
      const up = await migrateGeneratedMediaUrl(cv.mediaUrl, "Version media");
      if (up) {
        cv.mediaUrl = up.secureUrl;
        await cv.save();
        summary.migratedContentVersions += 1;
      }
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
      } else {
        summary.failed += 1;
        summary.errors.push(`ClientFile ${cf.originalName}: ${up.error}`);
      }
    }

    // Update Client logos referencing /files/<id> OR /api/media/generated/
    const clients = await Client.find({
      $or: [
        { "logos.url": { $regex: "/files/|/api/media/generated/" } },
        { logoUrl: { $regex: "/files/|/api/media/generated/" } },
      ],
    });
    for (const c of clients) {
      let dirty = false;
      for (const logo of c.logos || []) {
        const urlStr = String(logo?.url || "");
        const match = urlStr.match(/\/files\/([a-f0-9]{24})/i);
        if (match && migratedByFileId.has(match[1])) {
          logo.url = migratedByFileId.get(match[1]);
          dirty = true;
        } else if (/\/api\/media\/generated\//.test(urlStr)) {
          const up = await migrateGeneratedMediaUrl(urlStr, "Client logo");
          if (up) {
            logo.url = up.secureUrl;
            dirty = true;
          }
        }
      }
      if (c.logoUrl) {
        const urlStr = String(c.logoUrl);
        const m = urlStr.match(/\/files\/([a-f0-9]{24})/i);
        if (m && migratedByFileId.has(m[1])) {
          c.logoUrl = migratedByFileId.get(m[1]);
          dirty = true;
        } else if (/\/api\/media\/generated\//.test(urlStr)) {
          const up = await migrateGeneratedMediaUrl(urlStr, "Client primary logo");
          if (up) {
            c.logoUrl = up.secureUrl;
            dirty = true;
          }
        }
      }
      if (dirty) await c.save();
    }
  } finally {
    // 4. Zero-Loss GridFS Cleanup + WiredTiger Disk Reclaim:
    // ALWAYS runs even if an individual item threw mid-migration, ONLY deleting GridFS entries
    // whose DB records are already safely moved to Cloudinary (or unreferenced/orphan chunks).
    if (cleanGridFsAfter && mongoose.connection.readyState === 1 && mongoose.connection.db) {
      const db = mongoose.connection.db;

      const reclaimBucketSpace = async (bucketName, stillNeededNamesSet) => {
        const entries = await db
          .collection(`${bucketName}.files`)
          .find({}, { projection: { _id: 1, filename: 1 } })
          .toArray()
          .catch(() => []);

        const keepIds = [];
        for (const f of entries) {
          if (f?.filename && stillNeededNamesSet.has(f.filename)) {
            keepIds.push(f._id);
          } else if (f?.filename) {
            await deleteGridFsFiles(bucketName, { _id: f._id });
            summary.freedGridFsEntries += 1;
          }
        }

        // Delete any orphaned chunks whose files_id no longer exists in *.files
        try {
          await db
            .collection(`${bucketName}.chunks`)
            .deleteMany(keepIds.length > 0 ? { files_id: { $nin: keepIds } } : {});
        } catch {}

        // If 0 files remain in this bucket, drop empty *.chunks & *.files collections so
        // MongoDB Atlas M0 immediately reclaims 100% of allocated WiredTiger storageSize!
        if (keepIds.length === 0) {
          await db.collection(`${bucketName}.chunks`).drop().catch(() => {});
          await db.collection(`${bucketName}.files`).drop().catch(() => {});
        } else {
          await db.command({ compact: `${bucketName}.chunks` }).catch(() => {});
        }
      };

      // 4a. chat_files still needed
      const stillChat = new Set();
      const remainingChatMsgs = await ChatMessage.find(
        { "attachments.url": { $regex: "/api/chat/files/" } },
        { attachments: 1 }
      ).lean();
      for (const m of remainingChatMsgs) {
        for (const att of m.attachments || []) {
          const match = String(att?.url || "").match(/\/api\/chat\/files\/([^/?#]+)/);
          if (!match) continue;
          const tail = match[1];
          if (att.storedName) stillChat.add(att.storedName);
          if (tail) {
            stillChat.add(tail);
            try {
              stillChat.add(decodeURIComponent(tail));
            } catch {}
          }
        }
      }
      await reclaimBucketSpace("chat_files", stillChat);

      // 4b. media_files still needed
      const stillMedia = new Set();
      const collectMediaUrls = (url) => {
        const m = String(url || "").match(/\/api\/media\/generated\/([^/?#]+)/);
        if (!m) return;
        stillMedia.add(m[1]);
        try {
          stillMedia.add(decodeURIComponent(m[1]));
        } catch {}
      };
      const remainingPosts = await Post.find(
        {
          $or: [
            { mediaUrl: { $regex: "/api/media/generated/" } },
            { "carouselSlideItems.mediaUrl": { $regex: "/api/media/generated/" } },
            { "reelScenes.mediaUrl": { $regex: "/api/media/generated/" } },
          ],
        },
        { mediaUrl: 1, "carouselSlideItems.mediaUrl": 1, "reelScenes.mediaUrl": 1 }
      ).lean();
      for (const p of remainingPosts) {
        collectMediaUrls(p.mediaUrl);
        for (const s of p.carouselSlideItems || []) collectMediaUrls(s?.mediaUrl);
        for (const r of p.reelScenes || []) collectMediaUrls(r?.mediaUrl);
      }
      const remainingVersions = await ContentVersion.find(
        { mediaUrl: { $regex: "/api/media/generated/" } },
        { mediaUrl: 1 }
      ).lean();
      for (const v of remainingVersions) collectMediaUrls(v.mediaUrl);
      const remainingClients = await Client.find(
        { $or: [{ logoUrl: { $regex: "/api/media/generated/" } }, { "logos.url": { $regex: "/api/media/generated/" } }] },
        { logoUrl: 1, "logos.url": 1 }
      ).lean();
      for (const c of remainingClients) {
        collectMediaUrls(c.logoUrl);
        for (const l of c.logos || []) collectMediaUrls(l?.url);
      }
      await reclaimBucketSpace("media_files", stillMedia);

      // 4c. client_files still needed
      const stillClient = new Set();
      const unmigratedClientFiles = await ClientFile.find(
        { $or: [{ cloudinaryUrl: "" }, { cloudinaryUrl: { $exists: false } }] },
        { clientId: 1, storedName: 1 }
      ).lean();
      for (const cf of unmigratedClientFiles) {
        if (cf.clientId && cf.storedName) {
          stillClient.add(`${cf.clientId}/${cf.storedName}`);
        }
      }
      await reclaimBucketSpace("client_files", stillClient);
    }
  }

  return summary;
}

export async function ensureCloudinaryMigratedInBackground({ reason = "auto" } = {}) {
  if (activeMigrationPromise) return activeMigrationPromise;
  activeMigrationPromise = (async () => {
    const startedAt = new Date().toISOString();
    try {
      const cfg = await getCloudinaryConfig();
      if (!cfg.configured) {
        lastMigrationStatus = { startedAt, finishedAt: new Date().toISOString(), reason, ok: false, skipped: true, reasonText: "Cloudinary not configured" };
        return { ok: false, skipped: true, reason: "Cloudinary not configured" };
      }

      const [gridfs, mongoStats] = await Promise.all([getGridFsStorageSummary(), getMongoStorageBreakdown()]);
      const hasMediaChunks = (gridfs?.totalFiles || 0) > 0 || (mongoStats?.mediaGridFsBytes || 0) >= 64 * 1024;
      if (!hasMediaChunks) {
        lastMigrationStatus = { startedAt, finishedAt: new Date().toISOString(), reason, ok: true, skipped: true, reasonText: "MongoDB GridFS already clean (text-only)" };
        return { ok: true, skipped: true, reason: "MongoDB GridFS already clean (text-only)" };
      }

      console.log(
        `[Cloudinary Auto-Migrate:${reason}] Moving ${gridfs.totalFiles} GridFS media files (${(
          Math.max(gridfs.totalBytes, mongoStats.mediaGridFsBytes) /
          (1024 * 1024)
        ).toFixed(2)} MB) to Cloudinary without data loss...`
      );
      const summary = await migrateGridFsToCloudinary({ cleanGridFsAfter: true });
      console.log("[Cloudinary Auto-Migrate] Done:", JSON.stringify(summary));
      lastMigrationStatus = {
        startedAt,
        finishedAt: new Date().toISOString(),
        reason,
        ok: true,
        skipped: false,
        counts: {
          migratedChatFiles: summary.migratedChatFiles,
          migratedPostMedia: summary.migratedPostMedia,
          migratedContentVersions: summary.migratedContentVersions,
          migratedClientFiles: summary.migratedClientFiles,
          freedGridFsEntries: summary.freedGridFsEntries,
          failed: summary.failed,
          firstError: Array.isArray(summary.errors) && summary.errors.length ? summary.errors[0] : "",
        },
      };
      return { ok: true, skipped: false, summary };
    } catch (err) {
      console.warn(`[Cloudinary Auto-Migrate:${reason}] Warning:`, err?.message || err);
      lastMigrationStatus = {
        startedAt,
        finishedAt: new Date().toISOString(),
        reason,
        ok: false,
        skipped: false,
        error: err?.message || "Auto-migration failed",
      };
      return { ok: false, error: err?.message || "Auto-migration failed" };
    } finally {
      activeMigrationPromise = null;
    }
  })();
  return activeMigrationPromise;
}
