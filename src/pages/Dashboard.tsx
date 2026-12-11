import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, ProgressBar, PlatformIcon } from "../components/ui";
import { api } from "../lib/api";
import { Users, FileText, Send, Clock, ArrowRight, Sparkles, Image as ImageIcon, Calendar, FolderKanban } from "lucide-react";

const QUICK_STEPS = [
  { step: "1", title: "Brand & Logo", desc: "Upload logo, colors & files", icon: Sparkles },
  { step: "2", title: "Calendar Plan", desc: "Plan & customize dates/topics", icon: Calendar },
  { step: "3", title: "Posts Copy", desc: "Title, Description & #Hashtags", icon: FileText },
  { step: "4", title: "Images & Prompt", desc: "Guided images with logo", icon: ImageIcon },
  { step: "5", title: "Approve & Post", desc: "Review & auto-publish", icon: Send },
];

export function Dashboard({
  user,
  onOpenProject,
  onGoToProjects,
  onOpenProjectManagement,
}: {
  user?: any;
  onOpenProject?: (clientId: string) => void;
  onGoToProjects?: () => void;
  onOpenProjectManagement?: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";

  useEffect(() => {
    api.getDashboard().then(setData).catch(() => {});
  }, []);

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
    <div className="p-6 md:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Simple Welcome Banner + Direct Action */}
      <div className="rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-blue-700 p-6 text-white flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Welcome, {user?.name || "Team"}</h2>
          <p className="text-violet-100 mt-1 text-sm">
            {isAdmin
              ? `Abhi ${stats.activeClients} project(s), ${stats.pendingClientApprovals} approvals pending aur ${stats.approvedScheduled} scheduled posts hain.`
              : `Aapke ${stats.activeClients} assigned project(s) aur ${stats.approvedScheduled} scheduled posts hain.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenProjectManagement && (
            <a
              href="/projectmanagament"
              onClick={(e) => {
                e.preventDefault();
                onOpenProjectManagement();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-white font-bold text-sm hover:bg-emerald-600 shadow-sm cursor-pointer"
            >
              <FolderKanban className="h-4 w-4" />
              Project Management
            </a>
          )}
          <button
            type="button"
            onClick={() => onGoToProjects?.()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-indigo-700 font-bold text-sm hover:bg-violet-50 shadow-sm cursor-pointer"
          >
            Open Projects Workspace
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Super Clear 5-Step Workflow Guide */}
      <Card className="p-5">
        <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
          {/* Kaise Kaam Karta Hai — Simple 5-Step Flow (Har Project Ke Andar) */}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {QUICK_STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.step}
                onClick={() => onGoToProjects?.()}
                className="rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-violet-50/50 hover:border-violet-300 p-3.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="h-6 w-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {s.step}
                  </span>
                  <Icon className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-900">{s.title}</span>
                </div>
                <div className="text-[11px] text-slate-500">{s.desc}</div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Clean 4 Key Numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Projects</div>
            <div className="text-2xl font-bold text-slate-900">{stats.activeClients}</div>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Total Posts</div>
            <div className="text-2xl font-bold text-slate-900">{stats.contentThisMonth}</div>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Waiting Approval</div>
            <div className="text-2xl font-bold text-slate-900">{stats.pendingClientApprovals}</div>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Send className="h-5 w-5" />
          </div>
          <div>
            <div className="text-xs text-slate-500">Published</div>
            <div className="text-2xl font-bold text-slate-900">{stats.published}</div>
          </div>
        </Card>
      </div>

      {/* Projects List + Recent Posts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Your Projects" subtitle="" />
          <div className="p-5 space-y-3">
            {clients.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">No projects yet. Click Open Projects Workspace to add your first brand.</div>
            ) : (
              clients.map((c: any) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenProject?.(c.id)}
                  className="w-full text-left space-y-1.5 p-2.5 rounded-xl border border-slate-100 hover:border-violet-200 hover:bg-violet-50/30 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                        style={{ backgroundColor: c.color || "#2563eb" }}
                      >
                        {c.logo}
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-400">{c.industry}</div>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-indigo-600">Open →</span>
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
            {recentPosts.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">No posts created yet.</div>
            ) : (
              recentPosts.slice(0, 6).map((p: any) => (
                <div key={p.id} className="p-4 flex items-center gap-3 hover:bg-slate-50/50">
                  <PlatformIcon platform={p.platform} size={14} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{p.topic}</div>
                    <div className="text-xs text-slate-500">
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
