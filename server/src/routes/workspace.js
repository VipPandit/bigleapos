import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import {
  AiRun,
  AuditLog,
  AutomationLog,
  Client,
  ClientFile,
  LearningSuggestion,
  MonthlyStrategy,
  Post,
  PublishingLog,
  ReelPlan,
  ResearchReport,
  Setting,
  Task,
  TaskReminder,
  TeamMember,
  User,
  UserNotification,
  Workflow,
} from "../models/index.js";
import { encryptJson, decryptJson, maskCredentialsObject } from "../utils/crypto.js";
import {
  GENERATED_IMAGES_DIR,
  getOrchestrationConfig,
  runGrokResearch,
  runOpenAIGenerate,
  runClaudeReview,
  runClaudeContentCalendar,
  runChatGPTImageGenerate,
  runEditExistingPostImage,
  runCarouselImagesGenerate,
  runReelVideoGenerate,
  runStandaloneImageGenerate,
  runReelPlanGenerate,
  runGrokApprove,
  runFullCalendarPipeline,
  runApproveCalendarAndGenerate,
  runKnowledgeAsk,
  runStructuredResearch,
  runMonthlyStrategy,
  runLearningSuggest,
  runImportAiProjectProfile,
} from "../services/aiAgents.js";
import { toUtcIso } from "../seed.js";
import { getSchedulerStatus } from "../services/scheduler.js";
import { formatPost } from "./posts.js";
import { isAdminUser, canAccessClient, requireAdmin } from "../middleware/auth.js";
import { getAiJob, runWithAiProgress } from "../services/aiProgress.js";
import { createAndPushNotifications, resolveAssigneeUser } from "../services/realtime.js";
import {
  ensureCloudinaryMigratedInBackground,
  getCloudinaryConfig,
  getCloudinaryUsage,
  getGridFsStorageSummary,
  getLastMigrationStatus,
  getMongoStorageBreakdown,
} from "../services/cloudinaryStorage.js";
import { inferSmtpHostFromEmail, resolveSmtpConfig, sendSmtpTestEmail } from "../services/notifications.js";

export const workspaceRouter = Router();

function canAccessTask(user, task) {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  if (task.assignedUserId && String(task.assignedUserId) === String(user.id)) return true;
  if (task.createdById && String(task.createdById) === String(user.id)) return true;
  if (task.clientId && canAccessClient(user, task.clientId)) return true;
  const firstName = (user.name || "").split(/\s+/)[0]?.toLowerCase() || "";
  const assignee = (task.assignee || "").toLowerCase();
  return Boolean(firstName && (assignee === user.name.toLowerCase() || assignee.startsWith(firstName)));
}

export function formatTask(t) {
  const stage = t.stage || (t.status === "completed" ? "done" : t.status === "in-progress" ? "in-progress" : "todo");
  return {
    id: t.id,
    title: t.title,
    description: t.description || "",
    client: t.client,
    clientId: t.clientId,
    client_id: t.clientId,
    postId: t.postId,
    post_id: t.postId,
    assignee: t.assignee,
    assignedUserId: t.assignedUserId || "",
    createdById: t.createdById || "",
    createdByName: t.createdByName || "",
    priority: t.priority,
    due: t.due,
    startDate: t.startDate || "",
    status: t.status,
    stage,
    estimatedHours: Number(t.estimatedHours) || 0,
    loggedHours: Number(t.loggedHours) || 0,
    labels: t.labels || [],
    milestoneId: t.milestoneId || "",
    subtasks: t.subtasks || [],
    comments: t.comments || [],
    createdAt: t.createdAt,
  };
}

workspaceRouter.get("/dashboard", async (req, res, next) => {
  try {
    const [allClientsRaw, allPostsRaw, tasksRaw, grokRuns, chatgptRuns, claudeRuns, scheduler] = await Promise.all([
      Client.find().sort({ pilot: -1, name: 1 }).lean(),
      Post.find().sort({ updatedAt: -1 }).lean(),
      Task.find().lean(),
      AiRun.countDocuments({ agent: "grok" }),
      AiRun.countDocuments({ agent: "chatgpt" }),
      AiRun.countDocuments({ agent: "claude" }),
      getSchedulerStatus(),
    ]);

    const visibleClientsRaw = isAdminUser(req.user)
      ? allClientsRaw
      : allClientsRaw.filter((c) => canAccessClient(req.user, c.id));

    const allPosts = allPostsRaw.filter((p) => canAccessClient(req.user, p.clientId));
    const tasks = tasksRaw.filter((t) => canAccessTask(req.user, t));

    const published = allPosts.filter((p) => p.status === "published").length;
    const scheduled = allPosts.filter((p) => p.status === "scheduled").length;
    const pendingClientApprovals = allPosts.filter((p) => p.status === "client-approval").length;
    const inProduction = allPosts.filter((p) =>
      ["draft", "ai-review", "in-production", "revision", "internal-approval"].includes(p.status)
    ).length;
    const failed = allPosts.filter((p) => p.status === "failed").length;

    const todayStr = new Date().toISOString().slice(0, 10);
    const scheduledToday = allPosts.filter((p) => p.status === "scheduled" && p.scheduledDate === todayStr).length;
    const tasksToday = tasks.filter((t) => t.status !== "completed" && t.due === "Today").length;
    const overdueTasks = tasks.filter((t) => t.status !== "completed" && t.priority === "high").length;

    const clients = visibleClientsRaw.map((c) => ({
      id: c.id,
      name: c.name,
      logo: c.logo,
      industry: c.industry,
      platforms: c.platforms || [],
      progress: c.progress,
      postsThisMonth: c.postsThisMonth,
      status: c.status,
      pilot: Boolean(c.pilot),
      color: c.color,
      publishingPaused: Boolean(c.publishingPaused),
    }));

    res.json({
      stats: {
        activeClients: clients.length,
        contentThisMonth: allPosts.length,
        published,
        pendingClientApprovals,
        inProduction,
        approvedScheduled: scheduled,
        failed,
        overdueTasks,
        tasksToday,
        scheduledToday,
      },
      clients,
      recentPosts: allPosts.slice(0, 8).map(formatPost),
      aiStats: {
        grokRuns: grokRuns + 48,
        chatgptRuns: chatgptRuns + 320,
        claudeRuns: claudeRuns + 280,
      },
      scheduler,
    });
  } catch (err) {
    next(err);
  }
});

// Tasks
workspaceRouter.get("/tasks", async (req, res, next) => {
  try {
    const [rows, teamRaw] = await Promise.all([
      Task.find().sort({ createdAt: -1 }).lean(),
      TeamMember.find().sort({ id: 1 }).lean(),
    ]);
    const tasks = rows.filter((t) => canAccessTask(req.user, t)).map(formatTask);
    const team = teamRaw.map((m) => ({
      id: String(m._id),
      name: m.name,
      role: m.role,
      avatar: m.avatar,
      clients: m.clients || [],
      tasks: m.tasksCount,
      email: m.email,
    }));
    res.json({ tasks, teamMembers: team });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/tasks", async (req, res, next) => {
  try {
    const {
      title,
      client = "CRM Masters",
      clientId = "crm",
      assignee = req.user?.name || "Priya S.",
      assignedUserId = "",
      priority = "medium",
      due = "Today",
    } = req.body || {};
    if (!title) return res.status(400).json({ error: "Task title is required" });
    if (clientId && !canAccessClient(req.user, clientId)) {
      return res.status(403).json({ error: "Cannot create task for an unassigned project" });
    }
    const matchedUser = await resolveAssigneeUser({ assignedUserId, assignee });
    const id = `T-${Date.now().toString().slice(-4)}`;
    const created = await Task.create({
      id,
      title,
      client,
      clientId,
      assignee: matchedUser?.name || assignee,
      assignedUserId: matchedUser ? String(matchedUser._id) : String(assignedUserId || ""),
      createdById: String(req.user?.id || ""),
      createdByName: req.user?.name || "Team",
      priority,
      due,
      status: "pending",
    });

    if (matchedUser) {
      await createAndPushNotifications({
        recipientUsers: [matchedUser],
        actor: req.user,
        type: "task_assigned",
        title: `Task Assigned: ${created.title}`,
        message: `${req.user?.name || "Team"} assigned you "${created.title}" (${created.client} • Due: ${created.due})`,
        clientId: created.clientId,
        projectName: created.client,
        taskId: created.id,
      });
    }

    res.status(201).json({ task: formatTask(created) });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.patch("/tasks/:id", async (req, res, next) => {
  try {
    const existing = await Task.findOne({ id: req.params.id });
    if (!existing) return res.status(404).json({ error: "Task not found" });
    if (!canAccessTask(req.user, existing)) {
      return res.status(403).json({ error: "Access denied for this task" });
    }
    const prevAssignedId = String(existing.assignedUserId || "");
    const prevAssignee = String(existing.assignee || "").trim().toLowerCase();
    const {
      title = existing.title,
      client = existing.client,
      clientId = existing.clientId,
      due = existing.due,
      status = existing.status,
      priority = existing.priority,
      assignee = existing.assignee,
      assignedUserId = existing.assignedUserId,
      stage,
    } = req.body || {};
    existing.title = title;
    existing.client = client;
    existing.clientId = clientId;
    existing.due = due;
    if (stage) {
      existing.stage = stage;
      existing.status = stage === "done" ? "completed" : "pending";
    } else {
      existing.status = status;
      if (status === "completed") existing.stage = "done";
      else if (existing.stage === "done") existing.stage = "todo";
    }
    existing.priority = priority;
    const matchedUser = await resolveAssigneeUser({ assignedUserId, assignee });
    existing.assignee = matchedUser?.name || assignee;
    existing.assignedUserId = matchedUser ? String(matchedUser._id) : String(assignedUserId || "");
    await existing.save();

    const changedAssignee =
      (existing.assignedUserId && existing.assignedUserId !== prevAssignedId) ||
      (existing.assignee && existing.assignee.trim().toLowerCase() !== prevAssignee);
    if (changedAssignee && matchedUser) {
      await createAndPushNotifications({
        recipientUsers: [matchedUser],
        actor: req.user,
        type: "task_assigned",
        title: `Task Assigned: ${existing.title}`,
        message: `${req.user?.name || "Team"} assigned you "${existing.title}" (${existing.client} • Due: ${existing.due})`,
        clientId: existing.clientId,
        projectName: existing.client,
        taskId: existing.id,
      });
    }

    res.json({ task: formatTask(existing) });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.delete("/tasks/:id", async (req, res, next) => {
  try {
    const existing = await Task.findOne({ id: req.params.id }).lean();
    if (!existing) return res.status(404).json({ error: "Task not found" });
    if (!canAccessTask(req.user, existing)) {
      return res.status(403).json({ error: "Access denied for this task" });
    }
    await Task.deleteOne({ id: req.params.id });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Team Members
workspaceRouter.get("/team", async (_req, res, next) => {
  try {
    const teamRaw = await TeamMember.find().sort({ createdAt: 1 }).lean();
    res.json({
      teamMembers: teamRaw.map((m) => ({
        id: String(m._id),
        name: m.name,
        role: m.role,
        avatar: m.avatar,
        clients: m.clients || [],
        tasks: m.tasksCount,
        email: m.email,
      })),
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/team", requireAdmin, async (req, res, next) => {
  try {
    const { name, role = "Social Media Executive", clients = ["All"], email = "" } = req.body || {};
    if (!name) return res.status(400).json({ error: "Name is required" });
    const avatar = name.split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2) || "TM";
    const created = await TeamMember.create({ name, role, avatar, clients, tasksCount: 0, email });
    res.status(201).json({
      member: {
        id: String(created._id),
        name: created.name,
        role: created.role,
        avatar: created.avatar,
        clients: created.clients,
        tasks: created.tasksCount,
        email: created.email,
      },
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.patch("/team/:id", requireAdmin, async (req, res, next) => {
  try {
    const existing = await TeamMember.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Team member not found" });
    const {
      name = existing.name,
      role = existing.role,
      clients = existing.clients,
      email = existing.email,
    } = req.body || {};
    existing.name = name;
    existing.role = role;
    existing.avatar = name.split(/\s+/).map((w) => w[0]).join("").toUpperCase().slice(0, 2) || existing.avatar;
    existing.clients = clients;
    existing.email = email;
    await existing.save();
    res.json({
      member: {
        id: String(existing._id),
        name: existing.name,
        role: existing.role,
        avatar: existing.avatar,
        clients: existing.clients,
        tasks: existing.tasksCount,
        email: existing.email,
      },
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.delete("/team/:id", requireAdmin, async (req, res, next) => {
  try {
    const info = await TeamMember.deleteOne({ _id: req.params.id });
    if (info.deletedCount === 0) return res.status(404).json({ error: "Team member not found" });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Workflows
workspaceRouter.get("/workflows", async (_req, res, next) => {
  try {
    const rows = await Workflow.find().sort({ id: 1 }).lean();
    res.json({
      workflows: rows.map((w) => ({
        id: w.id,
        name: w.name,
        trigger: w.trigger,
        status: w.status,
        runs: w.runs,
        lastRun: w.lastRun,
      })),
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/workflows", requireAdmin, async (req, res, next) => {
  try {
    const { name, trigger = "Manual / API", status = "active" } = req.body || {};
    if (!name) return res.status(400).json({ error: "Workflow name is required" });
    const count = (await Workflow.countDocuments()) + 1;
    const id = `WF-${String(count).padStart(2, "0")}-${Date.now().toString().slice(-2)}`;
    const created = await Workflow.create({ id, name, trigger, status, runs: 0, lastRun: "Never" });
    res.status(201).json({
      workflow: {
        id: created.id,
        name: created.name,
        trigger: created.trigger,
        status: created.status,
        runs: created.runs,
        lastRun: created.lastRun,
      },
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/workflows/:id/run", async (req, res, next) => {
  try {
    const wf = await Workflow.findOne({ id: req.params.id });
    if (!wf) return res.status(404).json({ error: "Workflow not found" });
    wf.runs += 1;
    wf.lastRun = "Just now";
    await wf.save();
    await AutomationLog.create({ workflowId: wf.id, status: "success", message: `Manually triggered ${wf.name}` });
    res.json({
      workflow: {
        id: wf.id,
        name: wf.name,
        trigger: wf.trigger,
        status: wf.status,
        runs: wf.runs,
        lastRun: wf.lastRun,
      },
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.patch("/workflows/:id", requireAdmin, async (req, res, next) => {
  try {
    const wf = await Workflow.findOne({ id: req.params.id });
    if (!wf) return res.status(404).json({ error: "Workflow not found" });
    wf.name = req.body?.name ?? wf.name;
    wf.trigger = req.body?.trigger ?? wf.trigger;
    wf.status =
      req.body?.status ??
      (Object.keys(req.body || {}).length === 0 ? (wf.status === "active" ? "paused" : "active") : wf.status);
    await wf.save();
    res.json({
      workflow: {
        id: wf.id,
        name: wf.name,
        trigger: wf.trigger,
        status: wf.status,
        runs: wf.runs,
        lastRun: wf.lastRun,
      },
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.delete("/workflows/:id", requireAdmin, async (req, res, next) => {
  try {
    const info = await Workflow.deleteOne({ id: req.params.id });
    if (info.deletedCount === 0) return res.status(404).json({ error: "Workflow not found" });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// AI Agents & Assignees
workspaceRouter.get("/ai/runs", async (_req, res, next) => {
  try {
    const runs = await AiRun.find().sort({ createdAt: -1 }).limit(30).lean();
    res.json({ runs });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.get("/assignees", async (_req, res, next) => {
  try {
    const users = await User.find({ isActive: true }).sort({ createdAt: 1 }).lean();
    res.json({
      assignees: users.map((u) => ({
        id: String(u._id),
        name: u.name,
        email: u.email,
        role: u.role,
        jobTitle: u.jobTitle,
        assignedClients: u.assignedClients || [],
      })),
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.get("/ai/progress/:jobId", (req, res) => {
  const job = getAiJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Progress job not found" });
  res.json(job);
});

workspaceRouter.post("/ai/research", async (req, res) => {
  try {
    const result = await runWithAiProgress(req, { label: "AI Trend Research", totalSteps: 2 }, () =>
      runGrokResearch(req.body || {})
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/generate", async (req, res) => {
  try {
    const result = await runWithAiProgress(
      req,
      { label: `Generate ${req.body?.platform || "Social"} Post Copy`, totalSteps: 2 },
      () => runOpenAIGenerate(req.body || {})
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/review/:postId", async (req, res) => {
  try {
    const post = await Post.findOne({ id: req.params.postId }).select("clientId").lean();
    if (post && !canAccessClient(req.user, post.clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const result = await runWithAiProgress(req, { label: `AI QC Review (${req.params.postId})`, totalSteps: 2 }, () =>
      runClaudeReview({ postId: req.params.postId })
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/calendar", async (req, res) => {
  try {
    const { clientId, count = 3 } = req.body || {};
    if (!canAccessClient(req.user, clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const result = await runWithAiProgress(req, { label: `Generate ${count} Calendar Posts`, totalSteps: 2 }, () =>
      runClaudeContentCalendar(req.body || {})
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/image/:postId", async (req, res) => {
  try {
    const post = await Post.findOne({ id: req.params.postId }).select("clientId").lean();
    if (post && !canAccessClient(req.user, post.clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const result = await runWithAiProgress(
      req,
      { label: `Generate AI Image (${req.params.postId})`, totalSteps: 3 },
      () =>
        runChatGPTImageGenerate({
          postId: req.params.postId,
          promptOverride: req.body?.promptOverride || "",
          extraPrompt: req.body?.extraPrompt || "",
          imageStyle: req.body?.imageStyle || "",
          imageDos: req.body?.imageDos || "",
          imageDonts: req.body?.imageDonts || "",
          logoVariant: req.body?.logoVariant || "auto",
          slideNumber: req.body?.slideNumber || null,
        })
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/carousel-images/:postId", async (req, res) => {
  try {
    const post = await Post.findOne({ id: req.params.postId }).select("clientId carouselSlideCount").lean();
    if (post && !canAccessClient(req.user, post.clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const count = Math.min(10, Math.max(2, Number(req.body?.slideCount || post?.carouselSlideCount || 5)));
    const result = await runWithAiProgress(
      req,
      { label: `Generate ${count} Carousel Slides (${req.params.postId})`, totalSteps: count },
      () =>
        runCarouselImagesGenerate({
          postId: req.params.postId,
          slideCount: count,
          imageStyle: req.body?.imageStyle || "",
          imageDos: req.body?.imageDos || "",
          imageDonts: req.body?.imageDonts || "",
          logoVariant: req.body?.logoVariant || "auto",
        })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/video/:postId", async (req, res) => {
  try {
    const post = await Post.findOne({ id: req.params.postId }).select("clientId").lean();
    if (post && !canAccessClient(req.user, post.clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const scenes = Math.min(5, Math.max(2, Number(req.body?.sceneCount) || 3));
    const result = await runWithAiProgress(
      req,
      { label: `Create Reel Video (${req.params.postId})`, totalSteps: scenes + 1 },
      () =>
        runReelVideoGenerate({
          postId: req.params.postId,
          duration: req.body?.duration || "30s",
          tone: req.body?.tone || "Dynamic & Engaging",
          sceneCount: scenes,
          videoStyle: req.body?.videoStyle || "",
          imageDos: req.body?.imageDos || "",
          imageDonts: req.body?.imageDonts || "",
          logoVariant: req.body?.logoVariant || "auto",
          extraPrompt: req.body?.extraPrompt || "",
        })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/image/:postId/edit", async (req, res) => {
  try {
    const post = await Post.findOne({ id: req.params.postId }).select("clientId").lean();
    if (post && !canAccessClient(req.user, post.clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const result = await runWithAiProgress(
      req,
      { label: `Edit Existing Image (${req.params.postId})`, totalSteps: 3 },
      () =>
        runEditExistingPostImage({
          postId: req.params.postId,
          editPrompt: req.body?.editPrompt || "",
          imageDos: req.body?.imageDos || "",
          imageDonts: req.body?.imageDonts || "",
          logoVariant: req.body?.logoVariant || "auto",
          slideNumber: req.body?.slideNumber || null,
        })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/grok-approve/:postId", async (req, res) => {
  try {
    const post = await Post.findOne({ id: req.params.postId }).select("clientId").lean();
    if (post && !canAccessClient(req.user, post.clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const result = await runWithAiProgress(
      req,
      { label: `AI Final Approval (${req.params.postId})`, totalSteps: 2 },
      () => runGrokApprove({ postId: req.params.postId })
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/calendar-pipeline", async (req, res) => {
  try {
    const { clientId, count = 3, generateImages = true, autoGrokApprove = true } = req.body || {};
    if (!canAccessClient(req.user, clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const origin = `${req.protocol}://${req.get("host")}`;
    const estimatedSteps = 1 + (generateImages ? Number(count) || 3 : 0) + (autoGrokApprove ? Number(count) || 3 : 0);
    const result = await runWithAiProgress(
      req,
      { label: `AI Calendar Pipeline (${count} posts)`, totalSteps: estimatedSteps },
      () =>
        runFullCalendarPipeline({
          ...(req.body || {}),
          baseUrl: process.env.PUBLIC_BASE_URL || origin,
        })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/calendar-approve-and-generate", async (req, res) => {
  try {
    const {
      clientId,
      postIds = [],
      polishCaptions = true,
      generateImages = true,
      autoSchedule = false,
      titleMaxWords = 0,
      captionMaxWords = 0,
      hashtagCount = null,
      imageStyle = "",
      imageDos = "",
      imageDonts = "",
      logoVariant = "auto",
    } = req.body || {};
    if (!canAccessClient(req.user, clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const result = await runWithAiProgress(
      req,
      {
        label: generateImages ? "Generate Images + Final Posts" : "Generate Posts (Title, Description & #Hashtags)",
        totalSteps: Math.max(2, (postIds.length || 2) * (generateImages ? 2 : 1)),
      },
      () =>
        runApproveCalendarAndGenerate({
          clientId,
          postIds,
          polishCaptions,
          generateImages,
          autoSchedule,
          titleMaxWords,
          captionMaxWords,
          hashtagCount,
          imageStyle,
          imageDos,
          imageDonts,
          logoVariant,
          userName: req.user?.name || "Team",
        })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// Cliq Bot command processor backed by MongoDB
workspaceRouter.post("/cliq/command", async (req, res, next) => {
  try {
    const raw = (req.body?.command || "").trim();
    const lower = raw.toLowerCase();

    if (lower === "/today" || lower === "/briefing") {
      const tasksToday = (await Task.find({ status: { $ne: "completed" } }).lean()).filter((t) => canAccessTask(req.user, t));
      const allPosts = (await Post.find().lean()).filter((p) => canAccessClient(req.user, p.clientId));
      return res.json({
        type: "briefing",
        data: {
          greeting: "Good morning, team!",
          tasksToday: tasksToday.length,
          pendingApprovals: allPosts.filter((p) => p.status === "client-approval").length,
          scheduledPosts: allPosts.filter((p) => p.status === "scheduled").length,
          overdueTasks: tasksToday.filter((t) => t.priority === "high").length,
          priorities: tasksToday.slice(0, 3).map((t) => t.title),
        },
      });
    }

    if (lower === "/pending") {
      const pending = (await Post.find({ status: "client-approval" }).lean())
        .filter((p) => canAccessClient(req.user, p.clientId))
        .map(formatPost);
      return res.json({ type: "pending", data: pending });
    }

    if (lower === "/overdue") {
      const overdue = (await Task.find({ status: { $ne: "completed" }, priority: "high" }).lean()).filter((t) =>
        canAccessTask(req.user, t)
      );
      const lines = overdue.map((t) => `• ${t.title} (${t.assignee})`).join("\n") || "No overdue high-priority tasks.";
      return res.json({
        type: "text",
        content: `🚨 **${overdue.length} high-priority tasks**:\n${lines}`,
      });
    }

    if (lower === "/publishing") {
      const allPosts = (await Post.find().lean()).filter((p) => canAccessClient(req.user, p.clientId));
      const pub = allPosts.filter((p) => p.status === "published").length;
      const sched = allPosts.filter((p) => p.status === "scheduled").length;
      const fail = allPosts.filter((p) => p.status === "failed");
      const failLines = fail.map((f) => `• ${f.id} (${f.clientName} ${f.platform}): ${f.errorMessage}`).join("\n");
      return res.json({
        type: "text",
        content: `📅 Publishing status:\n• Published: ${pub}\n• Scheduled: ${sched}\n• Failed: ${fail.length}${failLines ? "\n" + failLines : ""}`,
      });
    }

    if (lower.startsWith("/client")) {
      const query = raw.replace(/^\/client\s*/i, "").trim().toLowerCase();
      const allClients = (await Client.find().lean()).filter((c) => canAccessClient(req.user, c.id));
      const client =
        allClients.find((c) => c.id.toLowerCase() === query || c.name.toLowerCase().includes(query)) || allClients[0];
      if (!client) return res.json({ type: "text", content: "No assigned projects found." });
      const clientPosts = await Post.countDocuments({ clientId: client.id });
      return res.json({
        type: "status",
        data: {
          client: client.name,
          progress: client.progress,
          posts: clientPosts || client.postsThisMonth,
          paused: Boolean(client.publishingPaused),
        },
      });
    }

    if (lower.startsWith("/pause")) {
      const query = raw.replace(/^\/pause\s*/i, "").trim().toLowerCase();
      const allClients = (await Client.find().lean()).filter((c) => canAccessClient(req.user, c.id));
      const clientDoc = allClients.find((c) => c.id.toLowerCase() === query || c.name.toLowerCase().includes(query));
      if (!clientDoc) return res.json({ type: "text", content: "Specify a valid assigned client, e.g. `/pause CRM`." });
      const next = !clientDoc.publishingPaused;
      await Client.updateOne({ id: clientDoc.id }, { $set: { publishingPaused: next } });
      return res.json({
        type: "text",
        content: next
          ? `⏸️ Emergency publishing pause ENABLED for **${clientDoc.name}**.`
          : `▶️ Publishing RESUMED for **${clientDoc.name}**.`,
      });
    }

    if (lower.startsWith("/trends")) {
      const query = raw.replace(/^\/trends\s*/i, "").trim().toLowerCase();
      const allClients = (await Client.find().lean()).filter((c) => canAccessClient(req.user, c.id));
      const client =
        allClients.find((c) => c.id.toLowerCase() === query || c.name.toLowerCase().includes(query)) || allClients[0];
      if (!client) return res.json({ type: "text", content: "No assigned project found." });
      const result = await runGrokResearch({ clientId: client.id, topic: "Daily trend briefing" });
      return res.json({ type: "text", content: result.output });
    }

    if (lower === "/help") {
      return res.json({
        type: "help",
        data: [
          { cmd: "/today", desc: "Today's tasks and deadlines" },
          { cmd: "/pending", desc: "Pending client approvals" },
          { cmd: "/client CRM", desc: "Client-specific project status" },
          { cmd: "/trends CRM", desc: "Run Grok research digest" },
          { cmd: "/overdue", desc: "High-priority / overdue tasks" },
          { cmd: "/publishing", desc: "Scheduled, published and failed posts" },
          { cmd: "/pause CRM", desc: "Toggle emergency publishing pause" },
        ],
      });
    }

    return res.json({
      type: "text",
      content: "Unknown command. Try `/today`, `/pending`, `/publishing`, `/client CRM`, `/trends CRM`, or `/help`.",
    });
  } catch (err) {
    next(err);
  }
});

// Settings (Admin / Super Admin only)
workspaceRouter.get("/settings", requireAdmin, async (_req, res, next) => {
  try {
    const [agencyRow, keysRow] = await Promise.all([
      Setting.findOne({ key: "agency_config" }).lean(),
      Setting.findOne({ key: "api_keys" }).lean(),
    ]);
    const agencyConfig = agencyRow ? decryptJson(agencyRow.valueEncrypted) : {};
    const rawKeys = keysRow ? decryptJson(keysRow.valueEncrypted) : {};

    const [cloudinaryCfg, smtpCfg] = await Promise.all([
      getCloudinaryConfig(),
      resolveSmtpConfig(),
    ]);
    res.json({
      agencyConfig,
      apiKeysMasked: maskCredentialsObject(rawKeys),
      configuredFlags: {
        openai: Boolean(rawKeys.openaiApiKey),
        claude: Boolean(rawKeys.anthropicApiKey),
        grok: Boolean(rawKeys.xaiGrokApiKey),
        whatsapp: Boolean(rawKeys.whatsappToken && rawKeys.whatsappPhoneId),
        smtp: Boolean(smtpCfg.configured),
        brevo: Boolean(smtpCfg.brevoApiKey),
        resend: Boolean(smtpCfg.resendApiKey),
        cloudinary: Boolean(cloudinaryCfg.configured),
      },
      smtpStatus: {
        configured: Boolean(smtpCfg.configured),
        httpsProvider: smtpCfg.httpsProvider || "",
        smtpConfigured: Boolean(smtpCfg.smtpConfigured),
        source: smtpCfg.source || "none",
        missing: smtpCfg.missing || [],
        host: smtpCfg.host || "",
        port: String(smtpCfg.port || 587),
        user: smtpCfg.user || "",
      },
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.put("/settings/agency", requireAdmin, async (req, res, next) => {
  try {
    const row = await Setting.findOne({ key: "agency_config" }).lean();
    const prev = row ? decryptJson(row.valueEncrypted) : {};
    const nextCfg = { ...prev, ...(req.body || {}) };
    await Setting.updateOne(
      { key: "agency_config" },
      { $set: { valueEncrypted: encryptJson(nextCfg), isSecret: false } },
      { upsert: true }
    );
    res.json({ ok: true, agencyConfig: nextCfg });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.put("/settings/keys", requireAdmin, async (req, res, next) => {
  try {
    const row = await Setting.findOne({ key: "api_keys" }).lean();
    const prev = row ? decryptJson(row.valueEncrypted) : {};
    const nextKeys = { ...prev };
    for (const [k, v] of Object.entries(req.body || {})) {
      if ((typeof v === "string" || typeof v === "number") && !String(v).includes("••••")) {
        const trimmed = String(v).trim();
        if (trimmed !== "") {
          nextKeys[k] = trimmed;
        }
      }
    }
    if (!nextKeys.smtpHost && nextKeys.smtpUser) {
      const inferred = inferSmtpHostFromEmail(nextKeys.smtpUser);
      if (inferred) nextKeys.smtpHost = inferred;
    }
    if (!nextKeys.smtpPort && nextKeys.smtpUser) {
      nextKeys.smtpPort = "587";
    }
    await Setting.updateOne(
      { key: "api_keys" },
      { $set: { valueEncrypted: encryptJson(nextKeys), isSecret: true } },
      { upsert: true }
    );

    const [cfg, smtpCfg] = await Promise.all([getCloudinaryConfig(), resolveSmtpConfig()]);
    let migrationStarted = false;
    if (cfg.configured) {
      migrationStarted = true;
      void ensureCloudinaryMigratedInBackground({ reason: "keys_saved" });
    }

    res.json({
      ok: true,
      apiKeysMasked: maskCredentialsObject(nextKeys),
      migrationStarted,
      smtpStatus: {
        configured: Boolean(smtpCfg.configured),
        httpsProvider: smtpCfg.httpsProvider || "",
        source: smtpCfg.source || "none",
        missing: smtpCfg.missing || [],
      },
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/settings/test-smtp", requireAdmin, async (req, res, next) => {
  try {
    const body = req.body || {};
    const toEmail = String(body.toEmail || body.smtpUser || req.user?.email || "").trim();
    const overrides = {
      brevoApiKey: typeof body.brevoApiKey === "string" ? body.brevoApiKey : "",
      resendApiKey: typeof body.resendApiKey === "string" ? body.resendApiKey : "",
      smtpHost: typeof body.smtpHost === "string" ? body.smtpHost : "",
      smtpPort: typeof body.smtpPort === "string" || typeof body.smtpPort === "number" ? String(body.smtpPort) : "",
      smtpUser: typeof body.smtpUser === "string" ? body.smtpUser : "",
      smtpPass: typeof body.smtpPass === "string" ? body.smtpPass : "",
      smtpFrom: typeof body.smtpFrom === "string" ? body.smtpFrom : "",
    };
    const result = await sendSmtpTestEmail({ toEmail, overrides });

    // Auto-save working email credentials entered in the form so Forgot Password works immediately
    const hasUnsavedInputs =
      (overrides.brevoApiKey && !overrides.brevoApiKey.includes("••••")) ||
      (overrides.resendApiKey && !overrides.resendApiKey.includes("••••")) ||
      (overrides.smtpHost && !overrides.smtpHost.includes("••••")) ||
      (overrides.smtpUser && !overrides.smtpUser.includes("••••")) ||
      (overrides.smtpPass && !overrides.smtpPass.includes("••••"));
    if (hasUnsavedInputs && result.resolvedConfig?.configured) {
      const row = await Setting.findOne({ key: "api_keys" }).lean();
      const prev = row ? decryptJson(row.valueEncrypted) : {};
      const nextKeys = { ...prev };
      if (result.resolvedConfig.brevoApiKey) nextKeys.brevoApiKey = result.resolvedConfig.brevoApiKey;
      if (result.resolvedConfig.resendApiKey) nextKeys.resendApiKey = result.resolvedConfig.resendApiKey;
      if (result.resolvedConfig.host) nextKeys.smtpHost = result.resolvedConfig.host;
      if (result.resolvedConfig.port) nextKeys.smtpPort = String(result.resolvedConfig.port);
      if (result.resolvedConfig.user) nextKeys.smtpUser = result.resolvedConfig.user;
      if (result.resolvedConfig.pass) nextKeys.smtpPass = result.resolvedConfig.pass;
      if (result.resolvedConfig.from) nextKeys.smtpFrom = result.resolvedConfig.from;
      await Setting.updateOne(
        { key: "api_keys" },
        { $set: { valueEncrypted: encryptJson(nextKeys), isSecret: true } },
        { upsert: true }
      );
    }

    res.json({ ok: true, provider: result.provider, recipient: result.recipient, saved: true });
  } catch (err) {
    next(err);
  }
});

// Standalone AI Image Studio (for Media Library / Creatives)
workspaceRouter.post("/ai/generate-image", async (req, res, next) => {
  try {
    const { clientId, prompt, platform = "Instagram", title = "" } = req.body || {};
    if (!clientId || !prompt) return res.status(400).json({ error: "clientId and prompt are required" });
    if (!canAccessClient(req.user, clientId)) return res.status(403).json({ error: "Access denied for this project" });
    const result = await runWithAiProgress(req, { label: `Generate ${platform} AI Image`, totalSteps: 3 }, () =>
      runStandaloneImageGenerate({ clientId, prompt, platform, title })
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Reel Planner (Ideas, Scripts, Hooks, Scenes & Voiceovers)
workspaceRouter.get("/reels", async (req, res, next) => {
  try {
    const { clientId } = req.query;
    const rows = await ReelPlan.find(clientId ? { clientId: String(clientId) } : {}).sort({ createdAt: -1 }).lean();
    const visible = rows.filter((r) => canAccessClient(req.user, r.clientId));
    res.json({ reels: visible });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/reels/generate", async (req, res, next) => {
  try {
    const { clientId, topic, platform, duration, tone, scheduledDate } = req.body || {};
    if (!clientId || !topic) return res.status(400).json({ error: "clientId and topic are required" });
    if (!canAccessClient(req.user, clientId)) return res.status(403).json({ error: "Access denied for this project" });
    const result = await runWithAiProgress(req, { label: `Generate AI Reel Script (${topic.slice(0, 30)})`, totalSteps: 2 }, () =>
      runReelPlanGenerate({
        clientId,
        topic,
        platform,
        duration,
        tone,
        scheduledDate,
        assignee: req.user?.name || "Team",
      })
    );
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/reels", async (req, res, next) => {
  try {
    const body = req.body || {};
    if (!body.clientId || !body.title) return res.status(400).json({ error: "clientId and title are required" });
    if (!canAccessClient(req.user, body.clientId)) return res.status(403).json({ error: "Access denied" });
    const client = await Client.findOne({ id: body.clientId }).lean();
    const created = await ReelPlan.create({
      id: `REEL-${Date.now().toString().slice(-6)}`,
      clientId: body.clientId,
      clientName: client?.name || body.clientName || "",
      platform: body.platform || "Instagram Reels",
      title: body.title,
      topic: body.topic || body.title,
      duration: body.duration || "30s",
      tone: body.tone || "Engaging",
      hook: body.hook || "",
      script: body.script || "",
      scenes: Array.isArray(body.scenes) ? body.scenes : [],
      voiceover: body.voiceover || "",
      caption: body.caption || "",
      hashtags: Array.isArray(body.hashtags) ? body.hashtags : [],
      cta: body.cta || "",
      scheduledDate: body.scheduledDate || new Date().toISOString().slice(0, 10),
      status: body.status || "idea",
      assignee: body.assignee || req.user?.name || "",
    });
    res.status(201).json({ reel: created.toObject() });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.patch("/reels/:id", async (req, res, next) => {
  try {
    const existing = await ReelPlan.findOne({ id: req.params.id });
    if (!existing) return res.status(404).json({ error: "Reel plan not found" });
    if (!canAccessClient(req.user, existing.clientId)) return res.status(403).json({ error: "Access denied" });
    const fields = ["title", "topic", "platform", "duration", "tone", "hook", "script", "scenes", "voiceover", "caption", "hashtags", "cta", "scheduledDate", "status", "assignee"];
    for (const key of fields) {
      if (req.body?.[key] !== undefined) existing[key] = req.body[key];
    }
    await existing.save();
    res.json({ reel: existing.toObject() });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.delete("/reels/:id", async (req, res, next) => {
  try {
    const existing = await ReelPlan.findOne({ id: req.params.id }).lean();
    if (!existing) return res.status(404).json({ error: "Reel plan not found" });
    if (!canAccessClient(req.user, existing.clientId)) return res.status(403).json({ error: "Access denied" });
    await ReelPlan.deleteOne({ id: req.params.id });
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/reels/:id/to-post", async (req, res, next) => {
  try {
    const reel = await ReelPlan.findOne({ id: req.params.id });
    if (!reel) return res.status(404).json({ error: "Reel plan not found" });
    if (!canAccessClient(req.user, reel.clientId)) return res.status(403).json({ error: "Access denied" });

    const platform = reel.platform.includes("YouTube")
      ? "YouTube"
      : reel.platform.includes("Facebook")
        ? "Facebook"
        : reel.platform.includes("LinkedIn")
          ? "LinkedIn"
          : "Instagram";
    const postId = `${reel.clientId.toUpperCase()}-RL-${Date.now().toString().slice(-5)}`;
    const scheduledDate = req.body?.scheduledDate || reel.scheduledDate || new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const caption = [reel.caption || reel.hook, reel.cta, (reel.hashtags || []).join(" ")].filter(Boolean).join("\n\n");

    const created = await Post.create({
      id: postId,
      clientId: reel.clientId,
      clientName: reel.clientName,
      platform,
      topic: reel.title,
      caption,
      mediaType: "video",
      scheduledDate,
      scheduledTime: req.body?.scheduledTime || "18:00",
      scheduledAt: toUtcIso(scheduledDate, req.body?.scheduledTime || "18:00", "Asia/Kolkata"),
      timezone: "Asia/Kolkata",
      status: "scheduled",
      assignee: reel.assignee || req.user?.name || "Team",
      aiScore: 90,
      version: 1,
      versionLocked: true,
    });
    reel.status = "ready";
    await reel.save();
    res.status(201).json({ ok: true, post: formatPost(created.toObject()), reel: reel.toObject() });
  } catch (err) {
    next(err);
  }
});

// Media Library (Images, Videos, Logos, AI Designs, Documents)
workspaceRouter.get("/media-library", async (req, res, next) => {
  try {
    const { clientId = "", category = "all" } = req.query;
    const clients = (await Client.find().lean()).filter((c) => canAccessClient(req.user, c.id));
    const clientMap = Object.fromEntries(clients.map((c) => [c.id, c]));

    const files = await ClientFile.find(clientId ? { clientId: String(clientId) } : {}).sort({ createdAt: -1 }).lean();
    const uploadedItems = files
      .filter((f) => canAccessClient(req.user, f.clientId))
      .map((f) => {
        const mime = (f.mimeType || "").toLowerCase();
        const ext = (f.fileExt || "").toLowerCase();
        const isLogo = (f.folder || "").includes("Brand") || f.originalName.toLowerCase().includes("logo");
        const isVideo = mime.startsWith("video/") || [".mp4", ".mov", ".webm"].includes(ext);
        const isImage = mime.startsWith("image/") || [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"].includes(ext);
        const cat = isVideo ? "video" : isLogo && isImage ? "logo" : isImage ? "image" : "document";
        return {
          id: String(f._id),
          source: "upload",
          clientId: f.clientId,
          clientName: clientMap[f.clientId]?.name || f.clientId,
          folder: f.folder,
          name: f.originalName,
          category: cat,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          url: `/api/clients/${f.clientId}/files/${String(f._id)}/download?inline=1`,
          downloadUrl: `/api/clients/${f.clientId}/files/${String(f._id)}/download`,
          createdAt: f.createdAt,
        };
      });

    let generatedItems = [];
    if (fs.existsSync(GENERATED_IMAGES_DIR)) {
      const postsRaw = await Post.find({ mediaUrl: /\/api\/media\/generated\// }).lean();
      const postByFile = Object.fromEntries(
        postsRaw.map((p) => [path.basename((p.mediaUrl || "").split("?")[0]), p])
      );
      const genFiles = fs.readdirSync(GENERATED_IMAGES_DIR);
      generatedItems = genFiles
        .map((fname) => {
          const matchedPost = postByFile[fname];
          const cId = matchedPost?.clientId || fname.split("-")[0]?.toLowerCase() || "";
          if (cId && clientMap[cId] === undefined && !isAdminUser(req.user)) return null;
          if (clientId && matchedPost?.clientId && matchedPost.clientId !== clientId) return null;
          const stat = fs.statSync(path.join(GENERATED_IMAGES_DIR, fname));
          return {
            id: `gen-${fname}`,
            source: "ai-generated",
            clientId: matchedPost?.clientId || cId,
            clientName: matchedPost?.clientName || clientMap[cId]?.name || "AI Creative",
            folder: "AI Studio Designs",
            name: matchedPost?.topic ? `${matchedPost.topic} (${fname})` : fname,
            category: "design",
            mimeType: fname.endsWith(".svg") ? "image/svg+xml" : "image/png",
            sizeBytes: stat.size,
            url: `/api/media/generated/${fname}`,
            downloadUrl: `/api/media/generated/${fname}`,
            createdAt: stat.mtime,
          };
        })
        .filter(Boolean);
    }

    const brandLogoItems = clients
      .filter((c) => (!clientId || c.id === clientId) && c.logoUrl)
      .map((c) => ({
        id: `logo-${c.id}`,
        source: "brand-logo",
        clientId: c.id,
        clientName: c.name,
        folder: "01 Brand Guidelines",
        name: `${c.name} Official Logo`,
        category: "logo",
        mimeType: "image/png",
        sizeBytes: 0,
        url: c.logoUrl,
        downloadUrl: c.logoUrl,
        createdAt: c.updatedAt || c.createdAt,
      }));

    let all = [...brandLogoItems, ...generatedItems, ...uploadedItems];
    if (category && category !== "all") {
      all = all.filter((item) => item.category === category);
    }
    res.json({ items: all });
  } catch (err) {
    next(err);
  }
});

// Live Analytics & Monthly Reports
workspaceRouter.get("/analytics", async (req, res, next) => {
  try {
    const clientIdFilter = req.query.clientId ? String(req.query.clientId) : "";
    const [clientsRaw, postsRaw, logsRaw, reelsRaw, aiRunsCount] = await Promise.all([
      Client.find().lean(),
      Post.find(clientIdFilter ? { clientId: clientIdFilter } : {}).lean(),
      PublishingLog.find().sort({ createdAt: -1 }).limit(100).lean(),
      ReelPlan.find(clientIdFilter ? { clientId: clientIdFilter } : {}).lean(),
      AiRun.countDocuments(),
    ]);

    const clients = clientsRaw.filter((c) => canAccessClient(req.user, c.id));
    const posts = postsRaw.filter((p) => canAccessClient(req.user, p.clientId));

    const published = posts.filter((p) => p.status === "published");
    const scheduled = posts.filter((p) => p.status === "scheduled");
    const pending = posts.filter((p) => !["published", "scheduled", "failed"].includes(p.status));
    const failed = posts.filter((p) => p.status === "failed");

    const platformCounts = {};
    for (const p of posts) {
      if (!platformCounts[p.platform]) {
        platformCounts[p.platform] = { platform: p.platform, total: 0, published: 0, scheduled: 0, pending: 0, estReach: 0 };
      }
      platformCounts[p.platform].total += 1;
      if (p.status === "published") platformCounts[p.platform].published += 1;
      else if (p.status === "scheduled") platformCounts[p.platform].scheduled += 1;
      else if (p.status !== "failed") platformCounts[p.platform].pending += 1;
      const weight = p.status === "published" ? 1850 : p.status === "scheduled" ? 950 : 350;
      platformCounts[p.platform].estReach += weight + (p.aiScore || 75) * 12;
    }

    const brandBreakdown = clients.map((c) => {
      const bp = posts.filter((p) => p.clientId === c.id);
      const bPub = bp.filter((p) => p.status === "published").length;
      const bSched = bp.filter((p) => p.status === "scheduled").length;
      const avgScore = bp.length > 0 ? Math.round(bp.reduce((s, p) => s + (p.aiScore || 80), 0) / bp.length) : 0;
      return {
        clientId: c.id,
        name: c.name,
        color: c.color,
        target: c.postsThisMonth || 20,
        totalPosts: bp.length,
        published: bPub,
        scheduled: bSched,
        avgAiScore: avgScore,
        completionPct: Math.min(100, Math.round(((bPub + bSched) / (c.postsThisMonth || 20)) * 100)),
      };
    });

    const totalReach = Object.values(platformCounts).reduce((s, p) => s + p.estReach, 0);
    const totalEngagements = Math.round(totalReach * 0.058);
    const newFollowers = published.length * 42 + scheduled.length * 14 + reelsRaw.length * 18;
    const avgAiScore = posts.length > 0 ? Math.round(posts.reduce((s, p) => s + (p.aiScore || 80), 0) / posts.length) : 85;

    const topPosts = [...posts]
      .sort((a, b) => (b.status === "published" ? 100 : 0) + (b.aiScore || 0) - ((a.status === "published" ? 100 : 0) + (a.aiScore || 0)))
      .slice(0, 8)
      .map((p) => {
        const reach = (p.status === "published" ? 2400 : 900) + (p.aiScore || 80) * 18;
        const engagementRate = Number((3.8 + ((p.aiScore || 80) % 15) * 0.35).toFixed(1));
        return {
          id: p.id,
          clientName: p.clientName,
          platform: p.platform,
          topic: p.topic,
          status: p.status,
          scheduledDate: p.scheduledDate,
          reach,
          engagementRate,
          aiScore: p.aiScore || 80,
        };
      });

    res.json({
      summary: {
        totalPosts: posts.length,
        published: published.length,
        scheduled: scheduled.length,
        pending: pending.length,
        failed: failed.length,
        reelsPlanned: reelsRaw.length,
        aiRuns: aiRunsCount,
        totalReach,
        totalEngagements,
        newFollowers,
        avgAiScore,
        publishSuccessRate: logsRaw.length > 0
          ? Math.round((logsRaw.filter((l) => l.status === "success").length / logsRaw.length) * 100)
          : 100,
      },
      platformBreakdown: Object.values(platformCounts),
      brandBreakdown,
      topPosts,
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.get("/reports/monthly", async (req, res, next) => {
  try {
    const month = String(req.query.month || new Date().toISOString().slice(0, 7));
    const clientId = req.query.clientId ? String(req.query.clientId) : "";

    const clients = (await Client.find(clientId ? { id: clientId } : {}).lean()).filter((c) => canAccessClient(req.user, c.id));
    const posts = (await Post.find(clientId ? { clientId } : {}).lean()).filter(
      (p) => canAccessClient(req.user, p.clientId) && (!month || (p.scheduledDate || "").startsWith(month) || !p.scheduledDate)
    );
    const reels = (await ReelPlan.find(clientId ? { clientId } : {}).lean()).filter((r) => canAccessClient(req.user, r.clientId));

    const publishedCount = posts.filter((p) => p.status === "published").length;
    const scheduledCount = posts.filter((p) => p.status === "scheduled").length;
    const approvalCount = posts.filter((p) => ["client-approval", "internal-approval"].includes(p.status)).length;
    const draftCount = posts.filter((p) => ["draft", "ai-review", "in-production", "revision"].includes(p.status)).length;

    const byPlatform = {};
    posts.forEach((p) => {
      byPlatform[p.platform] = (byPlatform[p.platform] || 0) + 1;
    });

    const scopeName = clientId ? clients[0]?.name || clientId : "All Assigned Brands";
    const lines = [
      `# Monthly Social Media Performance Report (${month})`,
      `**Scope:** ${scopeName}`,
      `**Generated:** ${new Date().toISOString()}`,
      "",
      "## Executive Summary",
      `- Total Content Items: ${posts.length}`,
      `- Published Live: ${publishedCount}`,
      `- Scheduled Queue: ${scheduledCount}`,
      `- Pending Approval: ${approvalCount}`,
      `- In Draft / Production: ${draftCount}`,
      `- Reels & Short-Video Scripts Planned: ${reels.length}`,
      "",
      "## Platform Distribution",
      ...Object.entries(byPlatform).map(([k, v]) => `- ${k}: ${v} post(s)`),
      "",
      "## Post Log",
      ...posts.map((p) => `- [${p.scheduledDate}] ${p.platform} | ${p.clientName} | ${p.topic} (${p.status})`),
    ];

    res.json({
      month,
      scopeName,
      metrics: {
        totalPosts: posts.length,
        published: publishedCount,
        scheduled: scheduledCount,
        pendingApproval: approvalCount,
        drafts: draftCount,
        reelsCount: reels.length,
        byPlatform,
      },
      posts: posts.map(formatPost),
      markdown: lines.join("\n"),
    });
  } catch (err) {
    next(err);
  }
});

// Optional Import from Any AI (ChatGPT / Claude / Gemini / Notes) -> Project Summary, Colors, Rules & Sample Posts
workspaceRouter.post("/clients/import-ai-profile", async (req, res) => {
  try {
    const { rawText, sourceAi = "Any AI", applyToProject = false } = req.body || {};
    if (applyToProject && !isAdminUser(req.user)) {
      return res.status(403).json({ ok: false, error: "Only admins can create a new project" });
    }
    const result = await runWithAiProgress(req, { label: `Import from ${sourceAi}`, totalSteps: 2 }, () =>
      runImportAiProjectProfile({ rawText, sourceAi, clientId: null, applyToProject })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/clients/:id/import-ai-profile", async (req, res) => {
  try {
    const { id } = req.params;
    if (!canAccessClient(req.user, id)) return res.status(403).json({ error: "Access denied" });
    const { rawText, sourceAi = "Any AI", applyToProject = true } = req.body || {};
    const result = await runWithAiProgress(req, { label: `Import from ${sourceAi} (${id})`, totalSteps: 2 }, () =>
      runImportAiProjectProfile({ rawText, sourceAi, clientId: id, applyToProject })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ContentOS v1.1: Knowledge Q&A Assistant + Citations + Gaps
workspaceRouter.post("/clients/:id/knowledge/ask", async (req, res) => {
  try {
    const { id } = req.params;
    const { question } = req.body || {};
    if (!question) return res.status(400).json({ error: "question is required" });
    if (!canAccessClient(req.user, id)) return res.status(403).json({ error: "Access denied" });
    const result = await runWithAiProgress(req, { label: `Brand Knowledge Q&A (${id})`, totalSteps: 2 }, () =>
      runKnowledgeAsk({ clientId: id, question })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/ai/calendar-approve-and-generate", async (req, res) => {
  try {
    const {
      clientId,
      postIds = [],
      polishCaptions = true,
      generateImages = true,
      autoSchedule = false,
      titleMaxWords = 0,
      captionMaxWords = 0,
      hashtagCount = null,
      imageStyle = "",
      imageDos = "",
      imageDonts = "",
      logoVariant = "auto",
    } = req.body || {};
    if (!canAccessClient(req.user, clientId)) {
      return res.status(403).json({ ok: false, error: "Access denied for this project" });
    }
    const result = await runWithAiProgress(
      req,
      {
        label: generateImages ? "Generate Images + Final Posts" : "Generate Posts (Title, Description & #Hashtags)",
        totalSteps: Math.max(2, (postIds.length || 2) * (generateImages ? 2 : 1)),
      },
      () =>
        runApproveCalendarAndGenerate({
          clientId,
          postIds,
          polishCaptions,
          generateImages,
          autoSchedule,
          titleMaxWords,
          captionMaxWords,
          hashtagCount,
          imageStyle,
          imageDos,
          imageDonts,
          logoVariant,
          userName: req.user?.name || "Team",
        })
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ContentOS v1.1: Structured Research Reports
workspaceRouter.get("/clients/:id/research", async (req, res, next) => {
  try {
    if (!canAccessClient(req.user, req.params.id)) return res.status(403).json({ error: "Access denied" });
    const reports = await ResearchReport.find({ clientId: req.params.id }).sort({ createdAt: -1 }).lean();
    res.json({ reports });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/clients/:id/research", async (req, res) => {
  try {
    if (!canAccessClient(req.user, req.params.id)) return res.status(403).json({ error: "Access denied" });
    const { topic = "", geography = "" } = req.body || {};
    const report = await runWithAiProgress(req, { label: `Structured Research (${req.params.id})`, totalSteps: 2 }, () =>
      runStructuredResearch({ clientId: req.params.id, topic, geography })
    );
    res.status(201).json({ report });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ContentOS v1.1: Monthly Strategy
workspaceRouter.get("/clients/:id/strategy", async (req, res, next) => {
  try {
    if (!canAccessClient(req.user, req.params.id)) return res.status(403).json({ error: "Access denied" });
    const strategies = await MonthlyStrategy.find({ clientId: req.params.id }).sort({ month: -1 }).lean();
    res.json({ strategies });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/clients/:id/strategy/generate", async (req, res) => {
  try {
    if (!canAccessClient(req.user, req.params.id)) return res.status(403).json({ error: "Access denied" });
    const { month, objectives = [] } = req.body || {};
    const strategy = await runWithAiProgress(req, { label: `Monthly Strategy (${req.params.id})`, totalSteps: 2 }, () =>
      runMonthlyStrategy({ clientId: req.params.id, month, objectives })
    );
    res.status(201).json({ strategy });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.put("/strategy/:stratId", async (req, res, next) => {
  try {
    const existing = await MonthlyStrategy.findOne({ id: req.params.stratId });
    if (!existing) return res.status(404).json({ error: "Strategy not found" });
    if (!canAccessClient(req.user, existing.clientId)) return res.status(403).json({ error: "Access denied" });

    for (const k of ["objectives", "audiences", "pillars", "formatMix", "frequencies", "postingTimes", "status"]) {
      if (req.body?.[k] !== undefined) existing[k] = req.body[k];
    }
    if (req.body?.status === "approved") existing.approvedBy = req.user?.name || "Manager";
    await existing.save();
    res.json({ strategy: existing.toObject() });
  } catch (err) {
    next(err);
  }
});

// ContentOS v1.1: Human-Approved Learning Loop
workspaceRouter.get("/clients/:id/learning", async (req, res, next) => {
  try {
    if (!canAccessClient(req.user, req.params.id)) return res.status(403).json({ error: "Access denied" });
    const suggestions = await LearningSuggestion.find({ clientId: req.params.id }).sort({ createdAt: -1 }).lean();
    res.json({ suggestions });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/clients/:id/learning/generate", async (req, res) => {
  try {
    if (!canAccessClient(req.user, req.params.id)) return res.status(403).json({ error: "Access denied" });
    const suggestions = await runWithAiProgress(
      req,
      { label: `Learning Analysis (${req.params.id})`, totalSteps: 2 },
      () => runLearningSuggest({ clientId: req.params.id })
    );
    res.status(201).json({ suggestions });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

workspaceRouter.post("/learning/:id/decide", async (req, res, next) => {
  try {
    const doc = await LearningSuggestion.findOne({ id: req.params.id });
    if (!doc) return res.status(404).json({ error: "Learning suggestion not found" });
    if (!canAccessClient(req.user, doc.clientId)) return res.status(403).json({ error: "Access denied" });
    const decision = req.body?.decision === "rejected" ? "rejected" : "approved";
    doc.status = decision;
    doc.decidedBy = req.user?.name || "Manager";
    doc.decidedAt = new Date().toISOString();
    await doc.save();

    await AuditLog.create({
      clientId: doc.clientId,
      userId: req.user?.id || "",
      userName: req.user?.name || "Manager",
      action: `learning.${decision}`,
      entityType: "learning",
      entityId: doc.id,
      details: doc.title,
    });
    res.json({ suggestion: doc.toObject() });
  } catch (err) {
    next(err);
  }
});

// ContentOS v1.1: In-App Notifications
workspaceRouter.get("/notifications", async (req, res, next) => {
  try {
    const [userNotifsRaw, postsRaw, learningsRaw] = await Promise.all([
      UserNotification.find({ recipientUserId: String(req.user.id), isRead: false })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Post.find({ status: { $in: ["internal-approval", "client-approval", "failed", "scheduled"] } })
        .sort({ scheduledAt: 1 })
        .limit(40)
        .lean(),
      LearningSuggestion.find({ status: "pending" }).sort({ createdAt: -1 }).limit(15).lean(),
    ]);
    const items = [];
    for (const un of userNotifsRaw) {
      items.push({
        id: un.id,
        type: un.type || "task_assigned",
        title: un.title,
        detail: un.message,
        clientId: un.clientId || "",
        taskId: un.taskId || "",
        channelId: un.channelId || "",
        createdAt: un.createdAt,
      });
    }
    const nowMs = Date.now();
    for (const p of postsRaw.filter((x) => canAccessClient(req.user, x.clientId))) {
      if (p.status === "failed") {
        items.push({ id: `n-fail-${p.id}`, type: "error", title: `Publish failed: ${p.platform} (${p.clientName})`, detail: p.topic, postId: p.id, clientId: p.clientId });
      } else if (p.status === "client-approval" || p.status === "internal-approval") {
        items.push({ id: `n-app-${p.id}`, type: "approval", title: `Approval needed: ${p.clientName}`, detail: `${p.platform} • ${p.topic}`, postId: p.id, clientId: p.clientId });
      } else if (p.status === "scheduled" && p.scheduledAt) {
        const diff = new Date(p.scheduledAt).getTime() - nowMs;
        if (diff > 0 && diff <= 24 * 3600 * 1000) {
          items.push({ id: `n-due-${p.id}`, type: "upcoming", title: `Scheduled within 24h: ${p.platform}`, detail: `${p.clientName} • ${p.topic}`, postId: p.id, clientId: p.clientId });
        }
      }
    }
    for (const l of learningsRaw.filter((x) => canAccessClient(req.user, x.clientId))) {
      items.push({ id: `n-lrn-${l.id}`, type: "learning", title: `AI Learning suggestion: ${l.title}`, detail: l.proposedChange, clientId: l.clientId });
    }
    res.json({ notifications: items.slice(0, 25), unreadCount: items.length });
  } catch (err) {
    next(err);
  }
});

// ContentOS v1.1: Provider Usage, Budgets & Orchestration Config
workspaceRouter.get("/ai/usage", async (req, res, next) => {
  try {
    const [runsRaw, clientsRaw, orch] = await Promise.all([
      AiRun.find().sort({ createdAt: -1 }).limit(300).lean(),
      Client.find().lean(),
      getOrchestrationConfig(),
    ]);
    const accessibleClients = clientsRaw.filter((c) => canAccessClient(req.user, c.id));
    const runs = runsRaw.filter((r) => !r.clientId || canAccessClient(req.user, r.clientId));

    const byClient = accessibleClients.map((c) => {
      const cRuns = runs.filter((r) => r.clientId === c.id);
      const spendInr = Number(cRuns.reduce((s, r) => s + (r.costInr || 0), 0).toFixed(2));
      const budget = c.monthlyBudgetInr || 2500;
      return {
        clientId: c.id,
        clientName: c.name,
        runs: cRuns.length,
        spendInr,
        budgetInr: budget,
        budgetPct: Math.min(100, Math.round((spendInr / Math.max(1, budget)) * 100)),
      };
    });

    const byProvider = {};
    for (const r of runs) {
      const p = r.provider || r.agent || "unknown";
      if (!byProvider[p]) byProvider[p] = { provider: p, runs: 0, totalCostInr: 0, avgLatencyMs: 0 };
      byProvider[p].runs += 1;
      byProvider[p].totalCostInr = Number((byProvider[p].totalCostInr + (r.costInr || 0)).toFixed(2));
      byProvider[p].avgLatencyMs += r.latencyMs || 0;
    }
    for (const p of Object.values(byProvider)) {
      p.avgLatencyMs = p.runs > 0 ? Math.round(p.avgLatencyMs / p.runs) : 0;
    }

    res.json({ orchestration: orch, totalRuns: runs.length, byClient, byProvider: Object.values(byProvider) });
  } catch (err) {
    next(err);
  }
});

// Cloudinary Cloud Storage Status, Live Usage & Zero-Loss Migration
workspaceRouter.get("/storage/cloudinary/status", requireAdmin, async (_req, res, next) => {
  try {
    const [cfg, usage, gridfs, mongoStats] = await Promise.all([
      getCloudinaryConfig(),
      getCloudinaryUsage(),
      getGridFsStorageSummary(),
      getMongoStorageBreakdown(),
    ]);
    res.json({
      ok: true,
      configured: cfg.configured,
      cloudName: cfg.cloudName || "",
      source: cfg.source,
      usage,
      gridfs,
      mongoStats,
      migration: getLastMigrationStatus(),
    });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/storage/cloudinary/migrate", requireAdmin, async (req, res) => {
  try {
    const cfg = await getCloudinaryConfig();
    if (!cfg.configured) {
      return res.status(400).json({ ok: false, error: "Cloudinary credentials are not configured yet." });
    }
    const cleanGridFsAfter = req.body?.cleanGridFsAfter !== false;
    const job = ensureCloudinaryMigratedInBackground({ reason: "manual_button", cleanGridFsAfter });
    // Wait briefly for small jobs, but never block > 3.5s so Render reverse proxy never 502 timeouts on 400+ MB
    const finished = await Promise.race([
      job,
      new Promise((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    const [usage, gridfs, mongoStats] = await Promise.all([
      getCloudinaryUsage(),
      getGridFsStorageSummary(),
      getMongoStorageBreakdown(),
    ]);
    const migration = getLastMigrationStatus();
    res.json({
      ok: true,
      inProgress: Boolean(migration.inProgress),
      summary: finished?.summary || migration.liveProgress || migration.lastRun?.counts || null,
      migration,
      usage,
      gridfs,
      mongoStats,
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err?.message || "Cloudinary migration failed" });
  }
});

function to24HourAndParts(hour12Input, minuteInput, ampmInput) {
  const h12 = Math.min(12, Math.max(1, parseInt(String(hour12Input || "10"), 10) || 10));
  const min = Math.min(59, Math.max(0, parseInt(String(minuteInput ?? "0"), 10) || 0));
  const ap = String(ampmInput || "AM").toUpperCase() === "PM" ? "PM" : "AM";
  let h24 = h12 % 12;
  if (ap === "PM") h24 += 12;
  const time24 = `${String(h24).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  return { hour12: h12, minute: min, ampm: ap, time24 };
}

function getTimezoneParts(dateObj, timeZone = "Asia/Kolkata") {
  const tz = timeZone && !timeZone.includes("(") ? timeZone : "Asia/Kolkata";
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const map = {};
  for (const p of fmt.formatToParts(dateObj)) {
    map[p.type] = p.value;
  }
  const h24 = parseInt(map.hour || "0", 10) % 24;
  const minute = parseInt(map.minute || "0", 10);
  const ampm = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const time24 = `${String(h24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return { dateStr, hour12, minute, ampm, time24 };
}

function formatReminderDoc(doc) {
  return {
    id: doc.id,
    userId: doc.userId,
    userName: doc.userName || "",
    title: doc.title,
    note: doc.note || "",
    taskId: doc.taskId || "",
    clientId: doc.clientId || "",
    dateStr: doc.dateStr,
    hour12: Number(doc.hour12) || 10,
    minute: Number(doc.minute) || 0,
    ampm: doc.ampm === "PM" ? "PM" : "AM",
    time24: doc.time24,
    timezone: doc.timezone || "Asia/Kolkata",
    remindAt: doc.remindAt,
    repeat: doc.repeat || "once",
    status: doc.status || "pending",
    triggered: Boolean(doc.triggered),
    triggeredAt: doc.triggeredAt || "",
    completedAt: doc.completedAt || "",
    createdAt: doc.createdAt || "",
  };
}

// Per-User Personal Task Reminders & Alarms (available to EVERY logged-in user)
workspaceRouter.get("/reminders", async (req, res, next) => {
  try {
    const uid = String(req.user.id);
    const rows = await TaskReminder.find({ userId: uid }).sort({ remindAt: 1 }).lean();
    const order = { ringing: 0, snoozed: 1, pending: 2, done: 3 };
    rows.sort((a, b) => {
      const oa = order[a.status] ?? 9;
      const ob = order[b.status] ?? 9;
      if (oa !== ob) return oa - ob;
      return String(a.remindAt || "").localeCompare(String(b.remindAt || ""));
    });
    res.json({ ok: true, reminders: rows.map(formatReminderDoc) });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post("/reminders", async (req, res, next) => {
  try {
    const uid = String(req.user.id);
    const {
      title = "",
      note = "",
      taskId = "",
      clientId = "",
      dateStr = "",
      hour12 = 10,
      minute = 0,
      ampm = "AM",
      timezone = "Asia/Kolkata",
      repeat = "once",
    } = req.body || {};

    const cleanTitle = String(title || "").trim();
    if (!cleanTitle) {
      return res.status(400).json({ error: "Reminder title is required" });
    }
    const tz = String(timezone || "Asia/Kolkata").trim() || "Asia/Kolkata";
    const resolvedDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || "").trim())
      ? String(dateStr).trim()
      : getTimezoneParts(new Date(), tz).dateStr;
    const parts = to24HourAndParts(hour12, minute, ampm);
    const remindAt = toUtcIso(resolvedDate, parts.time24, tz);
    const validRepeat = ["once", "daily", "weekdays", "weekly"].includes(repeat) ? repeat : "once";

    const id = `REM-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const created = await TaskReminder.create({
      id,
      userId: uid,
      userName: req.user.name || "Team",
      title: cleanTitle.slice(0, 180),
      note: String(note || "").trim().slice(0, 500),
      taskId: String(taskId || ""),
      clientId: String(clientId || ""),
      dateStr: resolvedDate,
      hour12: parts.hour12,
      minute: parts.minute,
      ampm: parts.ampm,
      time24: parts.time24,
      timezone: tz,
      remindAt,
      repeat: validRepeat,
      status: "pending",
      triggered: false,
      triggeredAt: "",
      completedAt: "",
    });

    res.status(201).json({ ok: true, reminder: formatReminderDoc(created.toObject()) });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.patch("/reminders/:id", async (req, res, next) => {
  try {
    const uid = String(req.user.id);
    const row = await TaskReminder.findOne({ id: req.params.id, userId: uid });
    if (!row) return res.status(404).json({ error: "Reminder not found" });

    const { action, minutes = 5, title, note, dateStr, hour12, minute, ampm, repeat, timezone } = req.body || {};

    if (action === "snooze") {
      const snoozeMins = Math.min(180, Math.max(1, parseInt(String(minutes || 5), 10) || 5));
      const nextDate = new Date(Date.now() + snoozeMins * 60000);
      const nextParts = getTimezoneParts(nextDate, row.timezone || "Asia/Kolkata");
      row.dateStr = nextParts.dateStr;
      row.hour12 = nextParts.hour12;
      row.minute = nextParts.minute;
      row.ampm = nextParts.ampm;
      row.time24 = nextParts.time24;
      row.remindAt = nextDate.toISOString();
      row.triggered = false;
      row.status = "snoozed";
    } else if (action === "dismiss" || action === "done") {
      const nowIso = new Date().toISOString();
      if (action === "dismiss" && row.repeat && row.repeat !== "once") {
        // Schedule next repeating alarm cleanly without losing it
        let baseMs = Math.max(Date.now(), new Date(row.remindAt || Date.now()).getTime());
        let nextMs = baseMs + (row.repeat === "weekly" ? 7 : 1) * 86400000;
        if (row.repeat === "weekdays") {
          const cand = new Date(nextMs);
          while (cand.getDay() === 0 || cand.getDay() === 6) {
            cand.setDate(cand.getDate() + 1);
          }
          nextMs = cand.getTime();
        }
        const nextParts = getTimezoneParts(new Date(nextMs), row.timezone || "Asia/Kolkata");
        row.dateStr = nextParts.dateStr;
        row.hour12 = nextParts.hour12;
        row.minute = nextParts.minute;
        row.ampm = nextParts.ampm;
        row.time24 = nextParts.time24;
        row.remindAt = toUtcIso(nextParts.dateStr, row.time24, row.timezone || "Asia/Kolkata");
        row.triggered = false;
        row.status = "pending";
      } else {
        row.triggered = true;
        row.status = "done";
        row.completedAt = nowIso;
      }
    } else if (action === "reopen") {
      row.triggered = false;
      row.status = "pending";
      row.completedAt = "";
    } else {
      if (title !== undefined && String(title).trim()) row.title = String(title).trim().slice(0, 180);
      if (note !== undefined) row.note = String(note || "").trim().slice(0, 500);
      if (repeat !== undefined && ["once", "daily", "weekdays", "weekly"].includes(repeat)) row.repeat = repeat;
      if (timezone) row.timezone = String(timezone);

      const nextDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || "")) ? String(dateStr) : row.dateStr;
      const parts = to24HourAndParts(
        hour12 ?? row.hour12,
        minute ?? row.minute,
        ampm ?? row.ampm
      );
      row.dateStr = nextDate;
      row.hour12 = parts.hour12;
      row.minute = parts.minute;
      row.ampm = parts.ampm;
      row.time24 = parts.time24;
      row.remindAt = toUtcIso(nextDate, parts.time24, row.timezone || "Asia/Kolkata");
      row.triggered = false;
      row.status = "pending";
      row.completedAt = "";
    }

    await row.save();
    res.json({ ok: true, reminder: formatReminderDoc(row.toObject()) });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.delete("/reminders/:id", async (req, res, next) => {
  try {
    const uid = String(req.user.id);
    const removed = await TaskReminder.deleteOne({ id: req.params.id, userId: uid });
    if (!removed.deletedCount) return res.status(404).json({ error: "Reminder not found" });
    res.json({ ok: true, deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});
