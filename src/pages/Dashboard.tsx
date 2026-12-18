import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, ProgressBar, PlatformIcon } from "../components/ui";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { Users, FileText, Send, Clock, ArrowRight, Sparkles, Image as ImageIcon, Calendar, FolderKanban, Database, UploadCloud, AlertTriangle, RefreshCw } from "lucide-react";

function formatMb(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const QUICK_STEPS = [
  { step: "1", title: "Brand & Logo", desc: "Upload logo, colors & files", icon: Sparkles },
  { step: "2", title: "Calendar Plan", desc: "Plan & customize dates/topics", icon: Calendar },
  { step: "3", title: "Posts Copy", desc: "Title, Description & #Hashtags", icon: FileText },
  { step: "4", title: "Images & Prompt", desc: "Guided images with logo", icon: ImageIcon },
  { step: "5", title: "Approve & Post", desc: "Review & auto-publish", icon: Send },
];

// Instant memory cache so switching back to Home paints in 0ms while refreshing silently
let cachedDashboardData: any = null;
let cachedCloudStatus: any = null;

export function Dashboard({
  user,
  onOpenProject,
  onGoToProjects,
  onOpenProjectManagement,
  onOpenSettings,
}: {
  user?: any;
  onOpenProject?: (clientId: string) => void;
  onGoToProjects?: () => void;
  onOpenProjectManagement?: () => void;
  onOpenSettings?: () => void;
}) {
  const [data, setData] = useState<any>(() => cachedDashboardData);
  const [cloudStatus, setCloudStatus] = useState<any>(() => cachedCloudStatus);
  const [migratingCloud, setMigratingCloud] = useState(false);
  const [migrationMsg, setMigrationMsg] = useState<string | null>(null);
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";

  async function refreshStorage() {
    if (!isAdmin) return;
    try {
      const st = await api.getCloudinaryStatus();
      cachedCloudStatus = st;
      setCloudStatus(st);
    } catch {}
  }

  useEffect(() => {
    api
      .getDashboard()
      .then((res) => {
        cachedDashboardData = res;
        setData(res);
      })
      .catch(() => {});
    if (isAdmin) {
      refreshStorage();
    }
  }, [isAdmin]);

  useWorkspaceSync(["*"], () => {
    api
      .getDashboard()
      .then((res) => {
        cachedDashboardData = res;
        setData(res);
      })
      .catch(() => {});
    if (isAdmin) void refreshStorage();
  });

  useEffect(() => {
    if (!isAdmin || !cloudStatus?.migration?.inProgress) return;
    const id = window.setInterval(() => {
      refreshStorage();
    }, 3000);
    return () => window.clearInterval(id);
  }, [isAdmin, cloudStatus?.migration?.inProgress]);

  async function handleQuickMigrate() {
    setMigratingCloud(true);
    setMigrationMsg(null);
    try {
      const res = await api.migrateToCloudinary(true);
      setCloudStatus((prev: any) => ({
        ...(prev || {}),
        usage: res.usage ?? prev?.usage,
        gridfs: res.gridfs ?? prev?.gridfs,
        mongoStats: res.mongoStats ?? prev?.mongoStats,
        migration: res.migration ?? prev?.migration,
      }));
      const s = res.summary || {};
      if (res.inProgress || res.migration?.inProgress) {
        setMigrationMsg(
          `Background migration running (no timeout) — moved so far: Chat ${s.migratedChatFiles || 0}, Media ${
            s.migratedPostMedia || 0
          }, Client ${s.migratedClientFiles || 0}, Freed: ${s.freedGridFsEntries || 0}...`
        );
      } else {
        setMigrationMsg(
          `Done: Chat ${s.migratedChatFiles || 0}, Media ${s.migratedPostMedia || 0}, History ${
            s.migratedContentVersions || 0
          }, Client ${s.migratedClientFiles || 0} moved • Freed GridFS: ${s.freedGridFsEntries || 0} • Failed: ${
            s.failed || 0
          }${Array.isArray(s.errors) && s.errors.length ? ` (${s.errors[0]})` : ""}`
        );
      }
    } catch (err: any) {
      setMigrationMsg(err?.message || "Cloudinary migration failed.");
    } finally {
      setMigratingCloud(false);
    }
  }

  const isInitialLoading = data === null;
  const stats = data?.stats || {
    activeClients: 0,
    contentThisMonth: 0,
    published: 0,
    pendingClientApprovals: 0,
    approvedScheduled: 0,
  };

  const clients = data?.clients || [];
  const recentPosts = data?.recentPosts || [];

  return (
    <div className="p-5 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Welcome Banner + Direct Action */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-900 p-6 md:p-7 text-white flex flex-wrap items-center justify-between gap-4 shadow-lg shadow-indigo-950/15 border border-white/10">
        <div className="relative z-10">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-violet-200 text-[11px] font-semibold mb-2 backdrop-blur-xs border border-white/10">
            <Sparkles className="h-3 w-3" />
            Workspace Overview
          </div>
          <h2 className="text-2xl md:text-[26px] font-bold tracking-tight">Welcome, {user?.name || "Team"}</h2>
          <p className="text-indigo-200/90 mt-1 text-sm">
            {isInitialLoading
              ? "Syncing your projects, approvals and scheduled posts..."
              : isAdmin
              ? `Currently ${stats.activeClients} project(s), ${stats.pendingClientApprovals} pending approvals, and ${stats.approvedScheduled} scheduled posts.`
              : `You have ${stats.activeClients} assigned project(s) and ${stats.approvedScheduled} scheduled posts.`}
          </p>
        </div>
        <div className="relative z-10 flex flex-wrap items-center gap-2.5">
          {onOpenProjectManagement && (
            <a
              href="/projectmanagament"
              onClick={(e) => {
                e.preventDefault();
                onOpenProjectManagement();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-white font-semibold text-sm hover:bg-emerald-400 shadow-sm shadow-emerald-950/20 transition-all active:scale-[0.98] cursor-pointer"
            >
              <FolderKanban className="h-4 w-4" />
              Project Management
            </a>
          )}
          <button
            type="button"
            onClick={() => onGoToProjects?.()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-slate-900 font-semibold text-sm hover:bg-indigo-50 shadow-sm transition-all active:scale-[0.98] cursor-pointer"
          >
            Open Projects Workspace
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick Start 5-Step Workflow Guide */}
      <Card className="p-5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
          Quick Start Workflow
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {QUICK_STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.step}
                onClick={() => onGoToProjects?.()}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 hover:bg-violet-50/60 hover:border-violet-300 hover:-translate-y-0.5 hover:shadow-xs p-3.5 transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="h-6 w-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {s.step}
                  </span>
                  <Icon className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">{s.title}</span>
                </div>
                <div className="text-[11px] text-slate-500">{s.desc}</div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Admin MongoDB -> Cloudinary Storage Alert (shown only when keys missing or GridFS/usage high) */}
      {isAdmin &&
        cloudStatus &&
        (!cloudStatus.configured ||
          (cloudStatus.gridfs?.totalFiles || 0) > 0 ||
          (cloudStatus.mongoStats?.mediaGridFsBytes || 0) > 512 * 1024 ||
          (cloudStatus.mongoStats?.usedPct || 0) > 50 ||
          Boolean(migrationMsg)) && (
          <Card className="p-4 border-amber-300 bg-amber-50/70">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-[260px]">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
                  {!cloudStatus.configured ? (
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  ) : (
                    <Database className="h-4 w-4 text-amber-700 shrink-0" />
                  )}
                  <span>
                    {!cloudStatus.configured
                      ? "Cloudinary Is Not Connected on Live Server — Media Is Currently Saved in MongoDB"
                      : `MongoDB Atlas: ${formatMb(cloudStatus.mongoStats?.effectiveUsedBytes || cloudStatus.mongoStats?.totalUsedBytes || 0)} / 512 MB (${
                          cloudStatus.mongoStats?.usedPct ?? 0
                        }%) • Auto-Offload ≥ 80% Active`}
                  </span>
                </div>
                <div className="text-xs text-amber-900">
                  {!cloudStatus.configured ? (
                    <span>
                      Save your Cloud Name, API Key, and API Secret in Settings → Cloudinary; as soon as you save, all existing media (
                      {formatMb(cloudStatus.mongoStats?.mediaGridFsBytes || cloudStatus.gridfs?.totalBytes || 0)}) will be
                      moved to Cloudinary with zero data loss.
                    </span>
                  ) : (
                    <span>
                      MongoDB GridFS Media: <b>{cloudStatus.gridfs?.totalFiles ?? 0} files</b> (
                      <b>{formatMb(cloudStatus.mongoStats?.mediaGridFsBytes || cloudStatus.gridfs?.totalBytes || 0)}</b>) •
                      Text Collections: <b>{formatMb(cloudStatus.mongoStats?.textAndAppBytes || 0)}</b>
                      {Array.isArray(cloudStatus.mongoStats?.topCollections) &&
                        cloudStatus.mongoStats.topCollections.length > 0 && (
                          <span>
                            {" "}
                            • Top:{" "}
                            {cloudStatus.mongoStats.topCollections
                              .slice(0, 3)
                              .map((c: any) => `${c.name} (${formatMb(c.dataBytes)})`)
                              .join(", ")}
                          </span>
                        )}
                    </span>
                  )}
                </div>
                {cloudStatus.migration?.inProgress && cloudStatus.migration?.liveProgress && (
                  <div className="text-xs font-semibold text-indigo-800 pt-1">
                    Moving in background — Chat: {cloudStatus.migration.liveProgress.migratedChatFiles}, Media:{" "}
                    {cloudStatus.migration.liveProgress.migratedPostMedia}, Client:{" "}
                    {cloudStatus.migration.liveProgress.migratedClientFiles}, Freed:{" "}
                    {cloudStatus.migration.liveProgress.freedGridFsEntries}
                    {cloudStatus.migration.liveProgress.failed > 0
                      ? `, Failed: ${cloudStatus.migration.liveProgress.failed}`
                      : ""}
                  </div>
                )}
                {!cloudStatus.migration?.inProgress && migrationMsg && (
                  <div className="text-xs font-semibold text-emerald-900 pt-1">{migrationMsg}</div>
                )}
                {cloudStatus.migration?.lastUploadError && (
                  <div className="text-[11px] font-mono text-rose-700 pt-0.5">
                    Last Cloudinary notice: {cloudStatus.migration.lastUploadError}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={refreshStorage}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-white text-amber-900 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
                {!cloudStatus.configured ? (
                  <button
                    type="button"
                    onClick={() => onOpenSettings?.()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
                  >
                    Open Cloudinary Settings
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleQuickMigrate}
                    disabled={migratingCloud || Boolean(cloudStatus.migration?.inProgress)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    {migratingCloud || cloudStatus.migration?.inProgress
                      ? "Moving to Cloudinary..."
                      : "Move Old Media → Cloudinary Now"}
                  </button>
                )}
              </div>
            </div>
          </Card>
        )}

      {/* Clean 4 Key Numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3.5 hover:border-slate-300/80 hover:shadow-md transition-all">
          <div className="h-11 w-11 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Projects</div>
            {isInitialLoading ? (
              <div className="h-7 w-12 mt-1 rounded-lg bg-slate-200 animate-pulse" />
            ) : (
              <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">{stats.activeClients}</div>
            )}
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3.5 hover:border-slate-300/80 hover:shadow-md transition-all">
          <div className="h-11 w-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total Posts</div>
            {isInitialLoading ? (
              <div className="h-7 w-12 mt-1 rounded-lg bg-slate-200 animate-pulse" />
            ) : (
              <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">{stats.contentThisMonth}</div>
            )}
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3.5 hover:border-slate-300/80 hover:shadow-md transition-all">
          <div className="h-11 w-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Waiting Approval</div>
            {isInitialLoading ? (
              <div className="h-7 w-12 mt-1 rounded-lg bg-slate-200 animate-pulse" />
            ) : (
              <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">{stats.pendingClientApprovals}</div>
            )}
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3.5 hover:border-slate-300/80 hover:shadow-md transition-all">
          <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Send className="h-5 w-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Published</div>
            {isInitialLoading ? (
              <div className="h-7 w-12 mt-1 rounded-lg bg-slate-200 animate-pulse" />
            ) : (
              <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">{stats.published}</div>
            )}
          </div>
        </Card>
      </div>

      {/* Projects List + Recent Posts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Your Projects" subtitle="Select a workspace to manage content & schedules" />
          <div className="p-4 space-y-2.5">
            {isInitialLoading ? (
              [1, 2, 3].map((k) => (
                <div key={k} className="p-3 rounded-xl border border-slate-100 space-y-2 animate-pulse">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-slate-200" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-32 bg-slate-200 rounded" />
                      <div className="h-2.5 w-20 bg-slate-100 rounded" />
                    </div>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full" />
                </div>
              ))
            ) : clients.length === 0 ? (
              <div className="text-xs text-slate-500 py-8 text-center">No projects yet. Click Open Projects Workspace to add your first brand.</div>
            ) : (
              clients.map((c: any) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenProject?.(c.id)}
                  className="w-full text-left space-y-2 p-3 rounded-xl border border-slate-100 hover:border-violet-200 hover:bg-violet-50/40 transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-2xs"
                        style={{ backgroundColor: c.color || "#2563eb" }}
                      >
                        {c.logo}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">{c.name}</div>
                        <div className="text-[11px] text-slate-400">{c.industry}</div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 group-hover:translate-x-0.5 transition-transform">
                      Open <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                  <ProgressBar value={c.progress || 0} color={c.color || "#6366f1"} height={5} />
                </button>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Latest Posts" subtitle="Recent content across your projects" />
          <div className="divide-y divide-slate-100">
            {isInitialLoading ? (
              [1, 2, 3, 4].map((k) => (
                <div key={k} className="p-4 flex items-center gap-3 animate-pulse">
                  <div className="h-6 w-6 rounded-md bg-slate-200 shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 w-48 bg-slate-200 rounded" />
                    <div className="h-2.5 w-32 bg-slate-100 rounded" />
                  </div>
                  <div className="h-5 w-16 rounded-full bg-slate-100" />
                </div>
              ))
            ) : recentPosts.length === 0 ? (
              <div className="p-8 text-xs text-slate-500 text-center">No posts created yet.</div>
            ) : (
              recentPosts.slice(0, 6).map((p: any) => (
                <div key={p.id} className="px-5 py-3.5 flex items-center gap-3 hover:bg-slate-50/70 transition-colors">
                  <PlatformIcon platform={p.platform} size={14} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{p.topic}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {p.clientName} • {p.scheduledDate} {p.scheduledTime}
                    </div>
                  </div>
                  <Badge color={p.status === "published" ? "green" : p.status === "scheduled" ? "blue" : "amber"}>
                    {p.status.replace("-", " ")}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
