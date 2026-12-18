import { useState } from "react";
import { useOptionalTeamChat } from "../context/ChatContext";
import { cn } from "../utils/cn";
import {
  LayoutDashboard,
  Users,
  Calendar,
  Kanban,
  CheckCircle2,
  Send,
  Bot,
  CheckSquare,
  MessageSquare,
  TrendingUp,
  Workflow,
  Calculator,
  Settings,
  Zap,
  ChevronDown,
  ChevronRight,
  Shield,
  Clapperboard,
  FolderOpen,
  FolderKanban,
  MessageCircle,
  X,
} from "lucide-react";

export type PageKey =
  | "dashboard"
  | "clients"
  | "calendar"
  | "reels"
  | "media"
  | "pipeline"
  | "approvals"
  | "publishing"
  | "ai-agents"
  | "tasks"
  | "team-chat"
  | "cliq"
  | "analytics"
  | "automations"
  | "calculator"
  | "users"
  | "settings";

type NavItem = { key: PageKey; label: string; icon: any; badge?: string; adminOnly?: boolean };

const primaryItems: NavItem[] = [
  { key: "dashboard", label: "Home", icon: LayoutDashboard },
  { key: "clients", label: "Projects", icon: Users },
  { key: "calendar", label: "Calendar", icon: Calendar },
  { key: "approvals", label: "Approvals", icon: CheckCircle2 },
  { key: "media", label: "Media Library", icon: FolderOpen },
  { key: "team-chat", label: "Team Chat", icon: MessageCircle },
  { key: "settings", label: "Settings & AI Keys", icon: Settings, adminOnly: true },
];

const moreItems: NavItem[] = [
  { key: "reels", label: "Reel Planner", icon: Clapperboard },
  { key: "publishing", label: "Auto-Scheduler", icon: Send },
  { key: "pipeline", label: "Kanban Board", icon: Kanban },
  { key: "tasks", label: "Tasks", icon: CheckSquare },
  { key: "analytics", label: "Reports", icon: TrendingUp },
  { key: "cliq", label: "Bot Commands", icon: MessageSquare },
  { key: "users", label: "Team & Access", icon: Shield, adminOnly: true },
  { key: "ai-agents", label: "AI Logs", icon: Bot, adminOnly: true },
  { key: "automations", label: "API Workflows", icon: Workflow, adminOnly: true },
  { key: "calculator", label: "ROI Calculator", icon: Calculator, adminOnly: true },
];

export function Sidebar({
  current,
  onNavigate,
  onOpenProjectManagement,
  user,
  mobileOpen = false,
  onCloseMobile,
}: {
  current: PageKey;
  onNavigate: (k: PageKey) => void;
  onOpenProjectManagement?: () => void;
  user?: any;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const chatCtx = useOptionalTeamChat();
  const chatBadge = Number(chatCtx?.totalBadge) || 0;
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";
  const visiblePrimary = primaryItems.filter((item) => !item.adminOnly || isAdmin);
  const visibleMore = moreItems.filter((item) => !item.adminOnly || isAdmin);
  const moreHasActive = visibleMore.some((m) => m.key === current);
  const [showMore, setShowMore] = useState(moreHasActive);

  function renderNavButton(item: NavItem) {
    const Icon = item.icon;
    const active = current === item.key;
    const label = !isAdmin && item.key === "clients" ? "My Projects" : !isAdmin && item.key === "tasks" ? "My Tasks" : item.label;
    return (
      <button
        key={item.key}
        onClick={() => {
          onNavigate(item.key);
          onCloseMobile?.();
        }}
        className={cn(
          "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all duration-150 group cursor-pointer",
          active
            ? "bg-gradient-to-r from-violet-600/25 via-indigo-600/15 to-transparent text-white border border-violet-500/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
            : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent"
        )}
      >
        <Icon className={cn("h-4 w-4 shrink-0 transition-colors", active ? "text-violet-400" : "group-hover:text-slate-200")} />
        <span className="flex-1 text-left truncate">{label}</span>
        {item.key === "team-chat" && chatBadge > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-extrabold tabular-nums">
            {chatBadge > 99 ? "99+" : chatBadge}
          </span>
        )}
        {active && <ChevronRight className="h-3.5 w-3.5 text-violet-400" />}
      </button>
    );
  }

  const sidebarContent = (
    <aside className="w-60 shrink-0 bg-slate-950 text-slate-200 flex flex-col h-full border-r border-slate-800/80">
      <div className="px-4 py-4 border-b border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/30 ring-1 ring-white/15">
            <Zap className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold text-white tracking-tight leading-tight">Big Leap OS</div>
            <div className="text-[11px] text-slate-400 leading-tight">
              {isAdmin ? "Social Media Studio" : "Team Workspace"}
            </div>
          </div>
        </div>
        {onCloseMobile && (
          <button onClick={onCloseMobile} className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-3.5 px-3 space-y-1">
        <div className="px-2 pb-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
          Workspace
        </div>
        {visiblePrimary.map(renderNavButton)}

        {onOpenProjectManagement && (
          <div className="pt-2">
            <a
              href="/projectmanagament"
              onClick={(e) => {
                e.preventDefault();
                onOpenProjectManagement();
                onCloseMobile?.();
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition-all"
            >
              <FolderKanban className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="flex-1 text-left truncate">Project Management</span>
              <ChevronRight className="h-3 w-3 text-emerald-400" />
            </a>
          </div>
        )}

        <div className="pt-3 mt-3 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setShowMore((s) => !s)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
          >
            <span>More Tools</span>
            {showMore || moreHasActive ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          {(showMore || moreHasActive) && (
            <div className="mt-1 space-y-0.5 pl-1">{visibleMore.map(renderNavButton)}</div>
          )}
        </div>
      </nav>

      <div className="p-3 border-t border-slate-800/80">
        <div className="rounded-xl bg-slate-900/90 p-3 border border-slate-800">
          <div className="text-xs font-semibold text-white">
            {user?.role === "super_admin" ? "Admin Access" : user?.role === "admin" ? "Admin" : "Team Access"}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
            {isAdmin
              ? "Start with Projects and create posts step-by-step."
              : `${(user?.assignedClients || []).length} assigned project(s).`}
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block sticky top-0 h-screen shrink-0">{sidebarContent}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
