import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import sharp from "sharp";
import {
  AiRun,
  AuditLog,
  AutomationLog,
  ChatMessage,
  Client,
  ClientFile,
  ContentVersion,
  Post,
  Session,
  Setting,
  UserNotification,
} from "../models/index.js";
import { decryptJson } from "../utils/crypto.js";
import { deleteGridFsFiles, getGridFsBucket } from "./gridfsBackup.js";

let lastUploadError = "";
let lastMigrationStatus = null;
let activeMigrationSummary = null;
let lastAutoThresholdStatus = null;

export function getLastMigrationStatus() {
  return {
    inProgress: Boolean(activeMigrationPromise),
    lastUploadError,
    autoThresholdPct: 80,
    lastAutoThresholdStatus,
    liveProgress: activeMigrationSummary
      ? {
          migratedChatFiles: activeMigrationSummary.migratedChatFiles,
          migratedPostMedia: activeMigrationSummary.migratedPostMedia,
          migratedContentVersions: activeMigrationSummary.migratedContentVersions,
          migratedClientFiles: activeMigrationSummary.migratedClientFiles,
          freedGridFsEntries: activeMigrationSummary.freedGridFsEntries,
          failed: activeMigrationSummary.failed,
        }
      : null,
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

  // Cloudinary Free plan rejects single images > 10 MB; progressively optimize oversized raster images cleanly via sharp
  if (
    resourceType === "image" &&
    dataBuf.length > 9.2 * 1024 * 1024 &&
    !/\.(svg|gif)$/i.test(effectiveName) &&
    effectiveMime !== "image/svg+xml" &&
    effectiveMime !== "image/gif"
  ) {
    const steps = [
      { maxDim: 3200, quality: 86 },
      { maxDim: 2200, quality: 78 },
      { maxDim: 1600, quality: 68 },
    ];
    for (const step of steps) {
      try {
        const optimized = await sharp(dataBuf)
          .rotate()
          .resize(step.maxDim, step.maxDim, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: step.quality })
          .toBuffer();
        if (optimized && optimized.length > 0 && optimized.length < dataBuf.length) {
          dataBuf = optimized;
          effectiveMime = "image/webp";
          effectiveName = `${effectiveName.replace(/\.[^.]+$/, "")}.webp`;
          if (dataBuf.length <= 9.2 * 1024 * 1024) break;
        }
      } catch {
        break;
      }
    }
  }

  // Videos > 9 MB (up to 100 MB on Cloudinary Free) use chunked upload
  if (resourceType === "video" && dataBuf.length > 9 * 1024 * 1024) {
    return uploadBufferChunkedToCloudinary({
      buffer: dataBuf,
      folder,
      publicId,
      mimeType: effectiveMime,
      originalName: effectiveName,
      resourceType: "video",
      cfg,
    });
  }

  // Raw files > 9.2 MB (e.g. large PDFs / ZIPs blocked by Cloudinary Free 10 MB raw cap)
  // are split into clean <= 7 MB Cloudinary parts so 0 bytes stay in MongoDB Atlas.
  if (resourceType === "raw" && dataBuf.length > 9.2 * 1024 * 1024) {
    return uploadBufferPartsToCloudinary({
      buffer: dataBuf,
      folder,
      publicId,
      mimeType: effectiveMime,
      originalName: effectiveName,
      cfg,
    });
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
      signal: AbortSignal.timeout(90000),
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

export async function fetchCloudinaryResponse({ url = "", publicId = "", resourceType = "" } = {}) {
  const cleanUrl = String(url || "").trim();
  if (cleanUrl) {
    try {
      const directRes = await fetch(cleanUrl, { signal: AbortSignal.timeout(90000) });
      if (directRes.ok) return directRes;
    } catch {
      // fall through to signed Cloudinary download URL
    }
  }

  const cfg = await getCloudinaryConfig();
  if (!cfg.configured) return null;

  const urlMatch = cleanUrl.match(
    /res\.cloudinary\.com\/[^/]+\/(image|video|raw)\/(?:upload|private|authenticated)\/(?:v\d+\/)?([^?#]+)/i
  );
  const resolvedType = resourceType || urlMatch?.[1] || "raw";
  let resolvedPublicId = String(publicId || "").trim();
  let resolvedFormat = "";

  if (!resolvedPublicId && urlMatch?.[2]) {
    resolvedPublicId = decodeURIComponent(urlMatch[2]);
  }
  if (!resolvedPublicId) return null;

  if (resolvedType !== "raw") {
    const ext = path.extname(resolvedPublicId);
    if (ext) {
      resolvedFormat = ext.slice(1).toLowerCase();
      resolvedPublicId = resolvedPublicId.slice(0, -ext.length);
    } else if (urlMatch?.[2]) {
      const urlExt = path.extname(decodeURIComponent(urlMatch[2]));
      if (urlExt) resolvedFormat = urlExt.slice(1).toLowerCase();
    }
  }

  for (const deliveryType of ["upload", "authenticated", "private"]) {
    const timestamp = Math.floor(Date.now() / 1000);
    const params = {
      public_id: resolvedPublicId,
      timestamp,
      type: deliveryType,
    };
    if (resolvedFormat) params.format = resolvedFormat;
    const signature = signCloudinaryParams(params, cfg.apiSecret);

    const qs = new URLSearchParams({
      api_key: cfg.apiKey,
      public_id: resolvedPublicId,
      timestamp: String(timestamp),
      type: deliveryType,
      signature,
    });
    if (resolvedFormat) qs.set("format", resolvedFormat);

    try {
      const signedRes = await fetch(
        `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resolvedType}/download?${qs.toString()}`,
        { signal: AbortSignal.timeout(90000) }
      );
      if (signedRes.ok) return signedRes;
    } catch {}
  }

  return null;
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
  const effectiveUsedBytes = Math.max(totalUsedBytes, storageSizeBytes);
  const textAndAppBytes = Math.max(0, totalUsedBytes - mediaGridFsBytes);
  const dataUsedPct = Number(((totalUsedBytes / limitBytes) * 100).toFixed(1));
  const allocatedPct = Number(((storageSizeBytes / limitBytes) * 100).toFixed(1));
  const usedPct = Number(((effectiveUsedBytes / limitBytes) * 100).toFixed(1));

  return {
    ok: true,
    limitBytes,
    dataSizeBytes,
    storageSizeBytes,
    indexSizeBytes,
    totalUsedBytes,
    effectiveUsedBytes,
    dataUsedPct,
    allocatedPct,
    usedPct,
    mediaGridFsBytes,
    textAndAppBytes,
    topCollections: collections.slice(0, 12),
  };
}

async function findGridFsFileMeta(bucketName, filename) {
  const bucket = getGridFsBucket(bucketName);
  if (!bucket || !filename) return null;
  let resolvedName = filename;
  let found = await bucket.find({ filename: resolvedName }).limit(1).toArray();
  if ((!found || found.length === 0) && filename !== decodeURIComponent(filename)) {
    resolvedName = decodeURIComponent(filename);
    found = await bucket.find({ filename: resolvedName }).limit(1).toArray();
  }
  if (!found || found.length === 0) return null;
  return { bucket, fileDoc: found[0], resolvedName };
}

async function readBufferFromGridFsById(bucket, fileId) {
  return new Promise((resolve) => {
    const chunks = [];
    const ds = bucket.openDownloadStream(fileId);
    ds.on("data", (c) => chunks.push(c));
    ds.on("error", () => resolve(null));
    ds.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

async function uploadBufferChunkedToCloudinary({
  buffer,
  folder,
  publicId,
  mimeType,
  originalName,
  resourceType = "video",
  cfg,
}) {
  const totalBytes = Number(buffer?.length || 0);
  if (!totalBytes) return { ok: false, error: "Empty buffer" };
  const resolvedPublicId =
    sanitizePublicId(publicId || originalName) +
    (resourceType === "raw" ? path.extname(String(originalName || "")) : "");
  const uploadId = `bl_${Date.now().toString(36)}_${crypto.randomBytes(6).toString("hex")}`;
  const chunkTargetSize = 6 * 1024 * 1024;
  let lastJson = {};

  try {
    for (let offset = 0; offset < totalBytes; offset += chunkTargetSize) {
      const slice = buffer.subarray(offset, Math.min(totalBytes, offset + chunkTargetSize));
      const endOffset = offset + slice.length - 1;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = signCloudinaryParams({ folder, public_id: resolvedPublicId, timestamp }, cfg.apiSecret);
      const fd = new FormData();
      const blob = new Blob([slice], { type: mimeType || "application/octet-stream" });
      fd.append("file", blob, originalName || "upload");
      fd.append("api_key", cfg.apiKey);
      fd.append("timestamp", String(timestamp));
      fd.append("folder", folder);
      fd.append("public_id", resolvedPublicId);
      fd.append("signature", signature);

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`, {
        method: "POST",
        headers: {
          "X-Unique-Upload-Id": uploadId,
          "Content-Range": `bytes ${offset}-${endOffset}/${totalBytes}`,
        },
        body: fd,
        signal: AbortSignal.timeout(90000),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = json?.error?.message || `Cloudinary chunk HTTP ${res.status}`;
        lastUploadError = `${new Date().toISOString()} (${resourceType} chunked): ${errMsg}`;
        return { ok: false, error: errMsg };
      }
      lastJson = json;
    }
    if (!lastJson?.secure_url) return { ok: false, error: "Cloudinary chunked upload finished without URL" };
    return {
      ok: true,
      secureUrl: lastJson.secure_url,
      publicId: lastJson.public_id,
      resourceType: lastJson.resource_type || resourceType,
      bytes: Number(lastJson.bytes) || totalBytes,
      format: lastJson.format || "",
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Cloudinary chunked upload failed" };
  }
}

async function uploadSingleRawPartToCloudinary({ partBuf, partIndex, folder, basePublicId, originalName, cfg }) {
  const partPublicId = `${basePublicId}_part${partIndex}${path.extname(String(originalName || "")) || ".bin"}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ folder, public_id: partPublicId, timestamp }, cfg.apiSecret);
  const fd = new FormData();
  const blob = new Blob([partBuf], { type: "application/octet-stream" });
  fd.append("file", blob, `${originalName || "file"}.part${partIndex}`);
  fd.append("api_key", cfg.apiKey);
  fd.append("timestamp", String(timestamp));
  fd.append("folder", folder);
  fd.append("public_id", partPublicId);
  fd.append("signature", signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/raw/upload`, {
    method: "POST",
    body: fd,
    signal: AbortSignal.timeout(90000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.secure_url) {
    const errMsg = json?.error?.message || `Cloudinary part HTTP ${res.status}`;
    lastUploadError = `${new Date().toISOString()} (raw part ${partIndex}): ${errMsg}`;
    throw new Error(errMsg);
  }
  return {
    url: json.secure_url,
    publicId: json.public_id,
    bytes: Number(json.bytes) || partBuf.length,
  };
}

async function uploadBufferPartsToCloudinary({ buffer, folder, publicId, originalName, cfg }) {
  const totalBytes = Number(buffer?.length || 0);
  if (!totalBytes) return { ok: false, error: "Empty buffer" };
  const partSize = 7 * 1024 * 1024; // 7 MB keeps every raw part safely below Cloudinary Free 10 MB limit
  const basePublicId = sanitizePublicId(publicId || originalName);
  const parts = [];
  try {
    let idx = 0;
    for (let offset = 0; offset < totalBytes; offset += partSize) {
      const slice = buffer.subarray(offset, Math.min(totalBytes, offset + partSize));
      const uploadedPart = await uploadSingleRawPartToCloudinary({
        partBuf: slice,
        partIndex: idx,
        folder,
        basePublicId,
        originalName,
        cfg,
      });
      parts.push(uploadedPart);
      idx += 1;
    }
    return {
      ok: true,
      isMultipart: true,
      secureUrl: "",
      parts,
      publicId: parts[0]?.publicId || "",
      resourceType: "raw",
      bytes: totalBytes,
    };
  } catch (err) {
    for (const p of parts) {
      if (p.publicId) void deleteFromCloudinary(p.publicId, "raw");
    }
    return { ok: false, error: err?.message || "Cloudinary multipart upload failed" };
  }
}

async function uploadGridFsPartsToCloudinary({ bucket, fileDoc, folder, publicId, originalName, cfg }) {
  const totalBytes = Number(fileDoc?.length || 0);
  if (!totalBytes) return { ok: false, error: "Empty GridFS file" };
  const partSize = 7 * 1024 * 1024;
  const basePublicId = sanitizePublicId(publicId || originalName);
  const parts = [];
  let pending = Buffer.alloc(0);
  let idx = 0;

  try {
    const ds = bucket.openDownloadStream(fileDoc._id);
    for await (const pieceRaw of ds) {
      const piece = Buffer.isBuffer(pieceRaw) ? pieceRaw : Buffer.from(pieceRaw);
      pending = pending.length ? Buffer.concat([pending, piece]) : piece;
      while (pending.length >= partSize) {
        const slice = pending.subarray(0, partSize);
        pending = pending.subarray(partSize);
        const uploadedPart = await uploadSingleRawPartToCloudinary({
          partBuf: slice,
          partIndex: idx,
          folder,
          basePublicId,
          originalName,
          cfg,
        });
        parts.push(uploadedPart);
        idx += 1;
      }
    }
    if (pending.length > 0) {
      const uploadedPart = await uploadSingleRawPartToCloudinary({
        partBuf: pending,
        partIndex: idx,
        folder,
        basePublicId,
        originalName,
        cfg,
      });
      parts.push(uploadedPart);
    }
    return {
      ok: true,
      isMultipart: true,
      secureUrl: "",
      parts,
      publicId: parts[0]?.publicId || "",
      resourceType: "raw",
      bytes: totalBytes,
    };
  } catch (err) {
    for (const p of parts) {
      if (p.publicId) void deleteFromCloudinary(p.publicId, "raw");
    }
    return { ok: false, error: err?.message || "Cloudinary GridFS multipart upload failed" };
  }
}

async function uploadGridFsChunkedToCloudinary({
  bucket,
  fileDoc,
  folder,
  publicId,
  mimeType,
  originalName,
  cfg,
}) {
  const totalBytes = Number(fileDoc?.length || 0);
  if (!totalBytes) return { ok: false, error: "Empty GridFS file" };

  const resourceType = detectCloudinaryResourceType(mimeType, originalName);
  const resolvedPublicId =
    sanitizePublicId(publicId || originalName) +
    (resourceType === "raw" ? path.extname(String(originalName || "")) : "");
  const uploadId = `bl_${Date.now().toString(36)}_${crypto.randomBytes(6).toString("hex")}`;
  const chunkTargetSize = 6 * 1024 * 1024; // 6 MB per chunk keeps Render RAM well below 512 MB

  const sendChunk = async (chunkBuf, startOffset) => {
    const endOffset = startOffset + chunkBuf.length - 1;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams({ folder, public_id: resolvedPublicId, timestamp }, cfg.apiSecret);
    const fd = new FormData();
    const blob = new Blob([chunkBuf], { type: mimeType || "application/octet-stream" });
    fd.append("file", blob, originalName || "upload");
    fd.append("api_key", cfg.apiKey);
    fd.append("timestamp", String(timestamp));
    fd.append("folder", folder);
    fd.append("public_id", resolvedPublicId);
    fd.append("signature", signature);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`, {
      method: "POST",
      headers: {
        "X-Unique-Upload-Id": uploadId,
        "Content-Range": `bytes ${startOffset}-${endOffset}/${totalBytes}`,
      },
      body: fd,
      signal: AbortSignal.timeout(90000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = json?.error?.message || `Cloudinary chunk HTTP ${res.status}`;
      lastUploadError = `${new Date().toISOString()} (${resourceType} chunked): ${errMsg}`;
      throw new Error(errMsg);
    }
    return json;
  };

  let offset = 0;
  let pending = Buffer.alloc(0);
  let lastJson = {};

  try {
    const ds = bucket.openDownloadStream(fileDoc._id);
    for await (const part of ds) {
      const piece = Buffer.isBuffer(part) ? part : Buffer.from(part);
      pending = pending.length ? Buffer.concat([pending, piece]) : piece;
      while (pending.length >= chunkTargetSize) {
        const slice = pending.subarray(0, chunkTargetSize);
        pending = pending.subarray(chunkTargetSize);
        lastJson = await sendChunk(slice, offset);
        offset += slice.length;
      }
    }
    if (pending.length > 0) {
      lastJson = await sendChunk(pending, offset);
      offset += pending.length;
    }
    if (!lastJson?.secure_url) {
      return { ok: false, error: "Cloudinary chunked upload finished without URL" };
    }
    return {
      ok: true,
      secureUrl: lastJson.secure_url,
      publicId: lastJson.public_id,
      resourceType: lastJson.resource_type || resourceType,
      bytes: Number(lastJson.bytes) || totalBytes,
      format: lastJson.format || "",
    };
  } catch (err) {
    return { ok: false, error: err?.message || "Cloudinary chunked upload failed" };
  }
}

async function uploadGridFsFileToCloudinary({
  bucketName,
  filename,
  altFilename = "",
  folder,
  publicId,
  mimeType,
  originalName,
  cfg,
}) {
  let meta = await findGridFsFileMeta(bucketName, filename);
  if (!meta && altFilename && altFilename !== filename) {
    meta = await findGridFsFileMeta(bucketName, altFilename);
  }
  if (!meta) return { missing: true, ok: false };

  const size = Number(meta.fileDoc?.length || 0);
  const resourceType = detectCloudinaryResourceType(mimeType, originalName);

  // Oversized raw documents (> 9.2 MB) exceed Cloudinary Free's 10 MB raw asset cap;
  // upload them seamlessly in <= 7 MB Cloudinary parts so MongoDB Atlas holds 0 binary chunks.
  if (resourceType === "raw" && size > 9.2 * 1024 * 1024) {
    return uploadGridFsPartsToCloudinary({
      bucket: meta.bucket,
      fileDoc: meta.fileDoc,
      folder,
      publicId,
      originalName,
      cfg,
    });
  }

  // Videos > 9 MB stream in 6 MB chunks (Cloudinary Free supports up to 100 MB video)
  if (resourceType === "video" && size > 9 * 1024 * 1024) {
    return uploadGridFsChunkedToCloudinary({
      bucket: meta.bucket,
      fileDoc: meta.fileDoc,
      folder,
      publicId,
      mimeType,
      originalName,
      cfg,
    });
  }

  const buf = await readBufferFromGridFsById(meta.bucket, meta.fileDoc._id);
  if (!buf) return { missing: true, ok: false };
  return uploadToCloudinary({
    buffer: buf,
    folder,
    publicId,
    mimeType,
    originalName,
  });
}

function escapeRegexLiteral(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
  activeMigrationSummary = summary;

  // Cache uploads by source key within this run so shared URLs (Post + ContentVersion + Client)
  // upload once and update all documents before any GridFS cleanup occurs.
  const chatUploadCache = new Map();
  const mediaUploadCache = new Map();

  try {
    // 1. Migrate ChatMessage attachments backed by GridFS (one doc at a time to keep Render RAM tiny)
    const chatIds = await ChatMessage.find({ "attachments.url": { $regex: "/api/chat/files/" } }, { _id: 1 }).lean();
    for (const row of chatIds) {
      const msg = await ChatMessage.findById(row._id);
      if (!msg) continue;
      let dirty = false;
      const migratedNamesInMsg = [];
      for (const att of msg.attachments || []) {
        if (Array.isArray(att?.cloudinaryParts) && att.cloudinaryParts.length > 0) continue;
        const m = String(att?.url || "").match(/\/api\/chat\/files\/([^/?#]+)/);
        if (!m) continue;
        const rawTail = m[1];
        const storedName = att.storedName || decodeURIComponent(rawTail);
        let up = chatUploadCache.get(storedName);
        if (!up) {
          up = await uploadGridFsFileToCloudinary({
            bucketName: "chat_files",
            filename: storedName,
            altFilename: rawTail,
            folder: "big-leap-os/chat",
            publicId: `chat_${storedName}`,
            mimeType: att.mimeType || "application/octet-stream",
            originalName: att.originalName || storedName,
            cfg,
          });
          if (up.missing) continue;
          if (up.ok) chatUploadCache.set(storedName, up);
        }
        if (up.ok && up.isMultipart && Array.isArray(up.parts) && up.parts.length > 0) {
          att.url = `/api/chat/files/${encodeURIComponent(storedName)}`;
          att.cloudinaryParts = up.parts;
          att.cloudinaryPublicId = up.parts[0]?.publicId || "";
          att.cloudinaryResourceType = "raw";
          dirty = true;
          summary.migratedChatFiles += 1;
          migratedNamesInMsg.push(storedName, rawTail);
        } else if (up.ok) {
          att.url = up.secureUrl;
          att.cloudinaryPublicId = up.publicId;
          att.cloudinaryResourceType = up.resourceType;
          dirty = true;
          summary.migratedChatFiles += 1;
          migratedNamesInMsg.push(storedName, rawTail);
        } else {
          summary.failed += 1;
          summary.errors.push(`Chat ${storedName}: ${up.error}`);
        }
      }
      if (dirty) {
        await msg.save();
        if (cleanGridFsAfter && migratedNamesInMsg.length > 0) {
          for (const candidate of new Set(migratedNamesInMsg)) {
            if (!candidate) continue;
            const stillReferenced = await ChatMessage.exists({
              attachments: {
                $elemMatch: {
                  url: { $regex: escapeRegexLiteral(candidate) },
                  $or: [
                    { cloudinaryParts: { $exists: false } },
                    { cloudinaryParts: { $size: 0 } },
                  ],
                },
              },
            });
            if (!stillReferenced) {
              await deleteGridFsFiles("chat_files", { filename: candidate });
              summary.freedGridFsEntries += 1;
            }
          }
        }
      }
    }

    const migrateGeneratedMediaUrl = async (urlStr, labelPrefix = "Media") => {
      const m = String(urlStr || "").match(/\/api\/media\/generated\/([^/?#]+)/);
      if (!m) return null;
      const rawName = m[1];
      const fname = decodeURIComponent(rawName);
      if (mediaUploadCache.has(fname)) return mediaUploadCache.get(fname);

      const isVid = /\.(mp4|webm|mov|m4v)$/i.test(fname);
      const up = await uploadGridFsFileToCloudinary({
        bucketName: "media_files",
        filename: fname,
        altFilename: rawName,
        folder: "big-leap-os/media",
        publicId: `media_${fname}`,
        mimeType: isVid ? "video/mp4" : "image/png",
        originalName: fname,
        cfg,
      });
      if (up.missing) return null;
      if (!up.ok) {
        summary.failed += 1;
        summary.errors.push(`${labelPrefix} ${fname}: ${up.error}`);
        return null;
      }
      mediaUploadCache.set(fname, up);
      return up;
    };

    // 2. Migrate Post media, carousel slides & reel scenes referencing /api/media/generated/
    const postIds = await Post.find(
      {
        $or: [
          { mediaUrl: { $regex: "/api/media/generated/" } },
          { "carouselSlideItems.mediaUrl": { $regex: "/api/media/generated/" } },
          { "reelScenes.mediaUrl": { $regex: "/api/media/generated/" } },
        ],
      },
      { _id: 1 }
    ).lean();
    for (const row of postIds) {
      const post = await Post.findById(row._id);
      if (!post) continue;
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
    const versionIds = await ContentVersion.find({ mediaUrl: { $regex: "/api/media/generated/" } }, { _id: 1 }).lean();
    for (const row of versionIds) {
      const cv = await ContentVersion.findById(row._id);
      if (!cv) continue;
      const up = await migrateGeneratedMediaUrl(cv.mediaUrl, "Version media");
      if (up) {
        cv.mediaUrl = up.secureUrl;
        await cv.save();
        summary.migratedContentVersions += 1;
      }
    }

    // 3. Migrate ClientFiles & Brand Logos
    const clientFileIds = await ClientFile.find(
      { $or: [{ cloudinaryUrl: "" }, { cloudinaryUrl: { $exists: false } }] },
      { _id: 1 }
    ).lean();
    const migratedByFileId = new Map();
    for (const row of clientFileIds) {
      const cf = await ClientFile.findById(row._id);
      if (!cf) continue;
      const gridKey = `${cf.clientId}/${cf.storedName}`;
      let up = await uploadGridFsFileToCloudinary({
        bucketName: "client_files",
        filename: gridKey,
        folder: `big-leap-os/clients/${cf.clientId}`,
        publicId: `client_${cf.storedName}`,
        mimeType: cf.mimeType || "application/octet-stream",
        originalName: cf.originalName || cf.storedName,
        cfg,
      });
      if (up.missing && cf.filePath && fs.existsSync(cf.filePath)) {
        up = await uploadToCloudinary({
          localPath: cf.filePath,
          folder: `big-leap-os/clients/${cf.clientId}`,
          publicId: `client_${cf.storedName}`,
          mimeType: cf.mimeType || "application/octet-stream",
          originalName: cf.originalName || cf.storedName,
        });
      }
      if (up.missing) continue;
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
    activeMigrationSummary = null;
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
            const hasFirstChunk = await db
              .collection(`${bucketName}.chunks`)
              .findOne({ files_id: f._id, n: 0 }, { projection: { _id: 1 } })
              .catch(() => null);
            if (hasFirstChunk) {
              keepIds.push(f._id);
            } else {
              // Incomplete/corrupt GridFS entry missing chunk 0 cannot ever be read; reclaim locked space
              await deleteGridFsFiles(bucketName, { _id: f._id });
              summary.freedGridFsEntries += 1;
            }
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

      // 4a. chat_files still needed (only entries NOT backed by Cloudinary parts or CDN URL)
      const stillChat = new Set();
      const remainingChatMsgs = await ChatMessage.find(
        { "attachments.url": { $regex: "/api/chat/files/" } },
        { attachments: 1 }
      ).lean();
      for (const m of remainingChatMsgs) {
        for (const att of m.attachments || []) {
          if (Array.isArray(att?.cloudinaryParts) && att.cloudinaryParts.length > 0) continue;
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

export async function ensureCloudinaryMigratedInBackground({ reason = "auto", cleanGridFsAfter = true } = {}) {
  if (activeMigrationPromise) return activeMigrationPromise;
  activeMigrationPromise = (async () => {
    const startedAt = new Date().toISOString();
    try {
      const cfg = await getCloudinaryConfig();
      if (!cfg.configured) {
        lastMigrationStatus = { startedAt, finishedAt: new Date().toISOString(), reason, ok: false, skipped: true, reasonText: "Cloudinary not configured" };
        return { ok: false, skipped: true, reason: "Cloudinary not configured" };
      }

      const gridfs = await getGridFsStorageSummary();
      let chunkDocs = 0;
      if ((gridfs?.totalFiles || 0) === 0 && mongoose.connection.readyState === 1 && mongoose.connection.db) {
        const db = mongoose.connection.db;
        for (const b of ["chat_files", "media_files", "client_files"]) {
          chunkDocs += await db.collection(`${b}.chunks`).estimatedDocumentCount().catch(() => 0);
        }
      }
      const hasMediaChunks = (gridfs?.totalFiles || 0) > 0 || chunkDocs > 0;
      if (!hasMediaChunks) {
        lastMigrationStatus = { startedAt, finishedAt: new Date().toISOString(), reason, ok: true, skipped: true, reasonText: "MongoDB GridFS already clean (text-only)" };
        return { ok: true, skipped: true, reason: "MongoDB GridFS already clean (text-only)" };
      }

      console.log(
        `[Cloudinary Auto-Migrate:${reason}] Moving ${gridfs.totalFiles} GridFS media files (${(
          (gridfs.totalBytes || 0) /
          (1024 * 1024)
        ).toFixed(2)} MB) to Cloudinary without data loss...`
      );
      const summary = await migrateGridFsToCloudinary({ cleanGridFsAfter });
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

async function purgeStaleOperationalLogsIfNeeded() {
  const actions = [];
  const nowDate = new Date();
  const cutoff14d = new Date(Date.now() - 14 * 24 * 3600 * 1000);

  const expiredSess = await Session.deleteMany({ expiresAt: { $lt: nowDate } }).catch(() => ({ deletedCount: 0 }));
  if (expiredSess?.deletedCount) actions.push(`expired_sessions:${expiredSess.deletedCount}`);

  const oldNotifs = await UserNotification.deleteMany({
    isRead: true,
    createdAt: { $lt: cutoff14d },
  }).catch(() => ({ deletedCount: 0 }));
  if (oldNotifs?.deletedCount) actions.push(`old_read_notifs:${oldNotifs.deletedCount}`);

  for (const [label, Model] of [
    ["automationlogs", AutomationLog],
    ["auditlogs", AuditLog],
    ["airuns", AiRun],
  ]) {
    try {
      const keepRows = await Model.find().sort({ createdAt: -1 }).limit(500).select("_id").lean();
      if (keepRows.length === 500) {
        const keepIds = keepRows.map((r) => r._id);
        const del = await Model.deleteMany({ _id: { $nin: keepIds } });
        if (del?.deletedCount) actions.push(`${label}:${del.deletedCount}`);
      }
    } catch {}
  }

  if (actions.length > 0 && mongoose.connection.readyState === 1 && mongoose.connection.db) {
    const db = mongoose.connection.db;
    for (const col of ["sessions", "usernotifications", "automationlogs", "auditlogs", "airuns"]) {
      await db.command({ compact: col }).catch(() => {});
    }
  }
  return actions;
}

export async function checkAndAutoOffloadAtThreshold({
  thresholdPct = 80,
  reason = "auto_80pct_watchdog",
} = {}) {
  const checkedAt = new Date().toISOString();
  try {
    const [cfg, beforeStats, gridfs] = await Promise.all([
      getCloudinaryConfig(),
      getMongoStorageBreakdown(),
      getGridFsStorageSummary(),
    ]);

    const overThreshold = Boolean(beforeStats?.ok && beforeStats.usedPct >= thresholdPct);
    const hasGridFsBacklog = (gridfs?.totalFiles || 0) > 0 || (beforeStats?.mediaGridFsBytes || 0) > 0;
    const actions = [];

    if (cfg.configured && (overThreshold || hasGridFsBacklog)) {
      const mig = await ensureCloudinaryMigratedInBackground({
        reason: overThreshold ? `threshold_${thresholdPct}pct_${reason}` : reason,
        cleanGridFsAfter: true,
      });
      if (!mig?.skipped) actions.push("cloudinary_offload");
    }

    let afterStats = beforeStats;
    if (overThreshold || actions.length > 0) {
      afterStats = await getMongoStorageBreakdown();
      if (afterStats?.ok && afterStats.usedPct >= thresholdPct) {
        const trimmed = await purgeStaleOperationalLogsIfNeeded();
        if (trimmed.length > 0) {
          actions.push(...trimmed);
          afterStats = await getMongoStorageBreakdown();
        }
      }
    }

    lastAutoThresholdStatus = {
      checkedAt,
      thresholdPct,
      usedPctBefore: beforeStats?.usedPct ?? 0,
      usedPctAfter: afterStats?.usedPct ?? 0,
      dataUsedPct: afterStats?.dataUsedPct ?? 0,
      allocatedPct: afterStats?.allocatedPct ?? 0,
      triggered: overThreshold || actions.length > 0,
      cloudinaryConfigured: Boolean(cfg.configured),
      actions,
    };
    return lastAutoThresholdStatus;
  } catch (err) {
    lastAutoThresholdStatus = {
      checkedAt,
      thresholdPct,
      triggered: false,
      error: err?.message || "Watchdog error",
    };
    return lastAutoThresholdStatus;
  }
}
