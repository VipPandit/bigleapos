import cron from "node-cron";
import { Client, Post, Task, TaskReminder, Workflow } from "../models/index.js";
import { dispatchPostPublish } from "./publishers/index.js";
import { sendApprovalReminder } from "./notifications.js";
import { createAndPushNotifications, emitWorkspaceUpdate, pushToUsers } from "./realtime.js";
import { checkAndAutoOffloadAtThreshold } from "./cloudinaryStorage.js";

const inProgress = new Set();

const schedulerState = {
  running: false,
  intervalMs: 15000,
  lastTickAt: null,
  totalTicks: 0,
  lastPublishedCount: 0,
  lastErrors: [],
};

let timerHandle = null;
let reminderTimerHandle = null;
let storageWatchdogHandle = null;
let dailyCronTask = null;

export async function runTaskReminderCheck() {
  const nowIso = new Date().toISOString();
  const dueList = await TaskReminder.find({
    triggered: false,
    status: { $in: ["pending", "snoozed"] },
    remindAt: { $lte: nowIso },
  })
    .limit(50)
    .lean();

  if (dueList.length === 0) return { triggeredCount: 0 };

  let triggeredCount = 0;
  for (const item of dueList) {
    const updated = await TaskReminder.findOneAndUpdate(
      { id: item.id, triggered: false },
      { $set: { triggered: true, status: "ringing", triggeredAt: nowIso } },
      { new: true }
    ).lean();
    if (!updated) continue;

    triggeredCount += 1;
    const formatted = {
      id: updated.id,
      userId: updated.userId,
      userName: updated.userName || "",
      title: updated.title,
      note: updated.note || "",
      dateStr: updated.dateStr,
      hour12: updated.hour12,
      minute: updated.minute,
      ampm: updated.ampm,
      time24: updated.time24,
      timezone: updated.timezone || "Asia/Kolkata",
      remindAt: updated.remindAt,
      repeat: updated.repeat || "once",
      status: updated.status,
      triggered: true,
      triggeredAt: updated.triggeredAt || nowIso,
    };

    const timeLabel = `${updated.hour12}:${String(updated.minute).padStart(2, "0")} ${updated.ampm}`;
    await createAndPushNotifications({
      recipientUsers: [{ _id: updated.userId, name: updated.userName || "Team" }],
      actor: null,
      type: "task_reminder",
      title: `Task Alarm: ${updated.title}`,
      message: `${updated.dateStr} • ${timeLabel}${updated.note ? ` — ${updated.note}` : ""}`,
      clientId: updated.clientId || "",
      taskId: updated.taskId || "",
    }).catch(() => {});

    pushToUsers([String(updated.userId)], "task_reminder_alarm", formatted);
    pushToUsers([String(updated.userId)], "workspace_updated", {
      entity: "reminders",
      reminderId: updated.id,
      at: nowIso,
    });
  }

  return { triggeredCount };
}

export async function runSchedulerTick() {
  schedulerState.lastTickAt = new Date().toISOString();
  schedulerState.totalTicks += 1;

  const nowIso = new Date().toISOString();
  const pausedIds = new Set((await Client.find({ publishingPaused: true }, { id: 1 }).lean()).map((c) => c.id));
  const duePosts = await Post.find({ status: "scheduled", scheduledAt: { $lte: nowIso } })
    .sort({ scheduledAt: 1 })
    .lean();

  const results = [];
  for (const post of duePosts) {
    if (pausedIds.has(post.clientId)) continue;
    if (inProgress.has(post.id)) continue;
    inProgress.add(post.id);
    try {
      const outcome = await dispatchPostPublish(post.id);
      results.push({ postId: post.id, status: "published", outcome });
    } catch (err) {
      const msg = err?.message || String(err);
      schedulerState.lastErrors = [
        { postId: post.id, error: msg, at: new Date().toISOString() },
        ...schedulerState.lastErrors.slice(0, 9),
      ];
      results.push({ postId: post.id, status: "failed", error: msg });
    } finally {
      inProgress.delete(post.id);
    }
  }

  schedulerState.lastPublishedCount = results.filter((r) => r.status === "published").length;
  if (results.length > 0) {
    emitWorkspaceUpdate("posts", { source: "scheduler" });
  }
  return {
    tickAt: schedulerState.lastTickAt,
    checkedDue: duePosts.length,
    results,
  };
}

export async function checkApprovalEscalations() {
  const pending = await Post.find({ status: "client-approval", approvalRequestedAt: { $ne: null } });
  const now = Date.now();
  let reminded = 0;
  let escalated = 0;

  for (const p of pending) {
    const requestedAt = new Date(p.approvalRequestedAt).getTime();
    if (Number.isNaN(requestedAt)) continue;
    const hoursElapsed = (now - requestedAt) / 3600000;

    if (hoursElapsed >= 24 && !p.reminder24hSent) {
      await sendApprovalReminder(p, "24h_reminder").catch(() => {});
      p.reminder24hSent = true;
      await p.save();
      await Workflow.updateOne({ id: "WF-15" }, { $inc: { runs: 1 }, $set: { lastRun: "Just now" } });
      reminded++;
    }

    if (hoursElapsed >= 48 && !p.escalated48h) {
      p.escalated48h = true;
      await p.save();
      await Task.create({
        id: `T-ESC-${Date.now().toString().slice(-4)}`,
        title: `Escalate client approval: ${p.id}`,
        client: p.clientName,
        clientId: p.clientId,
        postId: p.id,
        assignee: "Vikram S.",
        priority: "high",
        due: "Today",
        status: "pending",
      });
      escalated++;
    }
  }

  return { reminded, escalated };
}

export function startScheduler() {
  if (schedulerState.running) return;
  schedulerState.running = true;

  timerHandle = setInterval(() => {
    runSchedulerTick().catch((err) => {
      console.error("[Scheduler tick error]", err);
    });
  }, schedulerState.intervalMs);

  // Check personal per-user task reminders every 5 seconds so alarms ring right on time
  reminderTimerHandle = setInterval(() => {
    runTaskReminderCheck().catch((err) => {
      console.error("[Task Reminder check error]", err);
    });
  }, 5000);

  // Automatic MongoDB 80% threshold watchdog: shifts media/logs to Cloudinary every 5 minutes
  storageWatchdogHandle = setInterval(() => {
    checkAndAutoOffloadAtThreshold({ thresholdPct: 80, reason: "scheduler_watchdog" }).catch((err) => {
      console.error("[Storage Watchdog error]", err);
    });
  }, 5 * 60 * 1000);

  setTimeout(() => {
    runSchedulerTick().catch(() => {});
    runTaskReminderCheck().catch(() => {});
  }, 2000);

  dailyCronTask = cron.schedule("0 * * * *", () => {
    checkApprovalEscalations().catch(() => {});
  });
}

export function stopScheduler() {
  schedulerState.running = false;
  if (timerHandle) clearInterval(timerHandle);
  if (reminderTimerHandle) clearInterval(reminderTimerHandle);
  if (storageWatchdogHandle) clearInterval(storageWatchdogHandle);
  if (dailyCronTask) dailyCronTask.stop();
}

export async function getSchedulerStatus() {
  const nextUp = await Post.find({ status: "scheduled" })
    .sort({ scheduledAt: 1 })
    .limit(5)
    .select("id clientName platform topic scheduledDate scheduledTime scheduledAt")
    .lean();
  return {
    ...schedulerState,
    inProgress: Array.from(inProgress),
    nextScheduled: nextUp,
  };
}
