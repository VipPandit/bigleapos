import { useEffect, useMemo, useRef, useState } from "react";
import { AlarmClock, Bell, Search, LogOut, User, Shield, Menu, AlertTriangle, CheckCircle2, Clock, Sparkles, FolderKanban, KeyRound, ArrowRight } from "lucide-react";
import { api } from "../lib/api";
import { useOptionalTeamChat } from "../context/ChatContext";
import { AccountProfileModal } from "./AccountProfileModal";
import type { PageKey } from "./Sidebar";
import {
  getChromeNotifStatus,
  requestChromeNotifPermission,
  triggerChromeOsNotification,
} from "../lib/chromeNotifications";

const QUICK_JUMP_ITEMS: { key: PageKey | "pm"; label: string; hint: string; adminOnly?: boolean }[] = [
  { key: "dashboard", label: "Dashboard", hint: "Overview & recent activity" },
  { key: "clients", label: "Brands & Projects", hint: "Brand workspaces, logos & posts" },
  { key: "pm", label: "Project Management", hint: "Tasks, work hours & team workload" },
  { key: "calendar", label: "Content Calendar", hint: "Monthly & weekly schedule" },
  { key: "approvals", label: "Approvals", hint: "Reviews & client sign-offs" },
  { key: "team-chat", label: "Team Chat", hint: "Project channels & direct messages" },
  { key: "media", label: "Media Library", hint: "Images, videos & AI creatives" },
  { key: "reels", label: "Reel Planner", hint: "Hooks, scripts & AI reels" },
  { key: "publishing", label: "Auto-Scheduler", hint: "Multi-platform queue" },
  { key: "pipeline", label: "Kanban Board", hint: "Content pipeline stages" },
  { key: "tasks", label: "Tasks", hint: "Deadlines & assignments" },
  { key: "analytics", label: "Reports & Analytics", hint: "Growth metrics" },
  { key: "cliq", label: "Bot Commands", hint: "Cliq command center" },
  { key: "users", label: "Team & Access", hint: "Manage team members", adminOnly: true },
  { key: "settings", label: "Settings & API Keys", hint: "SMTP, Cloudinary & AI keys", adminOnly: true },
];

export function Header({
  title,
  subtitle,
  user,
  onLogout,
  onOpenProjectManagement,
  onOpenMobileMenu,
  onNavigate,
}: {
  title: string;
  subtitle?: string;
  user?: any;
  onLogout?: () => void;
  onOpenProjectManagement?: () => void;
  onOpenMobileMenu?: () => void;
  onNavigate?: (key: PageKey) => void;
}) {
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";
  const roleLabel =
    user?.role === "super_admin"
      ? "Super Admin"
      : user?.role === "admin"
      ? "Admin"
      : user?.jobTitle || user?.role || "Team User";

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [chromeStatus, setChromeStatus] = useState(() => getChromeNotifStatus());
  const [profileOpen, setProfileOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);
  const jumpInputRef = useRef<HTMLInputElement | null>(null);
  const chat = useOptionalTeamChat();
  const activeRemindersCount = (chat?.reminders || []).filter((r) => r.status !== "done").length;

  useEffect(() => {
    const refresh = () => {
      api.getNotifications().then((r) => setNotifs(r.notifications || [])).catch(() => {});
    };
    refresh();
    window.addEventListener("bigleap:notification", refresh);
    return () => window.removeEventListener("bigleap:notification", refresh);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        jumpInputRef.current?.focus();
        setJumpOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const jumpResults = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    return QUICK_JUMP_ITEMS.filter((item) => {
      if (item.adminOnly && !isAdmin) return false;
      if (!q) return true;
      return item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q);
    }).slice(0, 7);
  }, [jumpQuery, isAdmin]);

  function handleSelectJump(key: PageKey | "pm") {
    setJumpOpen(false);
    setJumpQuery("");
    if (key === "pm") {
      onOpenProjectManagement?.();
    } else {
      onNavigate?.(key);
    }
  }

  return (
    <header className="bg-white/85 backdrop-blur-md border-b border-slate-200/80 px-4 md:px-7 py-3 sticky top-0 z-20">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileMenu && (
            <button
              onClick={onOpenMobileMenu}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight truncate">{title}</h1>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 md:gap-2.5 shrink-0">
          {onOpenProjectManagement && (
            <a
              href="/projectmanagament"
              onClick={(e) => {
                e.preventDefault();
                onOpenProjectManagement();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/90 text-emerald-700 hover:bg-emerald-100/80 text-xs font-semibold transition-all shadow-2xs"
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Project Management</span>
            </a>
          )}
          <div className="relative hidden md:block">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={jumpInputRef}
              value={jumpQuery}
              onFocus={() => setJumpOpen(true)}
              onBlur={() => setTimeout(() => setJumpOpen(false), 160)}
              onChange={(e) => {
                setJumpQuery(e.target.value);
                setJumpOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setJumpOpen(false);
                  jumpInputRef.current?.blur();
                } else if (e.key === "Enter" && jumpResults.length > 0) {
                  e.preventDefault();
                  handleSelectJump(jumpResults[0].key);
                }
              }}
              placeholder="Quick jump (Ctrl+K)..."
              className="pl-8 pr-3 py-1.5 w-56 focus:w-64 rounded-xl bg-slate-100/85 border border-transparent focus:bg-white focus:border-violet-300 focus:ring-2 focus:ring-violet-100 outline-none text-xs transition-all"
            />
            {jumpOpen && jumpResults.length > 0 && (
              <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl border border-slate-200 shadow-xl z-40 overflow-hidden animate-ui-in">
                <div className="px-3 py-2 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quick Navigation
                </div>
                <div className="p-1.5 space-y-0.5 max-h-72 overflow-y-auto">
                  {jumpResults.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectJump(item.key);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-violet-50 text-left transition-colors cursor-pointer group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 group-hover:text-violet-700 truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{item.hint}</div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-violet-500 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          {chat && (
            <button
              type="button"
              onClick={() => chat.setReminderModalOpen(true)}
              className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition-colors"
              title="My Personal Task Reminders & Alarms (AM/PM)"
            >
              <AlarmClock className="h-4 w-4 shrink-0" />
              <span className="hidden xl:inline">My Alarms</span>
              {activeRemindersCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold leading-none">
                  {activeRemindersCount}
                </span>
              )}
            </button>
          )}
          <div className="relative">
            <button
              onClick={() => {
                setNotifOpen(!notifOpen);
                if (!notifOpen) api.getNotifications().then((r) => setNotifs(r.notifications || [])).catch(() => {});
              }}
              className="relative p-2 rounded-lg hover:bg-slate-100 transition-colors"
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5 text-slate-600" />
              {notifs.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {notifs.length > 9 ? "9+" : notifs.length}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-lg z-40 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">Notifications ({notifs.length})</span>
                  <div className="flex items-center gap-2">
                    {chromeStatus.state === "default" ? (
                      <button
                        onClick={async () => {
                          await requestChromeNotifPermission();
                          setChromeStatus(getChromeNotifStatus());
                          window.dispatchEvent(new CustomEvent("bigleap:chrome-status"));
                        }}
                        className="text-[11px] font-semibold text-amber-600 hover:underline"
                      >
                        Enable Chrome
                      </button>
                    ) : chromeStatus.state === "granted" ? (
                      <button
                        onClick={() =>
                          triggerChromeOsNotification({
                            title: "Big Leap Chrome Alert Test",
                            body: "Tasks & Project Channel Chrome notifications are active!",
                            tag: `hdr-test-${Date.now()}`,
                          })
                        }
                        className="text-[11px] font-semibold text-indigo-600 hover:underline"
                      >
                        Test Chrome
                      </button>
                    ) : null}
                    <button
                      onClick={async () => {
                        await api.markNotificationsRead({ all: true }).catch(() => {});
                        const r = await api.getNotifications().catch(() => ({ notifications: [] }));
                        setNotifs(r.notifications || []);
                      }}
                      className="text-[11px] font-semibold text-emerald-600 hover:underline"
                    >
                      Mark read
                    </button>
                    <button onClick={() => setNotifOpen(false)} className="text-[11px] text-slate-400 hover:text-slate-600">Close</button>
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifs.length === 0 ? (
                    <div className="p-4 text-xs text-slate-400 text-center">All caught up!</div>
                  ) : (
                    notifs.map((n) => (
                      <div key={n.id} className="p-3 flex items-start gap-2.5 hover:bg-slate-50 text-xs">
                        {n.type === "error" ? (
                          <AlertTriangle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                        ) : n.type === "upcoming" ? (
                          <Clock className="h-4 w-4 text-blue-500 shrink-0 mt-0.5" />
                        ) : n.type === "learning" ? (
                          <Sparkles className="h-4 w-4 text-violet-500 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">{n.title}</div>
                          <div className="text-slate-500 truncate">{n.detail}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="hidden sm:block h-8 w-px bg-slate-200" />
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            title="Change Username, Profile or Password"
            className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-slate-100 transition-colors text-left"
          >
            <div
              className={
                "h-9 w-9 rounded-full flex items-center justify-center text-white text-sm font-semibold shrink-0 " +
                (isAdmin ? "bg-gradient-to-br from-violet-600 to-indigo-600" : "bg-gradient-to-br from-blue-600 to-cyan-600")
              }
            >
              {isAdmin ? <Shield className="h-4 w-4" /> : <User className="h-4 w-4" />}
            </div>
            <div className="hidden sm:block text-right leading-tight">
              <div className="text-sm font-semibold text-slate-900 flex items-center gap-1 justify-end">
                <span>{user?.name || "Super Admin"}</span>
                <KeyRound className="h-3 w-3 text-slate-400" />
              </div>
              <div className="text-[11px] text-slate-500">{roleLabel}</div>
            </div>
          </button>
          {onLogout && (
            <button
              onClick={onLogout}
              title="Logout"
              className="ml-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-600 text-xs font-medium inline-flex items-center gap-1 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          )}
        </div>
      </div>
      <AccountProfileModal open={profileOpen} user={user} onClose={() => setProfileOpen(false)} />
    </header>
  );
}
