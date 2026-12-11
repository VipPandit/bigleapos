import { AsyncLocalStorage } from "node:async_hooks";

// Concurrency-safe in-memory live AI progress & step duration tracker.
const aiJobs = new Map();
const jobStore = new AsyncLocalStorage();
const MAX_JOBS = 200;

function cleanupOldJobs() {
  if (aiJobs.size <= MAX_JOBS) return;
  const entries = Array.from(aiJobs.entries()).sort((a, b) => a[1].startedAt - b[1].startedAt);
  for (const [id] of entries.slice(0, aiJobs.size - MAX_JOBS)) {
    aiJobs.delete(id);
  }
}

export function activeAiJobId(explicitJobId = "") {
  return explicitJobId || jobStore.getStore() || "";
}

export function startAiJob(jobId, { label = "AI Task", totalSteps = 1 } = {}) {
  if (!jobId) return;
  cleanupOldJobs();
  aiJobs.set(jobId, {
    jobId,
    label,
    status: "running",
    startedAt: Date.now(),
    finishedAt: null,
    totalDurationMs: 0,
    totalSteps: Math.max(1, totalSteps),
    steps: [],
    summary: "",
    error: "",
  });
}

export function setAiTotalSteps(totalSteps, explicitJobId = "") {
  const id = activeAiJobId(explicitJobId);
  const job = id ? aiJobs.get(id) : null;
  if (!job) return;
  job.totalSteps = Math.max(1, totalSteps);
}

export function reportAiStep(stepLabel, explicitJobId = "") {
  const id = activeAiJobId(explicitJobId);
  const job = id ? aiJobs.get(id) : null;
  if (!job) return;
  const now = Date.now();
  const prev = job.steps[job.steps.length - 1];
  if (prev && prev.status === "running") {
    prev.status = "done";
    prev.finishedAt = now;
    prev.durationMs = now - prev.startedAt;
  }
  job.steps.push({
    index: job.steps.length + 1,
    label: stepLabel,
    status: "running",
    startedAt: now,
    finishedAt: null,
    durationMs: 0,
    detail: "",
  });
}

export function finishAiStep(detail = "", explicitJobId = "") {
  const id = activeAiJobId(explicitJobId);
  const job = id ? aiJobs.get(id) : null;
  if (!job) return;
  const cur = job.steps[job.steps.length - 1];
  if (cur && cur.status === "running") {
    const now = Date.now();
    cur.status = "done";
    cur.finishedAt = now;
    cur.durationMs = now - cur.startedAt;
    if (detail) cur.detail = detail;
  }
}

export function completeAiJob(summary = "", explicitJobId = "") {
  const id = activeAiJobId(explicitJobId);
  const job = id ? aiJobs.get(id) : null;
  if (!job) return;
  const now = Date.now();
  const cur = job.steps[job.steps.length - 1];
  if (cur && cur.status === "running") {
    cur.status = "done";
    cur.finishedAt = now;
    cur.durationMs = now - cur.startedAt;
  }
  job.status = "done";
  job.finishedAt = now;
  job.totalDurationMs = now - job.startedAt;
  if (summary) job.summary = summary;
}

export function failAiJob(errorMsg = "Failed", explicitJobId = "") {
  const id = activeAiJobId(explicitJobId);
  const job = id ? aiJobs.get(id) : null;
  if (!job) return;
  const now = Date.now();
  const cur = job.steps[job.steps.length - 1];
  if (cur && cur.status === "running") {
    cur.status = "error";
    cur.finishedAt = now;
    cur.durationMs = now - cur.startedAt;
  }
  job.status = "error";
  job.finishedAt = now;
  job.totalDurationMs = now - job.startedAt;
  job.error = String(errorMsg || "AI task failed");
}

export async function runWithAiProgress(reqOrJobId, opts, fn) {
  const jobId =
    typeof reqOrJobId === "string"
      ? reqOrJobId
      : reqOrJobId?.get?.("x-ai-job-id") || reqOrJobId?.body?.jobId || "";
  if (!jobId) return fn();

  startAiJob(jobId, opts);
  return jobStore.run(jobId, async () => {
    try {
      const result = await fn();
      completeAiJob("", jobId);
      const snapshot = getAiJob(jobId);
      if (result && typeof result === "object" && !Array.isArray(result) && snapshot) {
        return { ...result, progress: snapshot };
      }
      return result;
    } catch (err) {
      failAiJob(err?.message || "AI request failed", jobId);
      throw err;
    }
  });
}

export function getAiJob(jobId) {
  const job = aiJobs.get(jobId);
  if (!job) return null;
  const now = Date.now();
  const doneCount = job.steps.filter((s) => s.status === "done").length;
  const runningStep = job.steps.find((s) => s.status === "running");
  const totalSteps = Math.max(job.totalSteps, job.steps.length, 1);
  const rawPct =
    job.status === "done"
      ? 100
      : Math.min(95, Math.round(((doneCount + (runningStep ? 0.35 : 0)) / totalSteps) * 100));

  return {
    jobId: job.jobId,
    label: job.label,
    status: job.status,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    elapsedMs: job.finishedAt ? job.totalDurationMs : now - job.startedAt,
    totalDurationMs: job.finishedAt ? job.totalDurationMs : now - job.startedAt,
    completedSteps: doneCount,
    totalSteps,
    percent: rawPct,
    currentStep: runningStep?.label || job.steps[job.steps.length - 1]?.label || job.label,
    steps: job.steps.map((s) => ({
      index: s.index,
      label: s.label,
      status: s.status,
      durationMs: s.finishedAt ? s.durationMs : now - s.startedAt,
      detail: s.detail || "",
    })),
    summary: job.summary || "",
    error: job.error || "",
  };
}
