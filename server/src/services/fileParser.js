import fs from "node:fs";
import path from "node:path";
import mammoth from "mammoth";
import XLSX from "xlsx";
import JSZip from "jszip";

const SHEET_EXTS = new Set([".xlsx", ".xls", ".csv", ".ods"]);
const DOCX_EXTS = new Set([".docx"]);
const PPTX_EXTS = new Set([".pptx"]);
const TEXT_EXTS = new Set([".txt", ".md", ".json", ".yaml", ".yml", ".tsv"]);

function normalizeCell(val) {
  if (val === undefined || val === null) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).trim();
}

function excelSerialToIsoDate(num) {
  const utcDays = Math.floor(num - 25569);
  const date = new Date(utcDays * 86400 * 1000);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export function normalizeDateValue(val) {
  if (typeof val === "number" && val > 30000 && val < 80000) {
    return excelSerialToIsoDate(val);
  }
  const s = normalizeCell(val);
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  // If user wrote "1 Dec" or "Dec 1" without a year, attach current year instead of JS default 2001
  const hasYear = /\b\d{4}\b/.test(s);
  const candidate = hasYear ? s : `${s} ${new Date().getFullYear()}`;
  const parsed = new Date(candidate);
  if (!Number.isNaN(parsed.getTime())) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, "0");
    const dd = String(parsed.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  return "";
}

export function normalizeTimeValue(val) {
  if (typeof val === "number" && val >= 0 && val < 1) {
    const totalMins = Math.round(val * 24 * 60);
    const hh = String(Math.floor(totalMins / 60) % 24).padStart(2, "0");
    const mm = String(totalMins % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }
  const s = normalizeCell(val);
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m) return `${m[1].padStart(2, "0")}:${m[2]}`;
  return "10:00";
}

export async function parseClientFile({ filePath, originalName }) {
  const ext = path.extname(originalName || filePath).toLowerCase();

  if (DOCX_EXTS.has(ext)) {
    const result = await mammoth.extractRawText({ path: filePath });
    const text = (result.value || "").trim();
    return {
      fileExt: ext,
      extractedText: text.slice(0, 50000),
      structuredJson: "",
      rowCount: 0,
    };
  }

  if (PPTX_EXTS.has(ext)) {
    const zip = await JSZip.loadAsync(fs.readFileSync(filePath));
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const slideTexts = [];
    for (const sf of slideFiles) {
      const xml = await zip.files[sf].async("text");
      const textRuns = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)]
        .map((m) => m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim())
        .filter(Boolean);
      if (textRuns.length > 0) {
        slideTexts.push(`[${path.basename(sf, ".xml")}] ${textRuns.join(" ")}`);
      }
    }
    return {
      fileExt: ext,
      extractedText: slideTexts.join("\n").slice(0, 50000),
      structuredJson: "",
      rowCount: slideFiles.length,
    };
  }

  if (SHEET_EXTS.has(ext)) {
    const wb = XLSX.read(fs.readFileSync(filePath), { cellDates: true });
    const sheets = [];
    let totalRows = 0;
    const textParts = [];

    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
      const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
      totalRows += rows.length;
      sheets.push({
        sheetName,
        headers,
        rows: rows.slice(0, 200),
      });
      textParts.push(`Sheet: ${sheetName} (${rows.length} rows)`);
      if (headers.length > 0) {
        textParts.push(`Columns: ${headers.join(", ")}`);
      }
      for (const r of rows.slice(0, 50)) {
        const line = headers.map((h) => `${h}: ${normalizeCell(r[h])}`).join(" | ");
        textParts.push(line);
      }
    }

    return {
      fileExt: ext,
      extractedText: textParts.join("\n").slice(0, 50000),
      structuredJson: JSON.stringify(sheets),
      rowCount: totalRows,
    };
  }

  if (TEXT_EXTS.has(ext)) {
    const raw = fs.readFileSync(filePath, "utf8").trim();
    return {
      fileExt: ext,
      extractedText: raw.slice(0, 50000),
      structuredJson: "",
      rowCount: raw ? raw.split(/\r?\n/).length : 0,
    };
  }

  // Binary / image / video / pdf fallback
  return {
    fileExt: ext,
    extractedText: `[Uploaded file: ${originalName} (${ext || "file"})]`,
    structuredJson: "",
    rowCount: 0,
  };
}

function pickField(row, candidates) {
  const keys = Object.keys(row);
  const clean = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  for (const cand of candidates) {
    const target = clean(cand);
    const found = keys.find((k) => clean(k) === target);
    if (found && row[found] !== undefined && row[found] !== "") {
      return row[found];
    }
  }
  return "";
}

function mapPlatformCell(platformRaw) {
  const platformMap = {
    linkedin: "LinkedIn",
    li: "LinkedIn",
    instagram: "Instagram",
    ig: "Instagram",
    instagramreels: "Instagram",
    reels: "Instagram",
    facebook: "Facebook",
    fb: "Facebook",
    x: "X",
    twitter: "X",
    youtube: "YouTube",
    yt: "YouTube",
    youtubeshorts: "YouTube",
    shorts: "YouTube",
    googlebusiness: "Google Business",
    gbp: "Google Business",
    google: "Google Business",
  };
  const tokens = String(platformRaw || "")
    .split(/[,/&+|]+/)
    .map((t) => platformMap[t.toLowerCase().replace(/[^a-z0-9]+/g, "")])
    .filter(Boolean);
  return tokens.length > 0 ? Array.from(new Set(tokens)) : ["LinkedIn"];
}

function mapSheetStatus(statusRaw) {
  const s = String(statusRaw || "").trim().toLowerCase();
  if (["published", "live", "posted", "done"].includes(s)) return "published";
  if (["scheduled", "approved", "ready", "locked", "queued"].includes(s)) return "scheduled";
  if (["client-approval", "client approval", "pending approval", "pending", "review", "for review"].includes(s)) {
    return "client-approval";
  }
  if (["internal-approval", "internal approval", "internal review"].includes(s)) return "internal-approval";
  if (["in-production", "in production", "wip", "in progress", "design"].includes(s)) return "in-production";
  if (["ai-review", "ai review"].includes(s)) return "ai-review";
  if (["draft", "planned", "idea", "todo", "to do"].includes(s)) return "draft";
  return "scheduled";
}

export function extractPostsFromSheet(filePath) {
  const wb = XLSX.read(fs.readFileSync(filePath), { cellDates: true });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  if (!firstSheet) return { posts: [], skipped: 0 };

  const rawRows = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
  const posts = [];
  let skipped = 0;

  for (const row of rawRows) {
    const platformRaw = normalizeCell(pickField(row, ["platform", "channel", "socialplatform", "network"]));
    const contentType = normalizeCell(pickField(row, ["contenttype", "type", "category", "pillar", "contentpillar"]));
    const postFormat = normalizeCell(pickField(row, ["format", "postformat", "creativeformat"]));
    const topic = normalizeCell(
      pickField(row, ["topichook", "topic", "hook", "title", "subject", "posttitle", "headline", "idea", "postidea"])
    );
    const baseCaption = normalizeCell(
      pickField(row, ["dummycaption", "caption", "postcaption", "copy", "content", "text", "body", "postcopy", "description"])
    );
    const hashtags = normalizeCell(pickField(row, ["hashtags", "tags", "hashtag"]));
    const cta = normalizeCell(pickField(row, ["cta", "calltoaction", "action"]));
    const dayLabel = normalizeCell(pickField(row, ["day", "weekday"]));
    const dateVal = pickField(row, ["scheduleddate", "date", "publishdate", "scheduledat", "postdate"]);
    const timeVal = pickField(row, ["scheduledtime", "time", "publishtime", "posttime"]);
    const mediaUrl = normalizeCell(pickField(row, ["mediaurl", "imageurl", "videourl", "media", "asseturl", "image"]));
    const assignee = normalizeCell(pickField(row, ["assignee", "assignedto", "owner"])) || "Sheet Import";
    const statusRaw = normalizeCell(pickField(row, ["status", "state"]));

    if (!topic && !baseCaption && !cta && !contentType) {
      skipped++;
      continue;
    }

    const captionParts = [baseCaption, cta ? `CTA: ${cta}` : "", hashtags].filter(Boolean);
    const caption = captionParts.join("\n\n") || topic;
    const scheduledDate = normalizeDateValue(dateVal) || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const scheduledTime = normalizeTimeValue(timeVal);
    const status = mapSheetStatus(statusRaw);
    const isVideoFormat = /reel|video|short/i.test(postFormat) || /reel|video|short/i.test(contentType);
    const mediaType = mediaUrl ? (/\.(mp4|mov|webm)$/i.test(mediaUrl) ? "video" : "image") : isVideoFormat ? "video" : "none";

    for (const platform of mapPlatformCell(platformRaw)) {
      posts.push({
        platform,
        topic: topic || `${contentType || "Post"} (${dayLabel || scheduledDate})`,
        caption,
        contentType,
        postFormat,
        cta,
        dayLabel,
        mediaUrl,
        mediaType,
        scheduledDate,
        scheduledTime,
        assignee,
        status,
      });
    }
  }

  return { posts, skipped };
}
