import { useEffect, useState } from "react";
import { AlarmClock, Bell, Search, LogOut, User, Shield, Menu, AlertTriangle, CheckCircle2, Clock, Sparkles, FolderKanban, KeyRound } from "lucide-react";
import { api } from "../lib/api";
import { useOptionalTeamChat } from "../context/ChatContext";
import { AccountProfileModal } from "./AccountProfileModal";
import {
  getChromeNotifStatus,
  requestChromeNotifPermission,
  triggerChromeOsNotification,
} from "../lib/chromeNotifications";

export function Header({
  title,
  subtitle,
  user,
  onLogout,
  onOpenProjectManagement,
  onOpenMobileMenu,
}: {
  title: string;
  subtitle?: string;
  user?: any;
  onLogout?: () => void;
  onOpenProjectManagement?: () => void;
  onOpenMobileMenu?: () => void;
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
  const chat = useOptionalTeamChat();
  const activeRemindersCount = (chat?.reminders || []).filter((r) => r.status !== "done").length;

  useEffect(() => {
    api.getNotifications().then((r) => setNotifs(r.notifications || [])).catch(() => {});
    const refresh = () => {
      api.getNotifications().then((r) => setNotifs(r.notifications || [])).catch(() => {});
    };
    window.addEventListener("bigleap:notification", refresh);
    return () => window.removeEventListener("bigleap:notification", refresh);
  }, [title]);

  return (
    <header className="bg-white border-b border-slate-200 px-4 md:px-8 py-4 sticky top-0 z-20">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileMenu && (
            <button
              onClick={onOpenMobileMenu}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight truncate">{title}</h1>
            {subtitle && <p className="text-xs md:text-sm text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          {onOpenProjectManagement && (
            <a
              href="/projectmanagament"
              onClick={(e) => {
                e.preventDefault();
                onOpenProjectManagement();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-xs font-bold transition-colors"
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Project Management</span>
            </a>
          )}
          <div className="relative hidden md:block">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              placeholder="Search brands, posts, tasks..."
              className="pl-9 pr-4 py-2 w-64 rounded-lg bg-slate-100 border-transparent focus:bg-white focus:border-violet-300 focus:ring-2 focus:ring-violet-100 outline-none text-sm transition-all"
            />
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
                            body: "Tasks & Project Channel Chrome notifications active hain!",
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
