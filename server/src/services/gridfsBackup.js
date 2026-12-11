import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";

const restoreInFlight = new Map();

export function getGridFsBucket(bucketName = "media_files") {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return null;
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName });
}

export async function saveFileToGridFs(bucketName, filename, localPath, metadata = {}) {
  const bucket = getGridFsBucket(bucketName);
  if (!bucket || !filename || !localPath || !fs.existsSync(localPath)) return false;
  try {
    // Avoid duplicate entries if same filename already backed up
    const existing = await bucket.find({ filename }).limit(1).toArray();
    if (existing.length > 0) return true;

    await new Promise((resolve, reject) => {
      const up = bucket.openUploadStream(filename, { metadata });
      const rs = fs.createReadStream(localPath);
      rs.on("error", reject);
      up.on("error", reject);
      up.on("finish", resolve);
      rs.pipe(up);
    });
    return true;
  } catch (err) {
    console.error(`[GridFS Backup Save Error] (${bucketName}/${filename}):`, err?.message || err);
    return false;
  }
}

export async function ensureFileOnDiskFromGridFs(bucketName, filename, fullPath) {
  if (!filename || !fullPath) return false;
  if (fs.existsSync(fullPath)) return true;

  const lockKey = `${bucketName}:${filename}`;
  if (restoreInFlight.has(lockKey)) {
    return restoreInFlight.get(lockKey);
  }

  const job = (async () => {
    const bucket = getGridFsBucket(bucketName);
    if (!bucket) return false;
    const found = await bucket.find({ filename }).limit(1).toArray();
    if (!found || found.length === 0) return false;

    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    const tmpPath = `${fullPath}.tmp-${Date.now()}`;
    await new Promise((resolve, reject) => {
      const ds = bucket.openDownloadStreamByName(filename);
      const ws = fs.createWriteStream(tmpPath);
      ds.on("error", reject);
      ws.on("error", reject);
      ws.on("finish", resolve);
      ds.pipe(ws);
    });
    fs.renameSync(tmpPath, fullPath);
    return true;
  })()
    .catch((err) => {
      console.error(`[GridFS Restore Error] (${bucketName}/${filename}):`, err?.message || err);
      return false;
    })
    .finally(() => {
      restoreInFlight.delete(lockKey);
    });

  restoreInFlight.set(lockKey, job);
  return job;
}

export async function deleteGridFsFiles(bucketName, filter) {
  try {
    const bucket = getGridFsBucket(bucketName);
    if (!bucket) return;
    const files = await bucket.find(filter).toArray();
    await Promise.all(files.map((f) => bucket.delete(f._id).catch(() => {})));
  } catch {}
}
