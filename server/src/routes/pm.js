import { Router } from "express";
import {
  BrandKnowledge,
  Client,
  Milestone,
  Post,
  SocialAccount,
  Task,
  TeamMember,
  TimeLog,
  User,
} from "../models/index.js";
import { encryptJson } from "../utils/crypto.js";
import { canAccessClient, isAdminUser, requireAdmin } from "../middleware/auth.js";
import { formatClient } from "./clients.js";
import { formatTask } from "./workspace.js";
import {
  createAndPushNotifications,
  isUserOnline,
  resolveAssigneeUser,
} from "../services/realtime.js";

export const pmRouter = Router();

const VALID_STAGES = new Set(["backlog", "todo", "in-progress", "review", "done"]);

function canAccessPmTask(user, task) {
  if (!user) return false;
  if (isAdminUser(user)) return true;
  if (task.assignedUserId && String(task.assignedUserId) === String(user.id)) return true;
  if (task.createdById && String(task.createdById) === String(user.id)) return true;
  if (task.clientId && canAccessClient(user, task.clientId)) return true;
  const firstName = (user.name || "").split(/\s+/)[0]?.toLowerCase() || "";
  const assignee = (task.assignee || "").toLowerCase();
  return Boolean(firstName && (assignee === user.name.toLowerCase() || assignee.startsWith(firstName)));
}

function formatMilestone(m) {
  return {
    id: m.id,
    clientId: m.clientId,
    clientName: m.clientName || "",
    title: m.title,
    description: m.description || "",
    startDate: m.startDate || "",
    dueDate: m.dueDate || "",
    status: m.status || "in-progress",
    owner: m.owner || "",
    progress: Number(m.progress) || 0,
    createdAt: m.createdAt,
  };
}

function formatTimeLog(t) {
  return {
    id: t.id,
    clientId: t.clientId,
    clientName: t.clientName || "",
    taskId: t.taskId || "",
    taskTitle: t.taskTitle || "",
    userId: t.userId || "",
    userName: t.userName,
    hours: Number(t.hours) || 0,
    date: t.date,
    note: t.note || "",
    billable: t.billable !== false,
    createdAt: t.createdAt,
  };
}

async function syncProjectUsers(projectId, assignedUserIds) {
  if (!Array.isArray(assignedUserIds)) return [];
  const targetSet = new Set(assignedUserIds.map(String));
  const users = await User.find({ role: "user" });
  const newlyAdded = [];
  for (const u of users) {
    const uid = String(u._id);
    const has = (u.assignedClients || []).includes(projectId);
    if (targetSet.has(uid) && !has) {
      u.assignedClients = [...(u.assignedClients || []), projectId];
      await u.save();
      newlyAdded.push(u.toObject ? u.toObject() : u);
    } else if (!targetSet.has(uid) && has) {
      u.assignedClients = (u.assignedClients || []).filter((cid) => cid !== projectId);
      await u.save();
    }
    await TeamMember.updateOne(
      { email: u.email },
      { $set: { clients: u.assignedClients } }
    ).catch(() => {});
  }
  return newlyAdded;
}

async function recalculateTaskLoggedHours(taskId) {
  if (!taskId) return;
  const logs = await TimeLog.find({ taskId }).select("hours").lean();
  const sum = logs.reduce((acc, item) => acc + (Number(item.hours) || 0), 0);
  await Task.updateOne({ id: taskId }, { $set: { loggedHours: Number(sum.toFixed(2)) } });
}

pmRouter.get("/overview", async (req, res, next) => {
  try {
    const [clientsRaw, tasksRaw, milestonesRaw, timeLogsRaw, usersRaw, teamRaw, postsRaw] = await Promise.all([
      Client.find().sort({ pilot: -1, name: 1 }).lean(),
      Task.find().sort({ createdAt: -1 }).lean(),
      Milestone.find().sort({ dueDate: 1, createdAt: -1 }).lean(),
      TimeLog.find().sort({ date: -1, createdAt: -1 }).lean(),
      User.find().sort({ createdAt: 1 }).lean(),
      TeamMember.find().sort({ createdAt: 1 }).lean(),
      Post.find().select("id clientId status assignedUserId assignee").lean(),
    ]);

    const visibleClients = isAdminUser(req.user)
      ? clientsRaw
      : clientsRaw.filter((c) => canAccessClient(req.user, c.id));
    const visibleClientIds = new Set(visibleClients.map((c) => c.id));

    const tasks = tasksRaw.filter((t) => canAccessPmTask(req.user, t)).map(formatTask);
    const milestones = milestonesRaw
      .filter((m) => isAdminUser(req.user) || visibleClientIds.has(m.clientId))
      .map(formatMilestone);
    const timeLogs = timeLogsRaw
      .filter((l) => isAdminUser(req.user) || visibleClientIds.has(l.clientId))
      .map(formatTimeLog);
    const visiblePosts = postsRaw.filter((p) => isAdminUser(req.user) || visibleClientIds.has(p.clientId));

    const todayIst = (() => {
      try {
        return new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date());
      } catch {
        return new Date().toISOString().slice(0, 10);
      }
    })();
    const weekAgoStr = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

    const safeUsers = usersRaw.map((u) => {
      const uid = String(u._id);
      const online = isUserOnline(uid);
      return {
        id: uid,
        name: u.name,
        email: isAdminUser(req.user) ? u.email : "",
        role: u.role,
        jobTitle: u.jobTitle || "Team Member",
        assignedClients: u.assignedClients || [],
        isActive: Boolean(u.isActive),
        online,
        lastSeenAt: u.lastSeenAt || "",
        activeTodaySeconds: u.activeTodayDate === todayIst ? Number(u.activeTodaySeconds) || 0 : 0,
        activeTotalSeconds: Number(u.activeTotalSeconds) || 0,
      };
    });

    const projectNameMap = new Map(clientsRaw.map((c) => [c.id, { name: c.name, color: c.color || "#4f46e5" }]));

    const projects = visibleClients.map((c) => {
      const projTasks = tasks.filter((t) => t.clientId === c.id);
      const doneTasks = projTasks.filter((t) => t.stage === "done" || t.status === "completed").length;
      const inProgressTasks = projTasks.filter((t) => t.stage === "in-progress").length;
      const reviewTasks = projTasks.filter((t) => t.stage === "review").length;
      const todoTasks = projTasks.filter((t) => t.stage === "todo" || t.stage === "backlog").length;
      const projMilestones = milestones.filter((m) => m.clientId === c.id);
      const projHours = timeLogs
        .filter((l) => l.clientId === c.id)
        .reduce((acc, l) => acc + (Number(l.hours) || 0), 0);
      const projPosts = visiblePosts.filter((p) => p.clientId === c.id);
      const publishedPosts = projPosts.filter((p) => p.status === "published").length;
      const scheduledPosts = projPosts.filter((p) => p.status === "scheduled").length;
      const pendingApprovalPosts = projPosts.filter(
        (p) => p.status === "client-approval" || p.status === "internal-approval"
      ).length;
      const assignedUsers = safeUsers.filter(
        (u) => u.role === "super_admin" || u.role === "admin" || (u.assignedClients || []).includes(c.id)
      );
      const progressPct = projTasks.length > 0 ? Math.round((doneTasks / projTasks.length) * 100) : c.progress || 0;

      return {
        ...formatClient(c),
        totalTasks: projTasks.length,
        doneTasks,
        inProgressTasks,
        reviewTasks,
        todoTasks,
        openTasks: projTasks.length - doneTasks,
        progressPct,
        remainingPct: Math.max(0, 100 - progressPct),
        totalMilestones: projMilestones.length,
        completedMilestones: projMilestones.filter((m) => m.status === "completed").length,
        loggedHours: Number(projHours.toFixed(2)),
        totalPosts: projPosts.length,
        publishedPosts,
        scheduledPosts,
        pendingApprovalPosts,
        assignedUsers: assignedUsers.map((u) => ({
          id: u.id,
          name: u.name,
          role: u.role,
          jobTitle: u.jobTitle,
          online: u.online,
        })),
      };
    });

    const matchesUser = (entity, u) => {
      if (entity.assignedUserId && String(entity.assignedUserId) === u.id) return true;
      if (entity.userId && String(entity.userId) === u.id) return true;
      const uName = (u.name || "").trim().toLowerCase();
      const first = uName.split(/\s+/)[0] || "";
      const target = String(entity.assignee || entity.userName || "").trim().toLowerCase();
      if (!target || !uName) return false;
      return target === uName || (first.length >= 3 && target.startsWith(first));
    };

    const userStatsTarget = isAdminUser(req.user)
      ? safeUsers
      : safeUsers.filter((u) => u.id === String(req.user.id));

    const userWorkStats = userStatsTarget.map((u) => {
      const uTasks = tasks.filter((t) => matchesUser(t, u));
      const tasksDone = uTasks.filter((t) => t.stage === "done" || t.status === "completed").length;
      const tasksInProgress = uTasks.filter((t) => t.stage === "in-progress").length;
      const tasksReview = uTasks.filter((t) => t.stage === "review").length;
      const tasksOpen = uTasks.length - tasksDone;

      const uLogs = timeLogs.filter((l) => matchesUser(l, u));
      const loggedHoursTotal = uLogs.reduce((s, l) => s + (Number(l.hours) || 0), 0);
      const loggedHoursToday = uLogs
        .filter((l) => l.date === todayIst)
        .reduce((s, l) => s + (Number(l.hours) || 0), 0);
      const loggedHoursWeek = uLogs
        .filter((l) => l.date >= weekAgoStr)
        .reduce((s, l) => s + (Number(l.hours) || 0), 0);
      const billableHoursTotal = uLogs
        .filter((l) => l.billable)
        .reduce((s, l) => s + (Number(l.hours) || 0), 0);

      const uPosts = visiblePosts.filter((p) => matchesUser(p, u));
      const postsPublished = uPosts.filter((p) => p.status === "published").length;

      // Build per-project breakdown for this user
      const byProj = new Map();
      const touchProj = (cid) => {
        if (!cid) return null;
        if (!byProj.has(cid)) {
          const meta = projectNameMap.get(cid) || { name: cid, color: "#4f46e5" };
          byProj.set(cid, { clientId: cid, clientName: meta.name, color: meta.color, hours: 0, tasksDone: 0, tasksOpen: 0 });
        }
        return byProj.get(cid);
      };
      for (const t of uTasks) {
        const slot = touchProj(t.clientId);
        if (!slot) continue;
        if (t.stage === "done" || t.status === "completed") slot.tasksDone += 1;
        else slot.tasksOpen += 1;
      }
      for (const l of uLogs) {
        const slot = touchProj(l.clientId);
        if (!slot) continue;
        slot.hours = Number((slot.hours + (Number(l.hours) || 0)).toFixed(2));
      }

      return {
        id: u.id,
        name: u.name,
        role: u.role,
        jobTitle: u.jobTitle,
        online: u.online,
        lastSeenAt: u.lastSeenAt,
        activeTodaySeconds: u.activeTodaySeconds,
        activeTotalSeconds: u.activeTotalSeconds,
        loggedHoursToday: Number(loggedHoursToday.toFixed(2)),
        loggedHoursWeek: Number(loggedHoursWeek.toFixed(2)),
        loggedHoursTotal: Number(loggedHoursTotal.toFixed(2)),
        billableHoursTotal: Number(billableHoursTotal.toFixed(2)),
        logEntriesCount: uLogs.length,
        tasksTotal: uTasks.length,
        tasksDone,
        tasksInProgress,
        tasksReview,
        tasksOpen,
        completionPct: uTasks.length > 0 ? Math.round((tasksDone / uTasks.length) * 100) : 0,
        postsTotal: uPosts.length,
        postsPublished,
        projectBreakdown: Array.from(byProj.values()),
        recentLogs: uLogs.slice(0, 6),
      };
    });

    const teamMembers = teamRaw.map((m) => ({
      id: String(m._id),
      name: m.name,
      role: m.role,
      avatar: m.avatar,
      clients: m.clients || [],
      email: m.email || "",
    }));

    res.json({
      ok: true,
      projects,
      tasks,
      milestones,
      timeLogs,
      users: safeUsers,
      userWorkStats,
      teamMembers,
    });
  } catch (err) {
    next(err);
  }
});

// Create synced project (visible in both Main Social App and Project Management)
pmRouter.post("/projects", requireAdmin, async (req, res, next) => {
  try {
    const {
      name,
      industry = "Technology / Services",
      color = "#4f46e5",
      secondaryColor = "#0f172a",
      platforms = ["LinkedIn", "Instagram"],
      pmStatus = "active",
      pmPriority = "medium",
      pmLead = req.user?.name || "",
      pmStartDate = new Date().toISOString().slice(0, 10),
      pmDueDate = "",
      pmDescription = "",
      assignedUserIds = [],
    } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "Project name is required" });
    }

    const cleanName = String(name).trim();
    const id =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")
        .slice(0, 16) +
      "-" +
      Date.now().toString().slice(-3);

    const initials =
      cleanName
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2) || "PR";

    const created = await Client.create({
      id,
      name: cleanName,
      logo: initials,
      industry,
      platforms: Array.isArray(platforms) && platforms.length > 0 ? platforms : ["LinkedIn", "Instagram"],
      progress: 0,
      postsThisMonth: 20,
      status: "on-track",
      color,
      secondaryColor,
      pmStatus,
      pmPriority,
      pmLead,
      pmStartDate,
      pmDueDate,
      pmDescription,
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
        title: `${cleanName} — ${folder.slice(3)}`,
        content: pmDescription || `Project workspace notes for ${cleanName}.`,
      }))
    );

    await SocialAccount.insertMany(
      created.platforms.map((plat) => ({
        clientId: id,
        platform: plat,
        accountName: `${cleanName} (${plat})`,
        accountId: "",
        mode: "sandbox",
        encryptedCredentials: encryptJson({}),
        status: "connected",
      }))
    );

    if (Array.isArray(assignedUserIds) && assignedUserIds.length > 0) {
      const addedUsers = await syncProjectUsers(id, assignedUserIds);
      if (addedUsers.length > 0) {
        await createAndPushNotifications({
          recipientUsers: addedUsers,
          actor: req.user,
          type: "project_added",
          title: `Added to Project: ${cleanName}`,
          message: `${req.user?.name || "Admin"} assigned you to project ${cleanName}`,
          clientId: id,
          projectName: cleanName,
        });
      }
    }

    res.status(201).json({ ok: true, project: formatClient(created) });
  } catch (err) {
    next(err);
  }
});

pmRouter.patch("/projects/:id", async (req, res, next) => {
  try {
    const project = await Client.findOne({ id: req.params.id });
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!canAccessClient(req.user, project.id)) {
      return res.status(403).json({ error: "Access denied for this project" });
    }

    const {
      name,
      industry,
      color,
      pmStatus,
      pmPriority,
      pmLead,
      pmStartDate,
      pmDueDate,
      pmDescription,
      assignedUserIds,
    } = req.body || {};

    if (name !== undefined && isAdminUser(req.user)) project.name = String(name).trim() || project.name;
    if (industry !== undefined) project.industry = industry;
    if (color !== undefined) project.color = color;
    if (pmStatus !== undefined) project.pmStatus = pmStatus;
    if (pmPriority !== undefined) project.pmPriority = pmPriority;
    if (pmLead !== undefined) project.pmLead = pmLead;
    if (pmStartDate !== undefined) project.pmStartDate = pmStartDate;
    if (pmDueDate !== undefined) project.pmDueDate = pmDueDate;
    if (pmDescription !== undefined) project.pmDescription = pmDescription;
    await project.save();

    if (Array.isArray(assignedUserIds) && isAdminUser(req.user)) {
      const addedUsers = await syncProjectUsers(project.id, assignedUserIds);
      if (addedUsers.length > 0) {
        await createAndPushNotifications({
          recipientUsers: addedUsers,
          actor: req.user,
          type: "project_added",
          title: `Added to Project: ${project.name}`,
          message: `${req.user?.name || "Admin"} assigned you to project ${project.name}`,
          clientId: project.id,
          projectName: project.name,
        });
      }
    }

    res.json({ ok: true, project: formatClient(project) });
  } catch (err) {
    next(err);
  }
});

// Tasks (Kanban, Subtasks, Comments, Estimates)
pmRouter.post("/tasks", async (req, res, next) => {
  try {
    const {
      title,
      description = "",
      clientId = "",
      client = "",
      assignee = req.user?.name || "Team",
      assignedUserId = "",
      priority = "medium",
      due = "",
      startDate = "",
      stage = "todo",
      estimatedHours = 0,
      labels = [],
      milestoneId = "",
      subtasks = [],
    } = req.body || {};

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: "Task title is required" });
    }
    if (clientId && !canAccessClient(req.user, clientId)) {
      return res.status(403).json({ error: "Access denied for this project" });
    }

    let resolvedClientName = client;
    if (clientId && !resolvedClientName) {
      const c = await Client.findOne({ id: clientId }).select("name").lean();
      resolvedClientName = c?.name || clientId;
    }

    const matchedUser = await resolveAssigneeUser({ assignedUserId, assignee });
    const finalAssignedUserId = matchedUser ? String(matchedUser._id) : String(assignedUserId || "");
    const finalAssigneeName = matchedUser?.name || String(assignee || req.user?.name || "Team").trim();

    const cleanStage = VALID_STAGES.has(stage) ? stage : "todo";
    const id = `PM-${Date.now().toString().slice(-6)}`;
    const normSubtasks = Array.isArray(subtasks)
      ? subtasks
          .filter((s) => s && String(s.title || "").trim())
          .map((s, idx) => ({
            id: s.id || `sub-${Date.now()}-${idx}`,
            title: String(s.title).trim(),
            done: Boolean(s.done),
          }))
      : [];

    const created = await Task.create({
      id,
      title: String(title).trim(),
      description,
      client: resolvedClientName || "General",
      clientId: clientId || "",
      assignee: finalAssigneeName,
      assignedUserId: finalAssignedUserId,
      createdById: String(req.user?.id || ""),
      createdByName: req.user?.name || "Team",
      priority,
      due: due || "TBD",
      startDate,
      stage: cleanStage,
      status: cleanStage === "done" ? "completed" : "pending",
      estimatedHours: Number(estimatedHours) || 0,
      loggedHours: 0,
      labels: Array.isArray(labels) ? labels : [],
      milestoneId,
      subtasks: normSubtasks,
      comments: [],
    });

    if (matchedUser) {
      await createAndPushNotifications({
        recipientUsers: [matchedUser],
        actor: req.user,
        type: "task_assigned",
        title: `Task Assigned: ${created.title}`,
        message: `${req.user?.name || "Team"} assigned you "${created.title}" (${created.client} • Priority: ${created.priority} • Due: ${created.due})`,
        clientId: created.clientId,
        projectName: created.client,
        taskId: created.id,
      });
    }

    res.status(201).json({ ok: true, task: formatTask(created) });
  } catch (err) {
    next(err);
  }
});

pmRouter.patch("/tasks/:id", async (req, res, next) => {
  try {
    const task = await Task.findOne({ id: req.params.id });
    if (!task) return res.status(404).json({ error: "Task not found" });
    if (!canAccessPmTask(req.user, task)) {
      return res.status(403).json({ error: "Access denied for this task" });
    }

    const prevAssignedUserId = String(task.assignedUserId || "");
    const prevAssignee = String(task.assignee || "").trim().toLowerCase();

    const body = req.body || {};
    if (body.title !== undefined) task.title = String(body.title).trim() || task.title;
    if (body.description !== undefined) task.description = body.description;
    if (body.clientId !== undefined) {
      if (body.clientId && !canAccessClient(req.user, body.clientId)) {
        return res.status(403).json({ error: "Access denied for target project" });
      }
      task.clientId = body.clientId;
      if (body.client !== undefined) {
        task.client = body.client;
      } else if (body.clientId) {
        const c = await Client.findOne({ id: body.clientId }).select("name").lean();
        if (c?.name) task.client = c.name;
      } else {
        task.client = "General";
      }
    } else if (body.client !== undefined) {
      task.client = body.client;
    }

    let matchedAssigneeUser = null;
    if (body.assignee !== undefined || body.assignedUserId !== undefined) {
      matchedAssigneeUser = await resolveAssigneeUser({
        assignedUserId: body.assignedUserId !== undefined ? body.assignedUserId : task.assignedUserId,
        assignee: body.assignee !== undefined ? body.assignee : task.assignee,
      });
      if (matchedAssigneeUser) {
        task.assignedUserId = String(matchedAssigneeUser._id);
        task.assignee = matchedAssigneeUser.name;
      } else {
        if (body.assignee !== undefined) task.assignee = body.assignee;
        if (body.assignedUserId !== undefined) task.assignedUserId = String(body.assignedUserId || "");
      }
    }
    if (body.priority !== undefined) task.priority = body.priority;
    if (body.due !== undefined) task.due = body.due;
    if (body.startDate !== undefined) task.startDate = body.startDate;
    if (body.estimatedHours !== undefined) task.estimatedHours = Number(body.estimatedHours) || 0;
    if (body.labels !== undefined && Array.isArray(body.labels)) task.labels = body.labels;
    if (body.milestoneId !== undefined) task.milestoneId = body.milestoneId;
    if (body.subtasks !== undefined && Array.isArray(body.subtasks)) {
      task.subtasks = body.subtasks.map((s, idx) => ({
        id: s.id || `sub-${Date.now()}-${idx}`,
        title: String(s.title || "").trim(),
        done: Boolean(s.done),
      }));
    }

    if (body.stage !== undefined && VALID_STAGES.has(body.stage)) {
      task.stage = body.stage;
      task.status = body.stage === "done" ? "completed" : "pending";
    } else if (body.status !== undefined) {
      task.status = body.status;
      task.stage = body.status === "completed" ? "done" : task.stage === "done" ? "todo" : task.stage || "todo";
    }

    await task.save();

    const newAssignedId = String(task.assignedUserId || "");
    const newAssigneeLower = String(task.assignee || "").trim().toLowerCase();
    const assigneeChanged =
      (newAssignedId && newAssignedId !== prevAssignedUserId) ||
      (newAssigneeLower && newAssigneeLower !== prevAssignee);

    if (assigneeChanged && matchedAssigneeUser) {
      await createAndPushNotifications({
        recipientUsers: [matchedAssigneeUser],
        actor: req.user,
        type: "task_assigned",
        title: `Task Assigned: ${task.title}`,
        message: `${req.user?.name || "Team"} assigned you "${task.title}" (${task.client || "General"} • Due: ${task.due || "TBD"})`,
        clientId: task.clientId || "",
        projectName: task.client || "General",
        taskId: task.id,
      });
    }

    res.json({ ok: true, task: formatTask(task) });
  } catch (err) {
    next(err);
  }
});

pmRouter.post("/tasks/:id/comments", async (req, res, next) => {
  try {
    const task = await Task.findOne({ id: req.params.id });
    if (!task) return res.status(404).json({ error: "Task not found" });
    if (!canAccessPmTask(req.user, task)) {
      return res.status(403).json({ error: "Access denied for this task" });
    }
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ error: "Comment text is required" });

    task.comments = [
      ...(task.comments || []),
      {
        id: `cmt-${Date.now()}`,
        author: req.user?.name || "Team",
        text,
        createdAt: new Date().toISOString(),
      },
    ];
    await task.save();

    const assigneeUser = await resolveAssigneeUser({
      assignedUserId: task.assignedUserId,
      assignee: task.assignee,
    });
    if (assigneeUser && String(assigneeUser._id) !== String(req.user?.id)) {
      await createAndPushNotifications({
        recipientUsers: [assigneeUser],
        actor: req.user,
        type: "task_updated",
        title: `New Comment on Task: ${task.title}`,
        message: `${req.user?.name || "Team"}: ${text.slice(0, 140)}`,
        clientId: task.clientId || "",
        projectName: task.client || "General",
        taskId: task.id,
      });
    }

    res.status(201).json({ ok: true, task: formatTask(task) });
  } catch (err) {
    next(err);
  }
});

pmRouter.delete("/tasks/:id", async (req, res, next) => {
  try {
    const existing = await Task.findOne({ id: req.params.id }).lean();
    if (!existing) return res.status(404).json({ error: "Task not found" });
    if (!canAccessPmTask(req.user, existing)) {
      return res.status(403).json({ error: "Access denied for this task" });
    }
    await Task.deleteOne({ id: req.params.id });
    await TimeLog.deleteMany({ taskId: req.params.id }).catch(() => {});
    res.json({ ok: true, deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Milestones
pmRouter.post("/milestones", async (req, res, next) => {
  try {
    const {
      clientId,
      title,
      description = "",
      startDate = new Date().toISOString().slice(0, 10),
      dueDate = "",
      status = "in-progress",
      owner = req.user?.name || "Team",
      progress = 0,
    } = req.body || {};

    if (!clientId || !title) {
      return res.status(400).json({ error: "Project (clientId) and milestone title are required" });
    }
    if (!canAccessClient(req.user, clientId)) {
      return res.status(403).json({ error: "Access denied for this project" });
    }
    const client = await Client.findOne({ id: clientId }).select("name").lean();
    const created = await Milestone.create({
      id: `MS-${Date.now().toString().slice(-6)}`,
      clientId,
      clientName: client?.name || clientId,
      title: String(title).trim(),
      description,
      startDate,
      dueDate,
      status,
      owner,
      progress: Math.min(100, Math.max(0, Number(progress) || 0)),
    });

    res.status(201).json({ ok: true, milestone: formatMilestone(created) });
  } catch (err) {
    next(err);
  }
});

pmRouter.patch("/milestones/:id", async (req, res, next) => {
  try {
    const ms = await Milestone.findOne({ id: req.params.id });
    if (!ms) return res.status(404).json({ error: "Milestone not found" });
    if (!canAccessClient(req.user, ms.clientId)) {
      return res.status(403).json({ error: "Access denied for this milestone" });
    }

    const body = req.body || {};
    if (body.title !== undefined) ms.title = String(body.title).trim() || ms.title;
    if (body.description !== undefined) ms.description = body.description;
    if (body.startDate !== undefined) ms.startDate = body.startDate;
    if (body.dueDate !== undefined) ms.dueDate = body.dueDate;
    if (body.status !== undefined) ms.status = body.status;
    if (body.owner !== undefined) ms.owner = body.owner;
    if (body.progress !== undefined) ms.progress = Math.min(100, Math.max(0, Number(body.progress) || 0));
    await ms.save();

    res.json({ ok: true, milestone: formatMilestone(ms) });
  } catch (err) {
    next(err);
  }
});

pmRouter.delete("/milestones/:id", async (req, res, next) => {
  try {
    const ms = await Milestone.findOne({ id: req.params.id }).lean();
    if (!ms) return res.status(404).json({ error: "Milestone not found" });
    if (!canAccessClient(req.user, ms.clientId)) {
      return res.status(403).json({ error: "Access denied for this milestone" });
    }
    await Milestone.deleteOne({ id: req.params.id });
    await Task.updateMany({ milestoneId: req.params.id }, { $set: { milestoneId: "" } }).catch(() => {});
    res.json({ ok: true, deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

// Time Logs / Timesheets
pmRouter.post("/timelogs", async (req, res, next) => {
  try {
    const {
      clientId,
      taskId = "",
      hours,
      date = new Date().toISOString().slice(0, 10),
      note = "",
      billable = true,
      userName = req.user?.name || "Team",
    } = req.body || {};

    const numHours = Number(hours);
    if (!clientId || !Number.isFinite(numHours) || numHours <= 0) {
      return res.status(400).json({ error: "Valid project and positive hours (> 0) are required" });
    }
    if (!canAccessClient(req.user, clientId)) {
      return res.status(403).json({ error: "Access denied for this project" });
    }

    const [client, task] = await Promise.all([
      Client.findOne({ id: clientId }).select("name").lean(),
      taskId ? Task.findOne({ id: taskId }).select("title").lean() : Promise.resolve(null),
    ]);

    const created = await TimeLog.create({
      id: `TL-${Date.now().toString().slice(-6)}`,
      clientId,
      clientName: client?.name || clientId,
      taskId: taskId || "",
      taskTitle: task?.title || "",
      userId: req.user?.id || "",
      userName,
      hours: Number(numHours.toFixed(2)),
      date,
      note,
      billable: billable !== false,
    });

    if (taskId) await recalculateTaskLoggedHours(taskId);
    res.status(201).json({ ok: true, timeLog: formatTimeLog(created) });
  } catch (err) {
    next(err);
  }
});

pmRouter.delete("/timelogs/:id", async (req, res, next) => {
  try {
    const existing = await TimeLog.findOne({ id: req.params.id }).lean();
    if (!existing) return res.status(404).json({ error: "Time log not found" });
    if (!canAccessClient(req.user, existing.clientId)) {
      return res.status(403).json({ error: "Access denied" });
    }
    await TimeLog.deleteOne({ id: req.params.id });
    if (existing.taskId) await recalculateTaskLoggedHours(existing.taskId);
    res.json({ ok: true, deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});
