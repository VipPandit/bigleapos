import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/bigleap_os";

let embeddedServer = null;
let activeMongoUri = MONGODB_URI;

export function getActiveMongoUri() {
  return activeMongoUri;
}

export async function connectMongo(uri = MONGODB_URI) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  mongoose.set("strictQuery", true);

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: process.env.MONGODB_URI ? 15000 : 3500,
    });
    activeMongoUri = uri;
    return mongoose.connection;
  } catch (err) {
    // Only auto-start embedded persistent MongoDB when no custom remote MONGODB_URI was explicitly forced
    if (process.env.MONGODB_URI) {
      throw err;
    }
    const dbPath = path.resolve(__dirname, "../data/mongodb");
    fs.mkdirSync(dbPath, { recursive: true });
    console.warn(`[Big Leap OS] No MongoDB service on 127.0.0.1:27017 (${err.message}). Starting persistent embedded MongoDB at ${dbPath}...`);

    const { MongoMemoryServer } = await import("mongodb-memory-server");
    embeddedServer = await MongoMemoryServer.create({
      instance: {
        dbName: "bigleap_os",
        dbPath,
        storageEngine: "wiredTiger",
        launchTimeout: 30000,
      },
    });
    const memUri = embeddedServer.getUri("bigleap_os");
    await mongoose.connect(memUri, { serverSelectionTimeoutMS: 10000 });
    activeMongoUri = memUri;
    return mongoose.connection;
  }
}

export async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (embeddedServer) {
    await embeddedServer.stop();
    embeddedServer = null;
  }
}
