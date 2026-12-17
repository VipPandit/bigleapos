import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../data");
const KEY_FILE = path.join(DATA_DIR, ".secret.key");

function getEncryptionKey() {
  if (process.env.ENCRYPTION_KEY) {
    return crypto.createHash("sha256").update(process.env.ENCRYPTION_KEY).digest();
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    const hex = fs.readFileSync(KEY_FILE, "utf8").trim();
    if (hex.length === 64) return Buffer.from(hex, "hex");
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(KEY_FILE, key.toString("hex"), { mode: 0o600 });
  return key;
}

const KEY = getEncryptionKey();

export function encryptJson(obj) {
  const plaintext = JSON.stringify(obj ?? {});
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptJson(payload) {
  if (!payload || typeof payload !== "string") return {};
  const parts = payload.split(":");
  if (parts.length !== 3) return {};
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString("utf8"));
  } catch {
    return {};
  }
}

export function maskSecret(value) {
  if (!value || typeof value !== "string") return "";
  if (value.length <= 8) return "••••••••";
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}

export function maskCredentialsObject(creds) {
  const out = {};
  for (const [k, v] of Object.entries(creds || {})) {
    const lk = k.toLowerCase();
    if (
      typeof v === "string" &&
      (lk.includes("token") || lk.includes("secret") || lk.includes("key") || lk.includes("pass"))
    ) {
      out[k] = maskSecret(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}
