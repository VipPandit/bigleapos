import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import {
  AuditLog,
  BrandKnowledge,
  Client,
  ClientFile,
  LearningSuggestion,
  MonthlyStrategy,
  Post,
  PublishingLog,
  ReelPlan,
  ResearchReport,
  SocialAccount,
  Task,
  Workflow,
} from "../models/index.js";
import { encryptJson } from "../utils/crypto.js";
import { toUtcIso } from "../seed.js";
import { parseClientFile, extractPostsFromSheet } from "../services/fileParser.js";
import { extractFactsFromDocument, fillCalendarGaps } from "../services/aiAgents.js";
import { runWithAiProgress } from "../services/aiProgress.js";
import { isAdminUser, canAccessClient, requireAdmin } from "../middleware/auth.js";
import {
  deleteGridFsFiles,
  ensureFileOnDiskFromGridFs,
  saveFileToGridFs,
} from "../services/gridfsBackup.js";
import { deleteFromCloudinary, uploadToCloudinary } from "../services/cloudinaryStorage.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.resolve(__dirname, "../../data/uploads");
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const storage = multer.diskStorage({
  destination(req, _file, cb) {
    const clientDir = path.join(UPLOADS_ROOT, req.params.id || "general");
    fs.mkdirSync(clientDir, { recursive: true });
    cb(null, clientDir);
  },
  filename(_req, file, cb) {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]+/g, "_");
    cb(null, `${Date.now()}-${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
});

export const clientsRouter = Router();

const LOGO_VARIANT_LABELS = {
  transparent: "Transparent Logo",
  color: "Color Logo",
  white: "White / Light Logo",
  dark: "Dark Logo",
  icon: "Icon / Monogram",
};

function normalizeLogoVariant(v, fileName = "") {
  const raw = String(v || "").toLowerCase().trim();
  if (LOGO_VARIANT_LABELS[raw]) return raw;
  const fname = String(fileName || "").toLowerCase();
  if (fname.includes("trans") || fname.includes("png")) return "transparent";
  if (fname.includes("white") || fname.includes("light")) return "white";
  if (fname.includes("dark") || fname.includes("black")) return "dark";
  if (fname.includes("icon") || fname.includes("mono") || fname.includes("mark")) return "icon";
  return "color";
}

function syncClientPrimaryLogoUrl(client) {
  const list = Array.isArray(client.logos) ? client.logos : [];
  if (list.length === 0) {
    client.logos = [];
    return;
  }
  const hasDefault = list.some((l) => l.isDefault);
  if (!hasDefault) list[0].isDefault = true;
  const chosen = list.find((l) => l.isDefault) || list[0];
  client.logoUrl = chosen.url || client.logoUrl || "";
}

export function formatClient(doc) {
  const logos = Array.isArray(doc.logos) ? doc.logos : [];
  const defaultLogo = logos.find((l) => l.isDefault) || logos[0];
  return {
    id: doc.id,
    name: doc.name,
    logo: doc.logo,
    industry: doc.industry,
    platforms: doc.platforms || [],
    progress: doc.progress,
    postsThisMonth: doc.postsThisMonth,
    status: doc.status,
    pilot: Boolean(doc.pilot),
    color: doc.color,
    secondaryColor: doc.secondaryColor || "#0f172a",
    publishingPaused: Boolean(doc.publishingPaused),
    website: doc.website || "",
    logoUrl: doc.logoUrl || defaultLogo?.url || "",
    logos,
    imageStylePreference: doc.imageStylePreference || "",
    imageDos: doc.imageDos || "",
    imageDonts: doc.imageDonts || "",
    guidelines: doc.guidelines || "",
    markets: doc.markets || "Global",
    language: doc.language || "English",
    usps: doc.usps || "",
    restrictedWords: doc.restrictedWords || "",
    competitors: doc.competitors || [],
    clientApprovalEnabled: doc.clientApprovalEnabled !== false,
    monthlyBudgetInr: doc.monthlyBudgetInr || 2500,
    contactEmail: doc.contactEmail || "",
    contactWhatsapp: doc.contactWhatsapp || "",
    pmStatus: doc.pmStatus || "active",
    pmPriority: doc.pmPriority || "medium",
    pmLead: doc.pmLead || "",
    pmStartDate: doc.pmStartDate || "",
    pmDueDate: doc.pmDueDate || "",
    pmDescription: doc.pmDescription || "",
  };
}

function formatClientFile(doc) {
  let structured = null;
  if (doc.structuredJson) {
    try {
      structured = JSON.parse(doc.structuredJson);
    } catch {
      structured = null;
    }
  }
  const fileId = String(doc._id);
  return {
    id: fileId,
    clientId: doc.clientId,
    folder: doc.folder,
    originalName: doc.originalName,
    mimeType: doc.mimeType,
    fileExt: doc.fileExt,
    sizeBytes: doc.sizeBytes,
    extractedText: doc.extractedText,
    structuredSheets: structured,
    rowCount: doc.rowCount,
    downloadUrl: `/api/clients/${doc.clientId}/files/${fileId}/download`,
    viewUrl: `/api/clients/${doc.clientId}/files/${fileId}/download?inline=1`,
    createdAt: doc.createdAt,
  };
}

function formatBrainDoc(doc) {
  return {
    id: String(doc._id),
    client_id: doc.clientId,
    folder: doc.folder,
    category: doc.category || "Brand Guidelines",
    title: doc.title,
    content: doc.content,
    status: doc.status || "verified",
    source: doc.source || "Manual entry",
    version: doc.version || 1,
    updated_at: doc.updatedAt,
  };
}

clientsRouter.get("/", async (req, res, next) => {
  try {
    const rows = await Client.find().sort({ pilot: -1, name: 1 }).lean();
    const visible = isAdminUser(req.user)
      ? rows
      : rows.filter((r) => canAccessClient(req.user, r.id));
    res.json({ clients: visible.map(formatClient) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.post("/", requireAdmin, async (req, res, next) => {
  try {
    const {
      name,
      industry = "General",
      platforms = ["LinkedIn", "Instagram"],
      postsThisMonth = 20,
      color = "#2563eb",
      secondaryColor = "#0f172a",
      pilot = false,
      website = "",
      logoUrl = "",
      guidelines = "",
      markets = "Global",
      language = "English",
      usps = "",
      restrictedWords = "",
      competitors = [],
      clientApprovalEnabled = true,
      monthlyBudgetInr = 2500,
      contactEmail = "",
      contactWhatsapp = "",
    } = req.body || {};

    if (!name) return res.status(400).json({ error: "Client name is required" });

    const id =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
        .slice(0, 16) +
      "-" +
      Date.now().toString().slice(-3);

    const logo =
      name
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2) || "CL";

    const created = await Client.create({
      id,
      name,
      logo,
      industry,
      platforms,
      progress: 0,
      postsThisMonth: Number(postsThisMonth) || 20,
      status: "on-track",
      pilot: Boolean(pilot),
      color,
      secondaryColor,
      website,
      logoUrl,
      guidelines,
      markets,
      language,
      usps,
      restrictedWords,
      competitors: Array.isArray(competitors) ? competitors : [],
      clientApprovalEnabled: Boolean(clientApprovalEnabled),
      monthlyBudgetInr: Number(monthlyBudgetInr) || 2500,
      contactEmail,
      contactWhatsapp,
    });

    const folders = [
      "01 Brand Guidelines",
      "02 Products and Services",
      "03 ICP and Competitors",
      "04 Content Strategy",
      "05 Monthly Calendars",
      "06 Creative Assets",
      "07 Approved Content",
      "08 Performance Reports",
      "09 AI Instructions",
    ];
    await BrandKnowledge.insertMany(
      folders.map((folder) => ({
        clientId: id,
        folder,
        title: `${name} — ${folder.slice(3)}`,
        content: `Knowledge base notes for ${name}.`,
      }))
    );

    await SocialAccount.insertMany(
      platforms.map((plat) => ({
        clientId: id,
        platform: plat,
        accountName: `${name} (${plat})`,
        accountId: "",
        mode: "sandbox",
        encryptedCredentials: encryptJson({}),
        status: "connected",
      }))
    );

    await Workflow.updateOne({ id: "WF-01" }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
    res.status(201).json({ client: formatClient(created) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.patch("/:id", requireAdmin, async (req, res, next) => {
  try {
    const existing = await Client.findOne({ id: req.params.id });
    if (!existing) return res.status(404).json({ error: "Client not found" });

    const {
      name = existing.name,
      industry = existing.industry,
      platforms = existing.platforms,
      progress = existing.progress,
      postsThisMonth = existing.postsThisMonth,
      status = existing.status,
      pilot = existing.pilot,
      color = existing.color,
      secondaryColor = existing.secondaryColor || "#0f172a",
      website = existing.website,
      logoUrl = existing.logoUrl,
      imageStylePreference = existing.imageStylePreference,
      imageDos = existing.imageDos,
      imageDonts = existing.imageDonts,
      guidelines = existing.guidelines,
      markets = existing.markets,
      language = existing.language,
      usps = existing.usps,
      restrictedWords = existing.restrictedWords,
      competitors = existing.competitors,
      clientApprovalEnabled = existing.clientApprovalEnabled,
      monthlyBudgetInr = existing.monthlyBudgetInr,
      contactEmail = existing.contactEmail,
      contactWhatsapp = existing.contactWhatsapp,
    } = req.body || {};

    const logo =
      name
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2) || existing.logo;

    existing.name = name;
    existing.logo = logo;
    existing.industry = industry;
    existing.platforms = platforms;
    existing.progress = Number(progress) || 0;
    existing.postsThisMonth = Number(postsThisMonth) || 20;
    existing.status = status;
    existing.pilot = Boolean(pilot);
    existing.color = color;
    existing.secondaryColor = secondaryColor;
    existing.website = website;
    existing.logoUrl = logoUrl;
    existing.imageStylePreference = imageStylePreference;
    existing.imageDos = imageDos;
    existing.imageDonts = imageDonts;
    existing.guidelines = guidelines;
    existing.markets = markets;
    existing.language = language;
    existing.usps = usps;
    existing.restrictedWords = restrictedWords;
    existing.competitors = Array.isArray(competitors) ? competitors : [];
    existing.clientApprovalEnabled = Boolean(clientApprovalEnabled);
    existing.monthlyBudgetInr = Number(monthlyBudgetInr) || 2500;
    existing.contactEmail = contactEmail;
    existing.contactWhatsapp = contactWhatsapp;
    await existing.save();

    await Post.updateMany({ clientId: existing.id }, { $set: { clientName: name } });
    res.json({ client: formatClient(existing) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.delete("/:id", requireAdmin, async (req, res, next) => {
  try {
    const existing = await Client.findOne({ id: req.params.id });
    if (!existing) return res.status(404).json({ error: "Client not found" });

    const files = await ClientFile.find({ clientId: existing.id }).lean();
    for (const f of files) {
      if (f.filePath && fs.existsSync(f.filePath)) {
        try { fs.unlinkSync(f.filePath); } catch { }
      }
    }

    await Promise.all([
      ClientFile.deleteMany({ clientId: existing.id }),
      BrandKnowledge.deleteMany({ clientId: existing.id }),
      SocialAccount.deleteMany({ clientId: existing.id }),
      Post.deleteMany({ clientId: existing.id }),
      PublishingLog.deleteMany({ clientId: existing.id }),
      Task.deleteMany({ clientId: existing.id }),
      ReelPlan.deleteMany({ clientId: existing.id }),
      ResearchReport.deleteMany({ clientId: existing.id }),
      MonthlyStrategy.deleteMany({ clientId: existing.id }),
      LearningSuggestion.deleteMany({ clientId: existing.id }),
      AuditLog.deleteMany({ clientId: existing.id }),
      Client.deleteOne({ id: existing.id }),
    ]);

    res.json({ deleted: true, id: existing.id });
  } catch (err) {
    next(err);
  }
});

clientsRouter.use("/:id", (req, res, next) => {
  if (!canAccessClient(req.user, req.params.id)) {
    return res.status(403).json({ error: "Access denied: this project is not assigned to you" });
  }
  next();
});

clientsRouter.post("/:id/pause", async (req, res, next) => {
  try {
    const client = await Client.findOne({ id: req.params.id });
    if (!client) return res.status(404).json({ error: "Client not found" });
    client.publishingPaused = !client.publishingPaused;
    await client.save();
    res.json({ client: formatClient(client) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.get("/:id/brain", async (req, res, next) => {
  try {
    const [docs, files] = await Promise.all([
      BrandKnowledge.find({ clientId: req.params.id }).sort({ folder: 1 }).lean(),
      ClientFile.find({ clientId: req.params.id }).sort({ createdAt: -1 }).lean(),
    ]);
    res.json({ docs: docs.map(formatBrainDoc), files: files.map(formatClientFile) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.post("/:id/brain", async (req, res, next) => {
  try {
    const client = await Client.findOne({ id: req.params.id }).lean();
    if (!client) return res.status(404).json({ error: "Client not found" });
    const { folder, category, title, content = "", status = "proposed", source = "Manual entry" } = req.body || {};
    if (!folder) return res.status(400).json({ error: "Folder name is required" });

    const created = await BrandKnowledge.create({
      clientId: client.id,
      folder,
      category: category || folder.slice(3) || "Brand Guidelines",
      title: title || `${client.name} — ${folder}`,
      content,
      status,
      source,
      version: 1,
    });
    res.status(201).json({ doc: formatBrainDoc(created) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.put("/:id/brain/:docId", async (req, res, next) => {
  try {
    const { title, content, status, category, source } = req.body || {};
    const doc = await BrandKnowledge.findOne({ _id: req.params.docId, clientId: req.params.id });
    if (!doc) return res.status(404).json({ error: "Brain document not found" });

    if (title !== undefined) doc.title = title;
    if (content !== undefined) doc.content = content;
    if (status !== undefined) doc.status = status;
    if (category !== undefined) doc.category = category;
    if (source !== undefined) doc.source = source;
    doc.version = (doc.version || 1) + 1;
    await doc.save();

    await Workflow.updateOne({ id: "WF-02" }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
    res.json({ doc: formatBrainDoc(doc) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.post("/:id/brain/:docId/verify", async (req, res, next) => {
  try {
    const { status = "verified" } = req.body || {};
    const doc = await BrandKnowledge.findOne({ _id: req.params.docId, clientId: req.params.id });
    if (!doc) return res.status(404).json({ error: "Brain document not found" });
    doc.status = status;
    await doc.save();
    res.json({ doc: formatBrainDoc(doc) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.delete("/:id/brain/:docId", async (req, res, next) => {
  try {
    const result = await BrandKnowledge.deleteOne({ _id: req.params.docId, clientId: req.params.id });
    if (result.deletedCount === 0) return res.status(404).json({ error: "Brain folder not found" });
    res.json({ deleted: true, id: req.params.docId });
  } catch (err) {
    next(err);
  }
});

clientsRouter.get("/:id/files", async (req, res, next) => {
  try {
    const rows = await ClientFile.find({ clientId: req.params.id }).sort({ createdAt: -1 }).lean();
    res.json({ files: rows.map(formatClientFile) });
  } catch (err) {
    next(err);
  }
});

clientsRouter.post("/:id/files", upload.array("files", 10), async (req, res, next) => {
  try {
    const client = await Client.findOne({ id: req.params.id }).lean();
    if (!client) return res.status(404).json({ error: "Client not found" });

    const folder = req.body?.folder || "01 Brand Guidelines";
    const uploadedFiles = req.files || [];
    if (uploadedFiles.length === 0) {
      return res.status(400).json({ error: "No files uploaded. Attach .docx, .xlsx, .csv, .txt, or media files." });
    }

    const saved = [];
    let autoImportedCount = 0;
    let firstImportedDate = "";
    let extractedFactsCount = 0;

    for (const f of uploadedFiles) {
      const parsed = await parseClientFile({ filePath: f.path, originalName: f.originalname });
      const up = await uploadToCloudinary({
        localPath: f.path,
        folder: `big-leap-os/clients/${client.id}`,
        publicId: `client_${f.filename}`,
        mimeType: f.mimetype || "application/octet-stream",
        originalName: f.originalname || f.filename,
      });
      if (!up.ok) {
        await saveFileToGridFs("client_files", `${client.id}/${f.filename}`, f.path, {
          clientId: client.id,
          originalName: f.originalname,
          mimeType: f.mimetype || "",
        });
      }
      const created = await ClientFile.create({
        clientId: client.id,
        folder,
        originalName: f.originalname,
        storedName: f.filename,
        filePath: f.path,
        mimeType: f.mimetype || "",
        fileExt: parsed.fileExt,
        sizeBytes: f.size,
        extractedText: parsed.extractedText,
        structuredJson: parsed.structuredJson,
        rowCount: parsed.rowCount,
        cloudinaryUrl: up.ok ? up.secureUrl : "",
        cloudinaryPublicId: up.ok ? up.publicId : "",
        cloudinaryResourceType: up.ok ? up.resourceType : "",
      });
      saved.push(formatClientFile(created));

      if (folder === "05 Monthly Calendars" && [".xlsx", ".xls", ".csv", ".ods"].includes(parsed.fileExt)) {
        const imported = await importSheetPosts(client, f.path, req.body?.timezone || "Asia/Kolkata");
        autoImportedCount += imported.importedCount;
        if (!firstImportedDate && imported.firstDate) firstImportedDate = imported.firstDate;
      } else if (parsed.extractedText && ![".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".mov"].includes(parsed.fileExt)) {
        const extracted = await extractFactsFromDocument({
          clientId: client.id,
          folder,
          originalName: f.originalname,
          extractedText: parsed.extractedText,
        }).catch(() => []);
        extractedFactsCount += extracted.length;
      }
    }

    await Workflow.updateOne({ id: "WF-02" }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
    res.status(201).json({
      ok: true,
      files: saved,
      importedCount: autoImportedCount,
      firstDate: firstImportedDate,
      extractedFactsCount,
    });
  } catch (err) {
    next(err);
  }
});

// Upload up to 5 Brand Logo variants (Transparent, Color, White, Dark, Icon) via drag & drop
clientsRouter.post("/:id/logos", upload.array("files", 5), async (req, res, next) => {
  try {
    const client = await Client.findOne({ id: req.params.id });
    if (!client) return res.status(404).json({ error: "Client not found" });

    const uploadedFiles = req.files || [];
    if (uploadedFiles.length === 0) {
      return res.status(400).json({ error: "Kam se kam 1 brand logo image file upload karein (PNG, JPG, WEBP, SVG)." });
    }

    const existingLogos = Array.isArray(client.logos) ? [...client.logos] : [];
    if (existingLogos.length + uploadedFiles.length > 5) {
      return res.status(400).json({
        error: `Maximum 5 brand logos allowed per project (currently ${existingLogos.length}, trying to add ${uploadedFiles.length}).`,
      });
    }

    let variantsMeta = [];
    if (req.body?.variants) {
      try {
        variantsMeta = JSON.parse(String(req.body.variants));
      } catch {
        variantsMeta = [];
      }
    }

    for (let i = 0; i < uploadedFiles.length; i++) {
      const f = uploadedFiles[i];
      const ext = path.extname(f.originalname || "").toLowerCase();
      const isImage = (f.mimetype || "").startsWith("image/") || [".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"].includes(ext);
      if (!isImage) {
        return res.status(400).json({ error: `Invalid logo file "${f.originalname}". Please upload PNG, JPG, WEBP, or SVG.` });
      }

      const up = await uploadToCloudinary({
        localPath: f.path,
        folder: `big-leap-os/clients/${client.id}`,
        publicId: `logo_${f.filename}`,
        mimeType: f.mimetype || "image/png",
        originalName: f.originalname || f.filename,
      });
      if (!up.ok) {
        await saveFileToGridFs("client_files", `${client.id}/${f.filename}`, f.path, {
          clientId: client.id,
          originalName: f.originalname,
          mimeType: f.mimetype || "image/png",
        });
      }

      const parsed = await parseClientFile({ filePath: f.path, originalName: f.originalname });
      const createdFile = await ClientFile.create({
        clientId: client.id,
        folder: "06 Creative Assets",
        originalName: f.originalname,
        storedName: f.filename,
        filePath: f.path,
        mimeType: f.mimetype || "image/png",
        fileExt: parsed.fileExt || ext,
        sizeBytes: f.size,
        extractedText: "",
        structuredJson: "",
        rowCount: 0,
        cloudinaryUrl: up.ok ? up.secureUrl : "",
        cloudinaryPublicId: up.ok ? up.publicId : "",
        cloudinaryResourceType: up.ok ? up.resourceType : "",
      });

      const fileId = String(createdFile._id);
      const viewUrl = up.ok && up.secureUrl ? up.secureUrl : `/api/clients/${client.id}/files/${fileId}/download?inline=1`;
      const meta = Array.isArray(variantsMeta) ? variantsMeta[i] || {} : {};
      const variant = normalizeLogoVariant(meta.variant, f.originalname);
      const label = String(meta.label || "").trim() || LOGO_VARIANT_LABELS[variant] || "Brand Logo";
      const makeDefault = meta.isDefault === true || (existingLogos.length === 0 && i === 0);

      if (makeDefault) {
        existingLogos.forEach((l) => {
          l.isDefault = false;
        });
      }

      existingLogos.push({
        id: `logo-${fileId.slice(-8)}-${i}`,
        label,
        variant,
        url: viewUrl,
        fileId,
        fileName: f.originalname,
        isDefault: makeDefault,
      });
    }

    client.logos = existingLogos.slice(0, 5);
    syncClientPrimaryLogoUrl(client);
    await client.save();

    res.status(201).json({
      ok: true,
      client: formatClient(client),
      logos: client.logos,
    });
  } catch (err) {
    next(err);
  }
});

clientsRouter.patch("/:id/logos/:logoId", async (req, res, next) => {
  try {
    const client = await Client.findOne({ id: req.params.id });
    if (!client) return res.status(404).json({ error: "Client not found" });

    const list = Array.isArray(client.logos) ? [...client.logos] : [];
    const idx = list.findIndex((l) => l.id === req.params.logoId);
    if (idx === -1) return res.status(404).json({ error: "Logo variant not found" });

    const { variant, label, isDefault } = req.body || {};
    if (variant) {
      const norm = normalizeLogoVariant(variant, list[idx].fileName);
      list[idx].variant = norm;
      if (!label) list[idx].label = LOGO_VARIANT_LABELS[norm] || list[idx].label;
    }
    if (label) list[idx].label = String(label).trim().slice(0, 40);
    if (isDefault === true) {
      list.forEach((l, j) => {
        l.isDefault = j === idx;
      });
    }

    client.logos = list;
    syncClientPrimaryLogoUrl(client);
    await client.save();
    res.json({ ok: true, client: formatClient(client), logos: client.logos });
  } catch (err) {
    next(err);
  }
});

clientsRouter.delete("/:id/logos/:logoId", async (req, res, next) => {
  try {
    const client = await Client.findOne({ id: req.params.id });
    if (!client) return res.status(404).json({ error: "Client not found" });

    const existing = Array.isArray(client.logos) ? [...client.logos] : [];
    const target = existing.find((l) => l.id === req.params.logoId);
    if (!target) return res.status(404).json({ error: "Logo not found" });

    const nextList = existing.filter((l) => l.id !== req.params.logoId);
    client.logos = nextList;
    if (nextList.length === 0) {
      if (client.logoUrl === target.url) client.logoUrl = "";
    } else {
      syncClientPrimaryLogoUrl(client);
    }
    await client.save();

    if (target.fileId) {
      const cf = await ClientFile.findById(target.fileId).lean().catch(() => null);
      if (cf?.filePath && fs.existsSync(cf.filePath)) {
        try {
          fs.unlinkSync(cf.filePath);
        } catch { }
      }
      await ClientFile.deleteOne({ _id: target.fileId }).catch(() => { });
    }

    res.json({ ok: true, client: formatClient(client), logos: client.logos });
  } catch (err) {
    next(err);
  }
});

clientsRouter.post("/:id/files/:fileId/extract-facts", async (req, res, next) => {
  try {
    const row = await ClientFile.findOne({ _id: req.params.fileId, clientId: req.params.id }).lean();
    if (!row) return res.status(404).json({ error: "File not found" });
    const docs = await runWithAiProgress(req, { label: `Extract Facts: ${row.originalName}`, totalSteps: 2 }, () =>
      extractFactsFromDocument({
        clientId: row.clientId,
        folder: row.folder,
        originalName: row.originalName,
        extractedText: row.extractedText,
      })
    );
    res.status(201).json({ docs: docs.map(formatBrainDoc), count: docs.length });
  } catch (err) {
    next(err);
  }
});

clientsRouter.post("/:id/calendar/fill-gaps", async (req, res, next) => {
  try {
    const { month, maxNewPosts = 3, defaultTime = "10:00" } = req.body || {};
    const out = await runWithAiProgress(req, { label: `Fill Calendar Gaps (${month || "current"})`, totalSteps: 3 }, () =>
      fillCalendarGaps({
        clientId: req.params.id,
        month,
        maxNewPosts: Number(maxNewPosts) || 3,
        defaultTime,
        assignee: req.user?.name || "Team",
      })
    );
    res.status(201).json({ ok: true, ...out });
  } catch (err) {
    next(err);
  }
});

async function importSheetPosts(client, filePath, timezone = "Asia/Kolkata") {
  const { posts: extracted, skipped } = extractPostsFromSheet(filePath);
  const createdPosts = [];
  const platCodeMap = {
    LinkedIn: "LI",
    Instagram: "IG",
    Facebook: "FB",
    X: "X",
    YouTube: "YT",
    "Google Business": "GB",
  };

  let idx = await Post.countDocuments();
  for (const item of extracted) {
    idx += 1;
    const postId = `${client.id.toUpperCase()}-${platCodeMap[item.platform] || "SM"}-${String(idx).padStart(3, "0")}-${Date.now().toString().slice(-3)}`;
    const scheduledAt = toUtcIso(item.scheduledDate, item.scheduledTime, timezone);
    const locked = item.status === "scheduled";

    await Post.create({
      id: postId,
      clientId: client.id,
      clientName: client.name,
      platform: item.platform,
      topic: item.topic,
      caption: item.caption,
      contentType: item.contentType || "",
      postFormat: item.postFormat || "",
      cta: item.cta || "",
      dayLabel: item.dayLabel || "",
      mediaUrl: item.mediaUrl,
      mediaType: item.mediaType,
      scheduledDate: item.scheduledDate,
      scheduledTime: item.scheduledTime,
      scheduledAt,
      timezone,
      status: item.status,
      assignee: item.assignee || "Sheet Import",
      aiScore: 85,
      version: 1,
      versionLocked: locked,
    });
    createdPosts.push({ id: postId, ...item });
  }

  if (createdPosts.length > 0) {
    await Workflow.updateMany({ id: { $in: ["WF-05", "WF-16"] } }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
  }

  return {
    importedCount: createdPosts.length,
    firstDate: createdPosts[0]?.scheduledDate || "",
    skipped,
    posts: createdPosts,
  };
}

clientsRouter.post("/:id/import-sheet", upload.single("file"), async (req, res) => {
  try {
    const client = await Client.findOne({ id: req.params.id }).lean();
    if (!client) return res.status(404).json({ error: "Client not found" });
    if (!req.file) return res.status(400).json({ error: "Please attach an .xlsx, .xls, or .csv sheet" });

    const parsed = await parseClientFile({ filePath: req.file.path, originalName: req.file.originalname });
    const up = await uploadToCloudinary({
      localPath: req.file.path,
      folder: `big-leap-os/clients/${client.id}`,
      publicId: `sheet_${req.file.filename}`,
      mimeType: req.file.mimetype || "application/octet-stream",
      originalName: req.file.originalname || req.file.filename,
    });
    if (!up.ok) {
      await saveFileToGridFs("client_files", `${client.id}/${req.file.filename}`, req.file.path, {
        clientId: client.id,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype || "",
      });
    }
    await ClientFile.create({
      clientId: client.id,
      folder: "05 Monthly Calendars",
      originalName: req.file.originalname,
      storedName: req.file.filename,
      filePath: req.file.path,
      mimeType: req.file.mimetype || "",
      fileExt: parsed.fileExt,
      sizeBytes: req.file.size,
      extractedText: parsed.extractedText,
      structuredJson: parsed.structuredJson,
      rowCount: parsed.rowCount,
      cloudinaryUrl: up.ok ? up.secureUrl : "",
      cloudinaryPublicId: up.ok ? up.publicId : "",
      cloudinaryResourceType: up.ok ? up.resourceType : "",
    });

    const result = await importSheetPosts(client, req.file.path, req.body?.timezone || "Asia/Kolkata");
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

clientsRouter.post("/:id/files/:fileId/apply-calendar", async (req, res, next) => {
  try {
    const client = await Client.findOne({ id: req.params.id }).lean();
    if (!client) return res.status(404).json({ error: "Client not found" });
    const row = await ClientFile.findOne({ _id: req.params.fileId, clientId: client.id }).lean();
    if (!row) return res.status(404).json({ error: "File not found" });
    const targetPath =
      row.filePath && fs.existsSync(row.filePath)
        ? row.filePath
        : path.join(UPLOADS_ROOT, client.id, row.storedName);
    let exists = await ensureFileOnDiskFromGridFs("client_files", `${client.id}/${row.storedName}`, targetPath);
    if (!exists && row.cloudinaryUrl) {
      const dl = await fetch(row.cloudinaryUrl).catch(() => null);
      if (dl && dl.ok) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.writeFileSync(targetPath, Buffer.from(await dl.arrayBuffer()));
        exists = true;
      }
    }
    if (!exists) return res.status(404).json({ error: "File not found" });
    const result = await importSheetPosts(client, targetPath, req.body?.timezone || "Asia/Kolkata");
    res.status(201).json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

clientsRouter.get("/:id/files/:fileId/download", async (req, res, next) => {
  try {
    const row = await ClientFile.findOne({ _id: req.params.fileId, clientId: req.params.id }).lean();
    if (!row) {
      return res.status(404).json({ error: "File not found" });
    }
    const targetPath =
      row.filePath && fs.existsSync(row.filePath)
        ? row.filePath
        : path.join(UPLOADS_ROOT, req.params.id, row.storedName);
    const exists = await ensureFileOnDiskFromGridFs("client_files", `${req.params.id}/${row.storedName}`, targetPath);
    if (!exists) {
      if (row.cloudinaryUrl) {
        return res.redirect(row.cloudinaryUrl);
      }
      return res.status(404).json({ error: "File not found" });
    }
    if (req.query.inline === "1") {
      if (row.mimeType) res.type(row.mimeType);
      return res.sendFile(path.resolve(targetPath));
    }
    res.download(targetPath, row.originalName);
  } catch (err) {
    next(err);
  }
});

clientsRouter.delete("/:id/files/:fileId", async (req, res, next) => {
  try {
    const row = await ClientFile.findOne({ _id: req.params.fileId, clientId: req.params.id });
    if (!row) return res.status(404).json({ error: "File not found" });

    if (row.filePath && fs.existsSync(row.filePath)) {
      fs.unlinkSync(row.filePath);
    }
    if (row.cloudinaryPublicId) {
      await deleteFromCloudinary(row.cloudinaryPublicId, row.cloudinaryResourceType || "image");
    }
    await deleteGridFsFiles("client_files", { filename: `${req.params.id}/${row.storedName}` });
    await ClientFile.deleteOne({ _id: row._id });
    res.json({ deleted: true, id: req.params.fileId });
  } catch (err) {
    next(err);
  }
});
