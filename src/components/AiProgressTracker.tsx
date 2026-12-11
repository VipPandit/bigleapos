import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Clock, Loader2, Sparkles, X } from "lucide-react";
import { apiUrl, getAuthToken } from "../lib/api";

export interface AiStepEntry {
  index: number;
  label: string;
  status: "running" | "done" | "error";
  durationMs: number;
  detail?: string;
}

export interface AiTrackedJob {
  jobId: string;
  label: string;
  status: "running" | "done" | "error";
  startedAt: number;
  finishedAt?: number | null;
  elapsedMs: number;
  totalDurationMs: number;
  completedSteps: number;
  totalSteps: number;
  percent: number;
  currentStep: string;
  steps: AiStepEntry[];
  error?: string;
}

function formatDuration(ms: number) {
  if (!ms || ms < 0) return "0.0s";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function AiProgressTracker() {
  const [jobs, setJobs] = useState<AiTrackedJob[]>([]);
  const [expanded, setExpanded] = useState(true);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const onStart = (e: Event) => {
      const { jobId, label, totalSteps = 1 } = (e as CustomEvent<any>).detail || {};
      if (!jobId) return;
      setHidden(false);
      setExpanded(true);
      setJobs((prev) => [
        {
          jobId,
          label: label || "AI Query",
          status: "running",
          startedAt: Date.now(),
          elapsedMs: 0,
          totalDurationMs: 0,
          completedSteps: 0,
          totalSteps: Math.max(1, totalSteps),
          percent: 8,
          currentStep: "Starting AI request...",
          steps: [],
        },
        ...prev.slice(0, 5),
      ]);
    };

    const onFinish = (e: Event) => {
      const { jobId, progress, durationMs } = (e as CustomEvent<any>).detail || {};
      if (!jobId) return;
      setJobs((prev) =>
        prev.map((j) =>
          j.jobId === jobId
            ? {
              ...j,
              ...(progress || {}),
              status: "done",
              finishedAt: Date.now(),
              totalDurationMs: progress?.totalDurationMs || durationMs || Date.now() - j.startedAt,
              elapsedMs: progress?.elapsedMs || durationMs || Date.now() - j.startedAt,
              percent: 100,
            }
            : j
        )
      );
    };

    const onError = (e: Event) => {
      const { jobId, error, progress, durationMs } = (e as CustomEvent<any>).detail || {};
      if (!jobId) return;
      setJobs((prev) =>
        prev.map((j) =>
          j.jobId === jobId
            ? {
              ...j,
              ...(progress || {}),
              status: "error",
              finishedAt: Date.now(),
              totalDurationMs: progress?.totalDurationMs || durationMs || Date.now() - j.startedAt,
              elapsedMs: progress?.elapsedMs || durationMs || Date.now() - j.startedAt,
              error: error || progress?.error || "AI query failed",
            }
            : j
        )
      );
    };

    window.addEventListener("bigleap:ai-start", onStart);
    window.addEventListener("bigleap:ai-finish", onFinish);
    window.addEventListener("bigleap:ai-error", onError);
    return () => {
      window.removeEventListener("bigleap:ai-start", onStart);
      window.removeEventListener("bigleap:ai-finish", onFinish);
      window.removeEventListener("bigleap:ai-error", onError);
    };
  }, []);

  // Tick local elapsed clock every 150ms & poll backend progress every 450ms for running jobs
  const hasRunning = jobs.some((j) => j.status === "running");
  useEffect(() => {
    if (!hasRunning) return;
    const tickTimer = setInterval(() => {
      setJobs((prev) =>
        prev.map((j) => (j.status === "running" ? { ...j, elapsedMs: Date.now() - j.startedAt } : j))
      );
    }, 150);

    const pollTimer = setInterval(async () => {
      const token = getAuthToken();
      const runningIds = jobs.filter((j) => j.status === "running").map((j) => j.jobId);
      for (const jobId of runningIds) {
        try {
          const res = await fetch(apiUrl(`/api/ai/progress/${encodeURIComponent(jobId)}`), {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (!res.ok) continue;
          const snap = await res.json();
          setJobs((prev) =>
            prev.map((j) =>
              j.jobId === jobId && j.status === "running"
                ? {
                  ...j,
                  ...snap,
                  elapsedMs: Math.max(snap.elapsedMs || 0, Date.now() - j.startedAt),
                }
                : j
            )
          );
        } catch {
          // ignore transient poll errors
        }
      }
    }, 450);

    return () => {
      clearInterval(tickTimer);
      clearInterval(pollTimer);
    };
  }, [hasRunning, jobs.length]);

  if (hidden || jobs.length === 0) return null;

  const activeCount = jobs.filter((j) => j.status === "running").length;
  const latest = jobs[0];

  return (
    <div className="fixed bottom-4 right-4 z-[75] w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {activeCount > 0 ? (
            <Loader2 className="h-4 w-4 text-violet-400 animate-spin shrink-0" />
          ) : latest.status === "error" ? (
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
          ) : (
            <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
          )}
          <span className="text-xs font-bold truncate">
            {activeCount > 0
              ? `AI Working (${activeCount} active) • ${formatDuration(latest.elapsedMs)}`
              : `Last AI Task • ${formatDuration(latest.totalDurationMs || latest.elapsedMs)}`}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="p-1 rounded hover:bg-white/10 text-slate-300"
            title={expanded ? "Minimize" : "Expand"}
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setHidden(true)}
            className="p-1 rounded hover:bg-white/10 text-slate-300"
            title="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
          {jobs.map((job) => (
            <div key={job.jobId} className="p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 truncate">{job.label}</span>
                <span
                  className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold shrink-0 ${job.status === "error"
                    ? "text-red-600"
                    : job.status === "done"
                      ? "text-emerald-700"
                      : "text-violet-700"
                    }`}
                >
                  <Clock className="h-3 w-3" />
                  {formatDuration(job.status === "running" ? job.elapsedMs : job.totalDurationMs || job.elapsedMs)}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${job.status === "error"
                      ? "bg-red-500"
                      : job.status === "done"
                        ? "bg-emerald-500"
                        : "bg-gradient-to-r from-violet-600 to-indigo-600"
                      }`}
                    style={{ width: `${job.status === "done" ? 100 : Math.max(8, job.percent)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="truncate">{job.status === "error" ? job.error : job.currentStep}</span>
                  <span className="font-semibold shrink-0 ml-2">
                    {job.completedSteps}/{job.totalSteps} ({job.status === "done" ? 100 : job.percent}%)
                  </span>
                </div>
              </div>

              {/* Step-by-Step Timing Breakdown */}
              {job.steps.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-slate-100">
                  {job.steps.map((st) => (
                    <div key={st.index} className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {st.status === "done" ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                        ) : st.status === "error" ? (
                          <AlertCircle className="h-3 w-3 text-red-600 shrink-0" />
                        ) : (
                          <Loader2 className="h-3 w-3 text-violet-600 animate-spin shrink-0" />
                        )}
                        <span className="truncate text-slate-700">{st.label}</span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">
                        {formatDuration(st.durationMs)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
