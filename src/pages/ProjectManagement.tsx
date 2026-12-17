import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Card, CardHeader, ProgressBar } from "../components/ui";
import { AccountProfileModal } from "../components/AccountProfileModal";
import { EmbeddedTeamChat } from "../components/TeamChatWidget";
import { useOptionalTeamChat } from "../context/ChatContext";
import { api, withAuthToken } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import {
  getChromeNotifStatus,
  requestChromeNotifPermission,
  triggerChromeOsNotification,
} from "../lib/chromeNotifications";
import {
  AlarmClock,
  AlertCircle,
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  FolderKanban,
  Hash,
  Kanban,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  MessageCircle,
  MessageSquare,
  Milestone as MilestoneIcon,
  Pencil,
  Plus,
  Search,
  Shield,
  Square,
  Play,
  Trash2,
  UserPlus,
  Users as UsersIcon,
  X,
} from "lucide-react";

function formatDurationSeconds(sec = 0): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${remMins}m`;
}

function formatTimerClock(ms = 0): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

type PmTab = "overview" | "projects" | "board" | "list" | "milestones" | "timesheets" | "chat" | "team";

const KANBAN_COLUMNS = [
  { id: "backlog", label: "Backlog", dot: "bg-slate-400", border: "border-slate-200" },
  { id: "todo", label: "To Do", dot: "bg-blue-500", border: "border-blue-200" },
  { id: "in-progress", label: "In Progress", dot: "bg-amber-500", border: "border-amber-200" },
  { id: "review", label: "In Review", dot: "bg-violet-500", border: "border-violet-200" },
  { id: "done", label: "Done", dot: "bg-emerald-500", border: "border-emerald-200" },
] as const;

const PRIORITY_BADGE: Record<string, { label: string; color: "red" | "amber" | "blue" | "slate" }> = {
  urgent: { label: "Urgent", color: "red" },
  high: { label: "High", color: "amber" },
  medium: { label: "Medium", color: "blue" },
  low: { label: "Low", color: "slate" },
};

const PM_STATUS_BADGE: Record<string, { label: string; color: "green" | "amber" | "blue" | "slate" | "red" }> = {
  planning: { label: "Planning", color: "slate" },
  active: { label: "Active", color: "green" },
  "on-hold": { label: "On Hold", color: "amber" },
  completed: { label: "Completed", color: "blue" },
  delayed: { label: "Delayed", color: "red" },
  "in-progress": { label: "In Progress", color: "blue" },
  planned: { label: "Planned", color: "slate" },
};

export function ProjectManagement({
  user,
  onBackToSocialApp,
  onLogout,
}: {
  user: any;
  onBackToSocialApp: () => void;
  onLogout: () => void;
}) {
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";
  const chatCtx = useOptionalTeamChat();
  const chatUnreadBadge = Number(chatCtx?.totalBadge) || 0;

  const [tab, setTab] = useState<PmTab>("overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [milestones, setMilestones] = useState<any[]>([]);
  const [timeLogs, setTimeLogs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [userWorkStats, setUserWorkStats] = useState<any[]>([]);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [workPeriod, setWorkPeriod] = useState<"today" | "week" | "all">("all");
  const [timesheetUserFilter, setTimesheetUserFilter] = useState<string>("all");
  const [inspectingUser, setInspectingUser] = useState<any | null>(null);
  const [activeTimer, setActiveTimer] = useState<{
    clientId: string;
    taskId: string;
    note: string;
    startedAt: number;
  } | null>(() => {
    try {
      const raw = localStorage.getItem("bigleap_active_work_timer");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [timerNowMs, setTimerNowMs] = useState(() => Date.now());

  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterPriority, setFilterPriority] = useState("all");
  const [filterAssignee, setFilterAssignee] = useState("all");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Notifications Bell in PM Workspace
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [pmNotifs, setPmNotifs] = useState<any[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [chromeStatus, setChromeStatus] = useState(() => getChromeNotifStatus());

  // Modals
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    clientId: "",
    assignee: user?.name || "Team",
    assignedUserId: user?.id || "",
    priority: "medium",
    stage: "todo",
    startDate: new Date().toISOString().slice(0, 10),
    due: "",
    estimatedHours: 2,
    milestoneId: "",
    labelsText: "",
    subtasks: [] as { id: string; title: string; done: boolean }[],
  });
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [newCommentText, setNewCommentText] = useState("");
  const [quickHours, setQuickHours] = useState("");

  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<any | null>(null);
  const [projectForm, setProjectForm] = useState({
    name: "",
    industry: "Digital & SaaS",
    color: "#4f46e5",
    pmStatus: "active",
    pmPriority: "medium",
    pmLead: user?.name || "",
    pmStartDate: new Date().toISOString().slice(0, 10),
    pmDueDate: "",
    pmDescription: "",
    assignedUserIds: [] as string[],
  });

  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<any | null>(null);
  const [milestoneForm, setMilestoneForm] = useState({
    clientId: "",
    title: "",
    description: "",
    startDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    status: "in-progress",
    owner: user?.name || "",
    progress: 0,
  });

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any | null>(null);
  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "user",
    jobTitle: "Project Executive",
    assignedClients: [] as string[],
    isActive: true,
  });

  const [timeForm, setTimeForm] = useState({
    clientId: "",
    taskId: "",
    hours: 1,
    date: new Date().toISOString().slice(0, 10),
    note: "",
    billable: true,
  });

  function showToast(text: string, type: "ok" | "err" = "ok") {
    setNotice({ type, text });
    if (type === "ok") {
      setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 4000);
    }
  }

  async function loadNotifications() {
    try {
      const feed = await api.getNotificationFeed();
      setPmNotifs(feed.notifications || []);
      setUnreadNotifCount(Number(feed.unreadCount) || 0);
    } catch {}
  }

  async function loadPmData() {
    try {
      const res = await api.getPmOverview();
      setProjects(res.projects || []);
      setTasks(res.tasks || []);
      setMilestones(res.milestones || []);
      setTimeLogs(res.timeLogs || []);
      setUsers(res.users || []);
      setUserWorkStats(res.userWorkStats || []);
      setTeamMembers(res.teamMembers || []);
      setTimeForm((prev) => ({
        ...prev,
        clientId: prev.clientId || res.projects?.[0]?.id || "",
      }));
    } catch (err: any) {
      showToast(err?.message || "Failed to load Project Management workspace", "err");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPmData();
    loadNotifications();
    const onRealtimeNotif = () => {
      loadNotifications();
      loadPmData();
    };
    const onChromeStatus = () => setChromeStatus(getChromeNotifStatus());
    window.addEventListener("bigleap:notification", onRealtimeNotif);
    window.addEventListener("bigleap:chrome-status", onChromeStatus);
    return () => {
      window.removeEventListener("bigleap:notification", onRealtimeNotif);
      window.removeEventListener("bigleap:chrome-status", onChromeStatus);
    };
  }, []);

  useWorkspaceSync(["pm", "tasks", "clients", "users", "posts", "publishing"], () => {
    void loadPmData();
    void loadNotifications();
  });

  const assigneeOptions = useMemo(() => {
    const names = new Set<string>();
    if (user?.name) names.add(user.name);
    users.forEach((u) => u?.name && names.add(u.name));
    teamMembers.forEach((m) => m?.name && names.add(m.name));
    return Array.from(names);
  }, [users, teamMembers, user]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (selectedProjectId !== "all" && t.clientId !== selectedProjectId) return false;
      if (filterPriority !== "all" && t.priority !== filterPriority) return false;
      if (filterAssignee !== "all" && t.assignee !== filterAssignee) return false;
      if (q && !`${t.title} ${t.client} ${t.assignee} ${t.description || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, selectedProjectId, filterPriority, filterAssignee, searchQuery]);

  const filteredMilestones = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return milestones.filter((m) => {
      if (selectedProjectId !== "all" && m.clientId !== selectedProjectId) return false;
      if (q && !`${m.title} ${m.clientName} ${m.owner}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [milestones, selectedProjectId, searchQuery]);

  const filteredTimeLogs = useMemo(() => {
    return timeLogs.filter((l) => selectedProjectId === "all" || l.clientId === selectedProjectId);
  }, [timeLogs, selectedProjectId]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (selectedProjectId !== "all" && p.id !== selectedProjectId) return false;
      if (q && !`${p.name} ${p.industry} ${p.pmLead || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [projects, selectedProjectId, searchQuery]);

  useEffect(() => {
    if (!activeTimer) return;
    const id = window.setInterval(() => setTimerNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTimer]);

  function startWorkTimer(clientId?: string, taskId = "", note = "") {
    const cid = clientId || (selectedProjectId !== "all" ? selectedProjectId : projects[0]?.id || "");
    if (!cid) {
      showToast("Pehle ek Project select karein timer start karne ke liye.", "err");
      return;
    }
    const next = { clientId: cid, taskId, note, startedAt: Date.now() };
    setActiveTimer(next);
    setTimerNowMs(Date.now());
    try {
      localStorage.setItem("bigleap_active_work_timer", JSON.stringify(next));
    } catch {}
    showToast("Live work timer started!");
  }

  async function stopAndLogWorkTimer() {
    if (!activeTimer) return;
    const elapsedMs = Math.max(60000, Date.now() - activeTimer.startedAt);
    const hours = Number((elapsedMs / 3600000).toFixed(2));
    setSaving(true);
    try {
      await api.createPmTimeLog({
        clientId: activeTimer.clientId,
        taskId: activeTimer.taskId || "",
        hours: Math.max(0.05, hours),
        date: new Date().toISOString().slice(0, 10),
        note: activeTimer.note || `Live timer session (${formatTimerClock(Date.now() - activeTimer.startedAt)})`,
        billable: true,
      });
      setActiveTimer(null);
      try {
        localStorage.removeItem("bigleap_active_work_timer");
      } catch {}
      showToast(`Logged ${Math.max(0.05, hours)}h cleanly to timesheet!`);
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "Could not log timer hours", "err");
    } finally {
      setSaving(false);
    }
  }

  const totalHoursLogged = useMemo(
    () => Number(filteredTimeLogs.reduce((s, l) => s + (Number(l.hours) || 0), 0).toFixed(1)),
    [filteredTimeLogs]
  );

  // Handlers
  function openCreateTask(defaultStage = "todo") {
    const fallbackProject = selectedProjectId !== "all" ? selectedProjectId : projects[0]?.id || "";
    const defaultUser = users[0];
    setEditingTask(null);
    setTaskForm({
      title: "",
      description: "",
      clientId: fallbackProject,
      assignee: defaultUser?.name || assigneeOptions[0] || user?.name || "Team",
      assignedUserId: defaultUser?.id || user?.id || "",
      priority: "medium",
      stage: defaultStage,
      startDate: new Date().toISOString().slice(0, 10),
      due: "",
      estimatedHours: 2,
      milestoneId: "",
      labelsText: "",
      subtasks: [],
    });
    setNewSubtaskTitle("");
    setNewCommentText("");
    setQuickHours("");
    setTaskModalOpen(true);
  }

  function openEditTask(t: any) {
    const matchedUser =
      users.find((u) => u.id === t.assignedUserId) ||
      users.find((u) => u.name.toLowerCase() === String(t.assignee || "").toLowerCase());
    setEditingTask(t);
    setTaskForm({
      title: t.title || "",
      description: t.description || "",
      clientId: t.clientId || "",
      assignee: matchedUser?.name || t.assignee || assigneeOptions[0] || "Team",
      assignedUserId: matchedUser?.id || t.assignedUserId || "",
      priority: t.priority || "medium",
      stage: t.stage || (t.status === "completed" ? "done" : "todo"),
      startDate: t.startDate || "",
      due: t.due || "",
      estimatedHours: Number(t.estimatedHours) || 0,
      milestoneId: t.milestoneId || "",
      labelsText: Array.isArray(t.labels) ? t.labels.join(", ") : "",
      subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
    });
    setNewSubtaskTitle("");
    setNewCommentText("");
    setQuickHours("");
    setTaskModalOpen(true);
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskForm.title.trim()) {
      showToast("Task title required hai", "err");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: taskForm.title.trim(),
        description: taskForm.description,
        clientId: taskForm.clientId,
        assignee: taskForm.assignee,
        assignedUserId: taskForm.assignedUserId,
        priority: taskForm.priority,
        stage: taskForm.stage,
        startDate: taskForm.startDate,
        due: taskForm.due,
        estimatedHours: Number(taskForm.estimatedHours) || 0,
        milestoneId: taskForm.milestoneId,
        labels: taskForm.labelsText.split(",").map((s) => s.trim()).filter(Boolean),
        subtasks: taskForm.subtasks,
      };
      if (editingTask) {
        await api.updatePmTask(editingTask.id, payload);
        showToast(`Updated task "${payload.title}" (Assigned: ${payload.assignee})`);
      } else {
        await api.createPmTask(payload);
        showToast(`Created & assigned task "${payload.title}" to ${payload.assignee}!`);
      }
      setTaskModalOpen(false);
      await loadPmData();
      await loadNotifications();
    } catch (err: any) {
      showToast(err?.message || "Failed to save task", "err");
    } finally {
      setSaving(false);
    }
  }

  async function moveTaskStage(taskId: string, nextStage: string) {
    try {
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, stage: nextStage, status: nextStage === "done" ? "completed" : "pending" } : t))
      );
      await api.updatePmTask(taskId, { stage: nextStage });
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "Failed to move task", "err");
      await loadPmData();
    }
  }

  async function handleAddComment() {
    if (!editingTask || !newCommentText.trim()) return;
    try {
      const res = await api.addPmTaskComment(editingTask.id, newCommentText.trim());
      setEditingTask(res.task);
      setNewCommentText("");
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "Comment failed", "err");
    }
  }

  async function handleQuickLogTimeOnTask() {
    const hrs = Number(quickHours);
    if (!editingTask || !Number.isFinite(hrs) || hrs <= 0) return;
    try {
      await api.createPmTimeLog({
        clientId: editingTask.clientId || taskForm.clientId,
        taskId: editingTask.id,
        hours: hrs,
        date: new Date().toISOString().slice(0, 10),
        note: `Logged from task: ${editingTask.title}`,
      });
      setQuickHours("");
      showToast(`Logged ${hrs}h on "${editingTask.title}"`);
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "Time log failed", "err");
    }
  }

  function openNewProjectModal() {
    setEditingProject(null);
    setProjectForm({
      name: "",
      industry: "Digital & SaaS",
      color: "#4f46e5",
      pmStatus: "active",
      pmPriority: "medium",
      pmLead: user?.name || "",
      pmStartDate: new Date().toISOString().slice(0, 10),
      pmDueDate: "",
      pmDescription: "",
      assignedUserIds: [],
    });
    setProjectModalOpen(true);
  }

  function openEditProjectModal(p: any) {
    setEditingProject(p);
    const assignedIds = users
      .filter((u) => u.role === "user" && (u.assignedClients || []).includes(p.id))
      .map((u) => u.id);
    setProjectForm({
      name: p.name || "",
      industry: p.industry || "",
      color: p.color || "#4f46e5",
      pmStatus: p.pmStatus || "active",
      pmPriority: p.pmPriority || "medium",
      pmLead: p.pmLead || "",
      pmStartDate: p.pmStartDate || "",
      pmDueDate: p.pmDueDate || "",
      pmDescription: p.pmDescription || "",
      assignedUserIds: assignedIds,
    });
    setProjectModalOpen(true);
  }

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingProject) {
        await api.updatePmProject(editingProject.id, projectForm);
        showToast(`Updated project "${projectForm.name}"`);
      } else {
        const res = await api.createPmProject(projectForm);
        showToast(`Created synced project "${res.project?.name || projectForm.name}" (main app & PM dono me available hai!)`);
      }
      setProjectModalOpen(false);
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "Project save failed", "err");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveMilestone(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingMilestone) {
        await api.updatePmMilestone(editingMilestone.id, milestoneForm);
        showToast(`Updated milestone "${milestoneForm.title}"`);
      } else {
        await api.createPmMilestone(milestoneForm);
        showToast(`Created milestone "${milestoneForm.title}"`);
      }
      setMilestoneModalOpen(false);
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "Milestone save failed", "err");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, userForm);
        showToast(`Updated user "${userForm.name}"`);
      } else {
        await api.createUser(userForm);
        showToast(`Created user "${userForm.name}" (${userForm.email})`);
      }
      setUserModalOpen(false);
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "User save failed", "err");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogTimesheet(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.createPmTimeLog(timeForm);
      showToast(`Logged ${timeForm.hours} hour(s) successfully`);
      setTimeForm((prev) => ({ ...prev, hours: 1, note: "" }));
      await loadPmData();
    } catch (err: any) {
      showToast(err?.message || "Failed to log time", "err");
    } finally {
      setSaving(false);
    }
  }

  const navItems: { key: PmTab; label: string; icon: any; badge?: number }[] = [
    { key: "overview", label: "PM Overview", icon: LayoutDashboard },
    { key: "projects", label: "All Projects", icon: FolderKanban, badge: projects.length },
    { key: "board", label: "Kanban Board", icon: Kanban, badge: tasks.filter((t) => t.stage !== "done").length },
    { key: "list", label: "Tasks List", icon: ListTodo, badge: tasks.length },
    { key: "milestones", label: "Milestones & Timeline", icon: MilestoneIcon, badge: milestones.length },
    { key: "timesheets", label: "Timesheets", icon: Clock },
    { key: "chat", label: "Team & Project Chat", icon: MessageCircle, badge: chatUnreadBadge > 0 ? chatUnreadBadge : undefined },
    { key: "team", label: "Users & Team", icon: UsersIcon, badge: users.length },
  ];

  const sidebarBody = (
    <aside className="w-64 shrink-0 bg-slate-950 text-slate-200 flex flex-col h-full border-r border-slate-800">
      <div className="p-5 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg">
            <FolderKanban className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold text-white leading-tight">Project Management</div>
            <div className="text-[11px] text-emerald-400 font-mono leading-tight">/projectmanagament</div>
          </div>
        </div>
        <button onClick={() => setMobileMenu(false)} className="lg:hidden p-1 text-slate-400 hover:text-white">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={onBackToSocialApp}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-violet-300 hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Switch to Social Media OS
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        <div className="px-2 pb-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
          PM Workspace
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => {
                setTab(item.key);
                setMobileMenu(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                active
                  ? "bg-emerald-600/20 text-white border border-emerald-500/40 font-semibold"
                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-100"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-emerald-400" : ""}`} />
              <span className="flex-1 text-left truncate">{item.label}</span>
              {item.badge !== undefined && (
                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-slate-300">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-2">
        <div className="rounded-lg bg-slate-900 p-3 border border-slate-800">
          <div className="text-xs font-semibold text-white truncate">{user?.name}</div>
          <div className="text-[11px] text-slate-400">
            {isAdmin ? "Admin (Full PM + User Control)" : `${projects.length} Assigned Project(s)`}
          </div>
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="mt-2 w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/30 text-[11px] font-semibold transition-colors"
          >
            <KeyRound className="h-3 w-3" /> Change Username / Password
          </button>
        </div>
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-900 border border-slate-800"
        >
          <LogOut className="h-3.5 w-3.5" /> Logout
        </button>
      </div>
    </aside>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <div className="hidden lg:block sticky top-0 h-screen">{sidebarBody}</div>
      {mobileMenu && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenu(false)} />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-4 md:px-7 py-3.5 sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenu(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span>{navItems.find((n) => n.key === tab)?.label || "Project Management"}</span>
                <span className="text-[11px] font-mono font-normal px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Synced with Main Projects
                </span>
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 text-slate-800"
            >
              <option value="all">All Projects ({projects.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.openTasks} open)
                </option>
              ))}
            </select>

            <div className="relative hidden sm:block">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, milestones..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 w-48 focus:bg-white focus:outline-none"
              />
            </div>

            {chatCtx && (
              <button
                type="button"
                onClick={() => chatCtx.setReminderModalOpen(true)}
                className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold"
                title="Set Personal Task Reminder / Alarm (Date & AM/PM)"
              >
                <AlarmClock className="h-4 w-4 shrink-0" />
                <span className="hidden md:inline">My Alarms</span>
                {(chatCtx.reminders || []).filter((r: any) => r.status !== "done").length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold leading-none">
                    {(chatCtx.reminders || []).filter((r: any) => r.status !== "done").length}
                  </span>
                )}
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  if (!notifOpen) loadNotifications();
                }}
                className="relative p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
                title="Task & Channel Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl border border-slate-200 shadow-xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">Notifications ({unreadNotifCount} unread)</span>
                    <div className="flex items-center gap-2">
                      {chromeStatus.state === "granted" && (
                        <button
                          type="button"
                          onClick={() =>
                            triggerChromeOsNotification({
                              title: "Big Leap Task & Chat Alert Test",
                              body: "Chrome desktop notification active hai!",
                              tag: `pm-test-${Date.now()}`,
                            })
                          }
                          className="text-[11px] font-semibold text-indigo-600 hover:underline"
                        >
                          Test Chrome
                        </button>
                      )}
                      {unreadNotifCount > 0 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await api.markNotificationsRead({ all: true });
                            await loadNotifications();
                          }}
                          className="text-[11px] font-semibold text-emerald-600 hover:underline"
                        >
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-[11px] text-slate-400 hover:text-slate-600"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {pmNotifs.length === 0 ? (
                      <div className="p-4 text-xs text-slate-400 text-center">No notifications yet.</div>
                    ) : (
                      pmNotifs.slice(0, 20).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            if (!n.isRead) {
                              await api.markNotificationsRead({ notificationId: n.id }).catch(() => {});
                              await loadNotifications();
                            }
                            setNotifOpen(false);
                            if (n.taskId) {
                              const found = tasks.find((t) => t.id === n.taskId);
                              if (found) openEditTask(found);
                            } else if (n.channelId) {
                              window.dispatchEvent(
                                new CustomEvent("bigleap:open-channel", { detail: { channelId: n.channelId } })
                              );
                            }
                          }}
                          className={`w-full text-left p-3 hover:bg-slate-50 text-xs flex items-start gap-2.5 ${
                            !n.isRead ? "bg-emerald-50/40" : ""
                          }`}
                        >
                          <span
                            className={`mt-1 h-2 w-2 rounded-full shrink-0 ${
                              n.isRead ? "bg-slate-300" : "bg-emerald-500"
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900 truncate">{n.title}</div>
                            <div className="text-[11px] text-slate-500 line-clamp-2">{n.message}</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {activeTimer ? (
              <button
                type="button"
                onClick={() => void stopAndLogWorkTimer()}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs"
                title="Stop & Log Live Work Time"
              >
                <Square className="h-3 w-3 fill-current" />
                <span className="font-mono">{formatTimerClock(timerNowMs - activeTimer.startedAt)}</span>
                <span className="hidden sm:inline">Stop & Log</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startWorkTimer()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                title="Start Live Work Timer"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span className="hidden xl:inline">Start Timer</span>
              </button>
            )}

            <Button size="sm" icon={Plus} onClick={() => openCreateTask("todo")}>
              New Task
            </Button>
          </div>
        </header>

        <main className="p-5 md:p-7 space-y-5 max-w-7xl w-full mx-auto">
          {chromeStatus.state === "default" && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Chrome Notifications Enable Karein:</strong> Task assign hone aur project channel chat aane par seedha Chrome desktop popup paayein.
                </span>
              </div>
              <Button
                size="sm"
                variant="success"
                onClick={async () => {
                  await requestChromeNotifPermission();
                  setChromeStatus(getChromeNotifStatus());
                  window.dispatchEvent(new CustomEvent("bigleap:chrome-status"));
                }}
              >
                Enable Chrome Notifications
              </Button>
            </div>
          )}

          {chromeStatus.state === "insecure" && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Chrome desktop notifications LAN HTTP IP par block hoti hain — Chrome popups ke liye <strong>localhost</strong> par open karein (in-app alerts yahan bhi active hain).
                </span>
              </div>
              <a
                href={chromeStatus.localhostUrl}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs"
              >
                Open localhost for Chrome Alerts →
              </a>
            </div>
          )}

          {chromeStatus.state === "denied" && (
            <div className="p-3 rounded-xl border border-red-200 bg-red-50 text-red-900 text-xs flex items-center justify-between gap-2">
              <span>
                <strong>Chrome Notifications Blocked:</strong> Chrome address bar ke left lock/tune icon par click karke Notifications ko <strong>Allow</strong> karein aur page refresh karein.
              </span>
            </div>
          )}

          {notice && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
                notice.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-red-50 border-red-200 text-red-800"
              }`}
            >
              <span>{notice.text}</span>
              <button onClick={() => setNotice(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {loading ? (
            <Card className="p-12 text-center text-sm text-slate-500">Loading Project Management workspace...</Card>
          ) : (
            <>
              {/* OVERVIEW TAB */}
              {tab === "overview" && (() => {
                const ovTotalTasks = filteredTasks.length;
                const ovDoneTasks = filteredTasks.filter((t) => t.stage === "done" || t.status === "completed").length;
                const ovInProgress = filteredTasks.filter((t) => t.stage === "in-progress").length;
                const ovReview = filteredTasks.filter((t) => t.stage === "review").length;
                const ovRemaining = Math.max(0, ovTotalTasks - ovDoneTasks);
                const ovTodo = Math.max(0, ovRemaining - ovInProgress - ovReview);
                const ovDonePct = ovTotalTasks > 0 ? Math.round((ovDoneTasks / ovTotalTasks) * 100) : 0;
                const ovRemPct = Math.max(0, 100 - ovDonePct);
                const ovTotalPosts = filteredProjects.reduce((s, p) => s + (Number(p.totalPosts) || 0), 0);
                const ovPublishedPosts = filteredProjects.reduce((s, p) => s + (Number(p.publishedPosts) || 0), 0);
                const ovTeamActiveTodaySec = userWorkStats.reduce((s, u) => s + (Number(u.activeTodaySeconds) || 0), 0);
                const ovOnlineCount = userWorkStats.filter((u) => u.online).length;

                return (
                <div className="space-y-5">
                  {/* EXECUTIVE OVERALL PORTFOLIO PROGRESS HERO */}
                  <Card className="p-5 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white border-indigo-900/60">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                          Overall Portfolio & Project Health
                        </div>
                        <h2 className="text-xl font-extrabold mt-0.5">
                          {ovDonePct}% Kaam Complete • {ovRemPct}% Baaki Hai
                        </h2>
                        <p className="text-xs text-slate-300 mt-0.5">
                          {filteredProjects.length} Projects • {ovDoneTasks} Completed • {ovInProgress} In Progress •{" "}
                          {ovReview} In Review • {ovTodo} To-Do / Backlog
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <div className="px-3 py-2 rounded-xl bg-white/10 border border-white/10">
                          <div className="text-[10px] text-slate-300 uppercase font-bold">Team Active Today</div>
                          <div className="text-sm font-extrabold text-emerald-300">
                            {formatDurationSeconds(ovTeamActiveTodaySec)} ({ovOnlineCount} online)
                          </div>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-white/10 border border-white/10">
                          <div className="text-[10px] text-slate-300 uppercase font-bold">Logged Hours</div>
                          <div className="text-sm font-extrabold text-violet-200">
                            {totalHoursLogged}h ({filteredTimeLogs.length} logs)
                          </div>
                        </div>
                        <div className="px-3 py-2 rounded-xl bg-white/10 border border-white/10">
                          <div className="text-[10px] text-slate-300 uppercase font-bold">Social Posts</div>
                          <div className="text-sm font-extrabold text-sky-300">
                            {ovPublishedPosts} / {ovTotalPosts} published
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Multi-Stage Visual Progress Bar */}
                    <div className="mt-4 space-y-2">
                      <div className="w-full h-3.5 rounded-full bg-white/10 overflow-hidden flex">
                        {ovTotalTasks > 0 ? (
                          <>
                            <div
                              className="h-full bg-emerald-500 transition-all"
                              style={{ width: `${(ovDoneTasks / ovTotalTasks) * 100}%` }}
                              title={`Done: ${ovDoneTasks}`}
                            />
                            <div
                              className="h-full bg-amber-400 transition-all"
                              style={{ width: `${(ovInProgress / ovTotalTasks) * 100}%` }}
                              title={`In Progress: ${ovInProgress}`}
                            />
                            <div
                              className="h-full bg-violet-400 transition-all"
                              style={{ width: `${(ovReview / ovTotalTasks) * 100}%` }}
                              title={`In Review: ${ovReview}`}
                            />
                          </>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Done ({ovDoneTasks})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> In Progress ({ovInProgress})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-violet-400" /> In Review ({ovReview})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full bg-slate-500" /> To-Do / Backlog ({ovTodo})
                        </span>
                      </div>
                    </div>
                  </Card>

                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                    <Card className="p-4">
                      <div className="text-[11px] font-bold uppercase text-slate-400">Synced Projects</div>
                      <div className="text-2xl font-bold text-slate-900 mt-1">{filteredProjects.length}</div>
                      <div className="text-[11px] text-emerald-600 mt-0.5">Live from Main App + PM</div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-[11px] font-bold uppercase text-slate-400">Baaki Kaam (Open)</div>
                      <div className="text-2xl font-bold text-amber-600 mt-1">{ovRemaining}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {ovInProgress} In Progress • {ovReview} Review
                      </div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-[11px] font-bold uppercase text-slate-400">Hua Kaam (Done)</div>
                      <div className="text-2xl font-bold text-emerald-600 mt-1">{ovDoneTasks}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {ovDonePct}% of {ovTotalTasks} tasks
                      </div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-[11px] font-bold uppercase text-slate-400">Milestones</div>
                      <div className="text-2xl font-bold text-indigo-600 mt-1">{filteredMilestones.length}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {filteredMilestones.filter((m) => m.status === "completed").length} completed
                      </div>
                    </Card>
                    <Card className="p-4">
                      <div className="text-[11px] font-bold uppercase text-slate-400">Hours Logged</div>
                      <div className="text-2xl font-bold text-violet-600 mt-1">{totalHoursLogged}h</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{filteredTimeLogs.length} entries</div>
                    </Card>
                  </div>

                  {/* ADMIN / TEAM TIME & WORK TRACKER — KISNE KITNA KAAM KIYA */}
                  <Card>
                    <CardHeader
                      title={
                        isAdmin
                          ? `Team Time & Work Report — Kisne Kitna Kaam Kiya (${userWorkStats.length} Users)`
                          : "My Time & Work Summary"
                      }
                      subtitle="Har user ka live active app time, logged hours, kitne tasks complete hue aur kitne baaki hain"
                      action={
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                          {(
                            [
                              { id: "today", label: "Today" },
                              { id: "week", label: "This Week" },
                              { id: "all", label: "All Time" },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setWorkPeriod(opt.id)}
                              className={`px-2.5 py-1 rounded-md font-bold transition-colors ${
                                workPeriod === opt.id
                                  ? "bg-indigo-600 text-white shadow-xs"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      }
                    />
                    <div className="p-4 space-y-3">
                      {userWorkStats.length === 0 ? (
                        <div className="text-xs text-slate-400 text-center py-6">No user stats available yet.</div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                          {userWorkStats.map((u) => {
                            const loggedDisplay =
                              workPeriod === "today"
                                ? u.loggedHoursToday
                                : workPeriod === "week"
                                ? u.loggedHoursWeek
                                : u.loggedHoursTotal;
                            const activeDisplay =
                              workPeriod === "today"
                                ? formatDurationSeconds(u.activeTodaySeconds)
                                : formatDurationSeconds(u.activeTotalSeconds);
                            return (
                              <div
                                key={u.id}
                                className="p-3.5 rounded-xl border border-slate-200 hover:border-indigo-300 bg-white space-y-2.5 transition-colors text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="relative h-9 w-9 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white font-bold flex items-center justify-center shrink-0">
                                      {u.name.slice(0, 2).toUpperCase()}
                                      <span
                                        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
                                          u.online ? "bg-emerald-500" : "bg-slate-400"
                                        }`}
                                      />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                                        <span className="truncate">{u.name}</span>
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                            u.online
                                              ? "bg-emerald-100 text-emerald-700"
                                              : "bg-slate-100 text-slate-500"
                                          }`}
                                        >
                                          {u.online ? "Online" : "Offline"}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">{u.jobTitle}</div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setInspectingUser(u)}
                                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold shrink-0"
                                  >
                                    Details
                                  </button>
                                </div>

                                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 border border-slate-100">
                                  <div>
                                    <div className="font-extrabold text-indigo-700">{activeDisplay}</div>
                                    <div className="text-[10px] text-slate-500">
                                      {workPeriod === "today" ? "Active Today" : "Total Active"}
                                    </div>
                                  </div>
                                  <div>
                                    <div className="font-extrabold text-violet-700">{loggedDisplay}h</div>
                                    <div className="text-[10px] text-slate-500">Logged Work</div>
                                  </div>
                                  <div>
                                    <div className="font-extrabold text-emerald-700">
                                      {u.tasksDone}/{u.tasksTotal}
                                    </div>
                                    <div className="text-[10px] text-slate-500">Tasks Done</div>
                                  </div>
                                </div>

                                <div className="space-y-1">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="text-slate-600">
                                      <b className="text-emerald-700">{u.tasksDone} done</b> •{" "}
                                      <b className="text-amber-700">{u.tasksOpen} remaining</b>
                                      {u.tasksInProgress > 0 ? ` (${u.tasksInProgress} active)` : ""}
                                    </span>
                                    <span className="font-bold text-slate-800">{u.completionPct}%</span>
                                  </div>
                                  <ProgressBar value={u.completionPct || 0} color="#10b981" height={5} />
                                </div>

                                {Array.isArray(u.projectBreakdown) && u.projectBreakdown.length > 0 && (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {u.projectBreakdown.slice(0, 3).map((pb: any) => (
                                      <span
                                        key={pb.clientId}
                                        className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-medium"
                                      >
                                        {pb.clientName}: {pb.tasksDone}✓ / {pb.tasksOpen} open
                                        {pb.hours > 0 ? ` • ${pb.hours}h` : ""}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </Card>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    {/* Synced Projects Health */}
                    <Card className="lg:col-span-7">
                      <CardHeader
                        title="Projects Progress Breakdown (Kitna Hua vs Kitna Reh Gaya)"
                        subtitle="Har project ke tasks, stages, milestones, posts aur logged hours"
                        action={
                          isAdmin && (
                            <Button size="sm" icon={Plus} onClick={openNewProjectModal}>
                              New Project
                            </Button>
                          )
                        }
                      />
                      <div className="p-4 space-y-3">
                        {filteredProjects.length === 0 ? (
                          <div className="text-xs text-slate-400 text-center py-6">No projects available yet.</div>
                        ) : (
                          filteredProjects.map((p) => {
                            const st = PM_STATUS_BADGE[p.pmStatus || "active"] || PM_STATUS_BADGE.active;
                            const pTot = Number(p.totalTasks) || 0;
                            const pDone = Number(p.doneTasks) || 0;
                            const pInProg = Number(p.inProgressTasks) || 0;
                            const pRev = Number(p.reviewTasks) || 0;
                            return (
                              <div
                                key={p.id}
                                className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-300 bg-white space-y-2.5 transition-colors"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {p.logoUrl ? (
                                      <img
                                        src={withAuthToken(p.logoUrl)}
                                        alt={p.name}
                                        className="h-8 w-8 rounded-lg object-contain border border-slate-200 bg-white shrink-0"
                                      />
                                    ) : (
                                      <div
                                        className="h-8 w-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                                        style={{ backgroundColor: p.color || "#4f46e5" }}
                                      >
                                        {p.logo}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <button
                                        onClick={() => {
                                          setSelectedProjectId(p.id);
                                          setTab("board");
                                        }}
                                        className="text-sm font-bold text-slate-900 hover:text-emerald-700 truncate block"
                                      >
                                        {p.name}
                                      </button>
                                      <div className="text-[11px] text-slate-500">
                                        {p.industry} • Lead: {p.pmLead || "Unassigned"} •{" "}
                                        <b className="text-emerald-700">{pDone} hua</b> /{" "}
                                        <b className="text-amber-700">{p.openTasks} baaki</b> •{" "}
                                        <b>{p.loggedHours}h</b> logged
                                        {Number(p.totalPosts) > 0
                                          ? ` • Posts: ${p.publishedPosts}/${p.totalPosts}`
                                          : ""}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-extrabold text-slate-800">{p.progressPct || 0}%</span>
                                    <Badge color={st.color}>{st.label}</Badge>
                                    <button
                                      onClick={() => openEditProjectModal(p)}
                                      className="p-1 text-slate-400 hover:text-slate-700"
                                      title="Edit PM project settings"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden flex">
                                  {pTot > 0 ? (
                                    <>
                                      <div
                                        className="h-full bg-emerald-500"
                                        style={{ width: `${(pDone / pTot) * 100}%` }}
                                        title={`Done: ${pDone}`}
                                      />
                                      <div
                                        className="h-full bg-amber-400"
                                        style={{ width: `${(pInProg / pTot) * 100}%` }}
                                        title={`In Progress: ${pInProg}`}
                                      />
                                      <div
                                        className="h-full bg-violet-400"
                                        style={{ width: `${(pRev / pTot) * 100}%` }}
                                        title={`In Review: ${pRev}`}
                                      />
                                    </>
                                  ) : (
                                    <div
                                      className="h-full bg-emerald-500"
                                      style={{ width: `${p.progressPct || 0}%` }}
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </Card>

                    {/* Team Urgent Queue */}
                    <Card className="lg:col-span-5">
                      <CardHeader
                        title="Urgent & Pending Priority Queue"
                        subtitle="High-priority baaki tasks"
                        action={
                          isAdmin && (
                            <Button size="sm" variant="secondary" icon={UserPlus} onClick={() => setTab("team")}>
                              Manage Users
                            </Button>
                          )
                        }
                      />
                      <div className="p-4 space-y-2.5 text-xs">
                        {filteredTasks.filter((t) => t.stage !== "done" && ["urgent", "high"].includes(t.priority))
                          .length === 0 ? (
                          <div className="text-center py-8 text-slate-400">Koi urgent pending task nahi hai!</div>
                        ) : (
                          filteredTasks
                            .filter((t) => t.stage !== "done" && ["urgent", "high"].includes(t.priority))
                            .slice(0, 7)
                            .map((t) => (
                              <div
                                key={t.id}
                                onClick={() => openEditTask(t)}
                                className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/40 cursor-pointer hover:bg-amber-50 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">{t.title}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {t.client} • {t.assignee} • Due {t.due || "TBD"}
                                  </div>
                                </div>
                                <Badge color={PRIORITY_BADGE[t.priority]?.color || "amber"}>
                                  {PRIORITY_BADGE[t.priority]?.label || t.priority}
                                </Badge>
                              </div>
                            ))
                        )}
                      </div>
                    </Card>
                  </div>
                </div>
                );
              })()}

              {/* ALL PROJECTS TAB */}
              {tab === "projects" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">All Projects ({filteredProjects.length})</h2>
                      <p className="text-xs text-slate-500">
                        Main Social App ke saare projects yahan synced hain. Naya project banane par dono jagah dikhega.
                      </p>
                    </div>
                    {isAdmin && (
                      <Button size="sm" icon={Plus} onClick={openNewProjectModal}>
                        Create New Project
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredProjects.map((p) => {
                      const st = PM_STATUS_BADGE[p.pmStatus || "active"] || PM_STATUS_BADGE.active;
                      const pri = PRIORITY_BADGE[p.pmPriority || "medium"] || PRIORITY_BADGE.medium;
                      return (
                        <Card key={p.id} className="overflow-hidden flex flex-col">
                          <div className="h-1.5" style={{ backgroundColor: p.color || "#4f46e5" }} />
                          <div className="p-4 space-y-3 flex-1 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {p.logoUrl ? (
                                  <img
                                    src={withAuthToken(p.logoUrl)}
                                    alt={p.name}
                                    className="h-10 w-10 rounded-xl object-contain border border-slate-200 bg-white shrink-0"
                                  />
                                ) : (
                                  <div
                                    className="h-10 w-10 rounded-xl flex items-center justify-center text-white text-xs font-bold shrink-0"
                                    style={{ backgroundColor: p.color || "#4f46e5" }}
                                  >
                                    {p.logo}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-slate-900 truncate">{p.name}</div>
                                  <div className="text-[11px] text-slate-500 truncate">{p.industry}</div>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1">
                                <Badge color={st.color}>{st.label}</Badge>
                                <Badge color={pri.color}>{pri.label}</Badge>
                              </div>
                            </div>

                            {p.pmDescription && (
                              <p className="text-[11px] text-slate-600 line-clamp-2">{p.pmDescription}</p>
                            )}

                            <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 border border-slate-100">
                              <div>
                                <div className="font-bold text-slate-900">{p.openTasks}</div>
                                <div className="text-[10px] text-slate-500">Open</div>
                              </div>
                              <div>
                                <div className="font-bold text-emerald-700">{p.doneTasks}</div>
                                <div className="text-[10px] text-slate-500">Done</div>
                              </div>
                              <div>
                                <div className="font-bold text-indigo-700">{p.loggedHours}h</div>
                                <div className="text-[10px] text-slate-500">Hours</div>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px]">
                                <span className="text-slate-500">Completion ({p.progressPct}%)</span>
                                <span className="text-slate-600 font-medium">
                                  {p.pmDueDate ? `Due ${p.pmDueDate}` : "Ongoing"}
                                </span>
                              </div>
                              <ProgressBar value={p.progressPct || 0} color={p.color || "#10b981"} height={6} />
                            </div>

                            <div className="flex flex-wrap items-center gap-1 pt-1">
                              {(p.assignedUsers || []).slice(0, 4).map((au: any) => (
                                <span
                                  key={au.id}
                                  className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-medium"
                                >
                                  {au.name}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => openEditProjectModal(p)}
                              className="font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
                            >
                              <Pencil className="h-3 w-3" /> Edit / Assign
                            </button>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setTab("chat");
                                  setTimeout(() => {
                                    window.dispatchEvent(
                                      new CustomEvent("bigleap:open-channel", {
                                        detail: { clientId: p.id, clientName: p.name },
                                      })
                                    );
                                  }, 40);
                                }}
                                className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 font-semibold inline-flex items-center gap-1"
                                title="Open or Create Project Chat Channel"
                              >
                                <Hash className="h-3 w-3" /> Channel
                              </button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  setSelectedProjectId(p.id);
                                  setTab("board");
                                }}
                              >
                                Board →
                              </Button>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* KANBAN BOARD TAB */}
              {tab === "board" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={filterPriority}
                        onChange={(e) => setFilterPriority(e.target.value)}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                      >
                        <option value="all">All Priorities</option>
                        <option value="urgent">Urgent</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </select>
                      <select
                        value={filterAssignee}
                        onChange={(e) => setFilterAssignee(e.target.value)}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50"
                      >
                        <option value="all">All Assignees</option>
                        {assigneeOptions.map((a) => (
                          <option key={a} value={a}>{a}</option>
                        ))}
                      </select>
                      <span className="text-slate-500">Drag cards between columns ya click karke stage change karein.</span>
                    </div>
                    <Button size="sm" icon={Plus} onClick={() => openCreateTask("todo")}>
                      Add Task
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3.5 items-start">
                    {KANBAN_COLUMNS.map((col) => {
                      const colTasks = filteredTasks.filter((t) => (t.stage || "todo") === col.id);
                      return (
                        <div
                          key={col.id}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (draggedTaskId) {
                              moveTaskStage(draggedTaskId, col.id);
                              setDraggedTaskId(null);
                            }
                          }}
                          className={`rounded-xl border ${col.border} bg-slate-100/70 p-2.5 space-y-2.5 min-h-[420px]`}
                        >
                          <div className="flex items-center justify-between px-1 py-1">
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                              <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                              <span>{col.label}</span>
                              <span className="px-1.5 py-0.5 rounded bg-white text-[10px] text-slate-600 border border-slate-200">
                                {colTasks.length}
                              </span>
                            </div>
                            <button
                              onClick={() => openCreateTask(col.id)}
                              className="p-1 text-slate-400 hover:text-slate-800"
                              title={`Add task to ${col.label}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="space-y-2">
                            {colTasks.map((t) => {
                              const pri = PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.medium;
                              const doneSubs = (t.subtasks || []).filter((s: any) => s.done).length;
                              const totalSubs = (t.subtasks || []).length;
                              return (
                                <div
                                  key={t.id}
                                  draggable
                                  onDragStart={() => setDraggedTaskId(t.id)}
                                  onClick={() => openEditTask(t)}
                                  className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs cursor-pointer hover:border-emerald-400 transition-colors text-xs"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-[10px] font-bold text-slate-400 font-mono">{t.id}</span>
                                    <Badge color={pri.color}>{pri.label}</Badge>
                                  </div>
                                  <div className="font-bold text-slate-900 leading-snug">{t.title}</div>
                                  <div className="text-[11px] font-medium text-indigo-700 truncate">{t.client}</div>

                                  {Array.isArray(t.labels) && t.labels.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {t.labels.slice(0, 3).map((lb: string) => (
                                        <span key={lb} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                                          {lb}
                                        </span>
                                      ))}
                                    </div>
                                  )}

                                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 text-[10px] text-slate-500">
                                    <span className="font-semibold text-slate-700">{t.assignee}</span>
                                    <div className="flex items-center gap-2">
                                      {totalSubs > 0 && (
                                        <span className="inline-flex items-center gap-0.5">
                                          <CheckSquare className="h-3 w-3" /> {doneSubs}/{totalSubs}
                                        </span>
                                      )}
                                      {(t.comments || []).length > 0 && (
                                        <span className="inline-flex items-center gap-0.5">
                                          <MessageSquare className="h-3 w-3" /> {t.comments.length}
                                        </span>
                                      )}
                                      <span>{t.due || "TBD"}</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* LIST VIEW TAB */}
              {tab === "list" && (
                <Card>
                  <CardHeader
                    title={`All Tasks List (${filteredTasks.length})`}
                    subtitle="Dense spreadsheet task view with instant stage & priority updates"
                    action={
                      <Button size="sm" icon={Plus} onClick={() => openCreateTask("todo")}>
                        New Task
                      </Button>
                    }
                  />
                  <div className="p-4 overflow-x-auto">
                    {filteredTasks.length === 0 ? (
                      <div className="text-center py-8 text-xs text-slate-400">No tasks match your filter.</div>
                    ) : (
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                            <th className="py-2 pr-3">Task</th>
                            <th className="py-2 pr-3">Project</th>
                            <th className="py-2 pr-3">Stage</th>
                            <th className="py-2 pr-3">Priority</th>
                            <th className="py-2 pr-3">Assignee</th>
                            <th className="py-2 pr-3">Due</th>
                            <th className="py-2 pr-3">Est / Logged</th>
                            <th className="py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredTasks.map((t) => {
                            const pri = PRIORITY_BADGE[t.priority] || PRIORITY_BADGE.medium;
                            return (
                              <tr key={t.id} className="hover:bg-slate-50">
                                <td className="py-2.5 pr-3">
                                  <button
                                    onClick={() => openEditTask(t)}
                                    className="font-bold text-slate-900 hover:text-emerald-700 text-left"
                                  >
                                    {t.title}
                                  </button>
                                  <div className="text-[10px] text-slate-400">{t.id}</div>
                                </td>
                                <td className="py-2.5 pr-3 font-medium text-slate-700">{t.client}</td>
                                <td className="py-2.5 pr-3">
                                  <select
                                    value={t.stage || "todo"}
                                    onChange={(e) => moveTaskStage(t.id, e.target.value)}
                                    className="px-2 py-1 border border-slate-200 rounded bg-white text-[11px] font-semibold"
                                  >
                                    {KANBAN_COLUMNS.map((c) => (
                                      <option key={c.id} value={c.id}>{c.label}</option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-2.5 pr-3">
                                  <Badge color={pri.color}>{pri.label}</Badge>
                                </td>
                                <td className="py-2.5 pr-3">{t.assignee}</td>
                                <td className="py-2.5 pr-3 text-slate-600">{t.due || "TBD"}</td>
                                <td className="py-2.5 pr-3 font-mono text-slate-600">
                                  {t.estimatedHours || 0}h / {t.loggedHours || 0}h
                                </td>
                                <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                                  <button onClick={() => openEditTask(t)} className="text-indigo-600 font-semibold hover:underline">
                                    Open
                                  </button>
                                  <button
                                    onClick={async () => {
                                      if (!window.confirm(`Delete task "${t.title}"?`)) return;
                                      await api.deletePmTask(t.id);
                                      showToast(`Deleted task "${t.title}"`);
                                      await loadPmData();
                                    }}
                                    className="text-red-500 hover:text-red-700"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 inline" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </Card>
              )}

              {/* MILESTONES & TIMELINE TAB */}
              {tab === "milestones" && (
                <Card>
                  <CardHeader
                    title={`Milestones & Delivery Timeline (${filteredMilestones.length})`}
                    subtitle="Track sprints, deliverables, deadlines & milestone completion across projects"
                    action={
                      <Button
                        size="sm"
                        icon={Plus}
                        onClick={() => {
                          setEditingMilestone(null);
                          setMilestoneForm({
                            clientId: selectedProjectId !== "all" ? selectedProjectId : projects[0]?.id || "",
                            title: "",
                            description: "",
                            startDate: new Date().toISOString().slice(0, 10),
                            dueDate: "",
                            status: "in-progress",
                            owner: user?.name || "",
                            progress: 0,
                          });
                          setMilestoneModalOpen(true);
                        }}
                      >
                        Add Milestone
                      </Button>
                    }
                  />
                  <div className="p-5 space-y-3">
                    {filteredMilestones.length === 0 ? (
                      <div className="text-center py-8 text-xs text-slate-400">
                        Koi milestone add nahi hai — sprint ya deliverable track karne ke liye <strong>Add Milestone</strong> click karein.
                      </div>
                    ) : (
                      filteredMilestones.map((m) => {
                        const msTasks = tasks.filter((t) => t.milestoneId === m.id);
                        const msDone = msTasks.filter((t) => t.stage === "done").length;
                        const computedPct = msTasks.length > 0 ? Math.round((msDone / msTasks.length) * 100) : m.progress;
                        const st = PM_STATUS_BADGE[m.status || "in-progress"] || PM_STATUS_BADGE["in-progress"];
                        return (
                          <div key={m.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-white text-xs">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-sm text-slate-900">{m.title}</span>
                                  <Badge color={st.color}>{st.label}</Badge>
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">{m.clientName}</span>
                                </div>
                                {m.description && <p className="text-slate-600 mt-1">{m.description}</p>}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                                  <Calendar className="h-3.5 w-3.5" />
                                  {m.startDate || "Start"} → {m.dueDate || "No deadline"}
                                </span>
                                <button
                                  onClick={() => {
                                    setEditingMilestone(m);
                                    setMilestoneForm({
                                      clientId: m.clientId,
                                      title: m.title,
                                      description: m.description || "",
                                      startDate: m.startDate || "",
                                      dueDate: m.dueDate || "",
                                      status: m.status || "in-progress",
                                      owner: m.owner || "",
                                      progress: m.progress || 0,
                                    });
                                    setMilestoneModalOpen(true);
                                  }}
                                  className="p-1 text-slate-400 hover:text-slate-700"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={async () => {
                                    if (!window.confirm(`Delete milestone "${m.title}"?`)) return;
                                    await api.deletePmMilestone(m.id);
                                    showToast(`Deleted milestone "${m.title}"`);
                                    await loadPmData();
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="space-y-1">
                              <div className="flex justify-between text-[11px] text-slate-500">
                                <span>Owner: {m.owner || "Team"} • Linked Tasks: {msDone}/{msTasks.length}</span>
                                <span className="font-bold text-slate-800">{computedPct}%</span>
                              </div>
                              <ProgressBar value={computedPct} color="#4f46e5" height={7} />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </Card>
              )}

              {/* TIMESHEETS TAB */}
              {tab === "timesheets" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <Card className="lg:col-span-4 p-5 space-y-3 h-fit">
                    <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <Clock className="h-4 w-4 text-emerald-600" />
                      Log Work Hours
                    </div>
                    <form onSubmit={handleLogTimesheet} className="space-y-3 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Project</label>
                        <select
                          required
                          value={timeForm.clientId}
                          onChange={(e) => setTimeForm({ ...timeForm, clientId: e.target.value, taskId: "" })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="">Select Project...</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Task (Optional)</label>
                        <select
                          value={timeForm.taskId}
                          onChange={(e) => setTimeForm({ ...timeForm, taskId: e.target.value })}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="">General project work</option>
                          {tasks
                            .filter((t) => !timeForm.clientId || t.clientId === timeForm.clientId)
                            .map((t) => (
                              <option key={t.id} value={t.id}>{t.title}</option>
                            ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Hours</label>
                          <input
                            type="number"
                            step="0.25"
                            min="0.25"
                            required
                            value={timeForm.hours}
                            onChange={(e) => setTimeForm({ ...timeForm, hours: Number(e.target.value) || 0.5 })}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Date</label>
                          <input
                            type="date"
                            required
                            value={timeForm.date}
                            onChange={(e) => setTimeForm({ ...timeForm, date: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Work Note</label>
                        <input
                          value={timeForm.note}
                          onChange={(e) => setTimeForm({ ...timeForm, note: e.target.value })}
                          placeholder="What did you complete?"
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-slate-700">
                        <input
                          type="checkbox"
                          checked={timeForm.billable}
                          onChange={(e) => setTimeForm({ ...timeForm, billable: e.target.checked })}
                        />
                        Billable Hours
                      </label>
                      <Button type="submit" className="w-full justify-center" icon={Plus} disabled={saving}>
                        {saving ? "Saving..." : "Log Hours"}
                      </Button>
                    </form>
                  </Card>

                  <Card className="lg:col-span-8">
                    <CardHeader
                      title={`Timesheet & User Work Hours (${totalHoursLogged}h Total)`}
                      subtitle="Har user ke logged hours aur project-wise kaam dekhein"
                      action={
                        <select
                          value={timesheetUserFilter}
                          onChange={(e) => setTimesheetUserFilter(e.target.value)}
                          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 font-semibold text-slate-700"
                        >
                          <option value="all">All Users</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.name}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      }
                    />
                    <div className="p-4 space-y-3">
                      {userWorkStats.length > 0 && (
                        <div className="flex flex-wrap gap-2 pb-2 border-b border-slate-100">
                          {userWorkStats.map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() =>
                                setTimesheetUserFilter((prev) => (prev === u.name ? "all" : u.name))
                              }
                              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 ${
                                timesheetUserFilter === u.name
                                  ? "bg-indigo-600 border-indigo-600 text-white"
                                  : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                              }`}
                            >
                              <span>{u.name}</span>
                              <span className="opacity-80">
                                {u.loggedHoursTotal}h • {formatDurationSeconds(u.activeTodaySeconds)} active
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {filteredTimeLogs.filter(
                        (l) => timesheetUserFilter === "all" || l.userName === timesheetUserFilter
                      ).length === 0 ? (
                        <div className="text-center py-8 text-xs text-slate-400">No hours logged yet.</div>
                      ) : (
                        filteredTimeLogs
                          .filter((l) => timesheetUserFilter === "all" || l.userName === timesheetUserFilter)
                          .map((l) => (
                            <div
                              key={l.id}
                              className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900">
                                  {l.userName} • <span className="text-emerald-700">{l.hours}h</span> • {l.clientName}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {l.taskTitle ? `Task: ${l.taskTitle} • ` : ""}
                                  {l.note || "Work logged"} • {l.date}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Badge color={l.billable ? "green" : "slate"}>
                                  {l.billable ? "Billable" : "Internal"}
                                </Badge>
                                <button
                                  onClick={async () => {
                                    await api.deletePmTimeLog(l.id);
                                    await loadPmData();
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </Card>
                </div>
              )}

              {/* TEAM & USERS TAB */}
              {tab === "team" && (
                <Card>
                  <CardHeader
                    title={`Users & Project Team Access (${users.length})`}
                    subtitle="Yahan se naye users add karein aur unhe specific projects assign karein (same login dono apps me kaam karega)"
                    action={
                      isAdmin && (
                        <Button
                          size="sm"
                          icon={UserPlus}
                          onClick={() => {
                            setEditingUser(null);
                            setUserForm({
                              name: "",
                              email: "",
                              password: "",
                              role: "user",
                              jobTitle: "Project Executive",
                              assignedClients: selectedProjectId !== "all" ? [selectedProjectId] : projects[0] ? [projects[0].id] : [],
                              isActive: true,
                            });
                            setUserModalOpen(true);
                          }}
                        >
                          Add User
                        </Button>
                      )
                    }
                  />
                  <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {users.map((u) => {
                      const uAdmin = u.role === "super_admin" || u.role === "admin";
                      return (
                        <div key={u.id} className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div className={`h-9 w-9 rounded-full flex items-center justify-center text-white font-bold ${uAdmin ? "bg-violet-600" : "bg-emerald-600"}`}>
                                {uAdmin ? <Shield className="h-4 w-4" /> : u.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div>
                                <div className="font-bold text-sm text-slate-900">{u.name}</div>
                                <div className="text-[11px] text-slate-500">{u.jobTitle}</div>
                                {u.email && <div className="text-[11px] text-slate-400">{u.email}</div>}
                              </div>
                            </div>
                            <Badge color={uAdmin ? "violet" : "blue"}>{u.role}</Badge>
                          </div>

                          <div className="space-y-1">
                            <div className="text-[10px] font-bold uppercase text-slate-400">Assigned Projects</div>
                            {uAdmin ? (
                              <Badge color="green">All Projects ({projects.length})</Badge>
                            ) : (u.assignedClients || []).length === 0 ? (
                              <span className="text-[11px] text-slate-400">No project assigned yet</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {(u.assignedClients || []).map((cid: string) => {
                                  const proj = projects.find((p) => p.id === cid);
                                  return (
                                    <span key={cid} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[10px]">
                                      {proj?.name || cid}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {isAdmin && u.role !== "super_admin" && (
                            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                              <button
                                onClick={() => {
                                  setEditingUser(u);
                                  setUserForm({
                                    name: u.name,
                                    email: u.email,
                                    password: "",
                                    role: u.role,
                                    jobTitle: u.jobTitle || "Project Executive",
                                    assignedClients: u.assignedClients || [],
                                    isActive: Boolean(u.isActive),
                                  });
                                  setUserModalOpen(true);
                                }}
                                className="font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
                              >
                                <Pencil className="h-3 w-3" /> Edit / Assign
                              </button>
                              <button
                                onClick={async () => {
                                  if (!window.confirm(`Delete user "${u.name}"?`)) return;
                                  await api.deleteUser(u.id);
                                  showToast(`Deleted user "${u.name}"`);
                                  await loadPmData();
                                }}
                                className="text-red-500 hover:text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {/* TEAM & PROJECT CHAT TAB */}
              {tab === "chat" && <EmbeddedTeamChat />}
            </>
          )}
        </main>
      </div>

      {/* TASK MODAL (CREATE / RICH EDIT WITH SUBTASKS & COMMENTS) */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingTask ? `Task: ${editingTask.id}` : "Create Project Task"}
              </h3>
              <button onClick={() => setTaskModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveTask} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Task Title *</label>
                <input
                  required
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  placeholder="e.g. Finalize Q4 product launch landing page"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Project</label>
                  <select
                    value={taskForm.clientId}
                    onChange={(e) => setTaskForm({ ...taskForm, clientId: e.target.value, milestoneId: "" })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">General</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Stage</label>
                  <select
                    value={taskForm.stage}
                    onChange={(e) => setTaskForm({ ...taskForm, stage: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {KANBAN_COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Priority</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assign To User *</label>
                  <select
                    value={taskForm.assignedUserId ? `uid:${taskForm.assignedUserId}` : `name:${taskForm.assignee}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith("uid:")) {
                        const uid = val.slice(4);
                        const u = users.find((x) => x.id === uid);
                        setTaskForm({
                          ...taskForm,
                          assignedUserId: uid,
                          assignee: u?.name || taskForm.assignee,
                        });
                      } else {
                        const nm = val.slice(5);
                        setTaskForm({
                          ...taskForm,
                          assignedUserId: "",
                          assignee: nm,
                        });
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {users.map((u) => (
                      <option key={`uid-${u.id}`} value={`uid:${u.id}`}>
                        {u.name} ({u.jobTitle || u.role})
                      </option>
                    ))}
                    {teamMembers
                      .filter((m) => !users.some((u) => u.name.toLowerCase() === m.name.toLowerCase()))
                      .map((m) => (
                        <option key={`tm-${m.id}`} value={`name:${m.name}`}>
                          {m.name} ({m.role})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={taskForm.startDate}
                    onChange={(e) => setTaskForm({ ...taskForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    value={taskForm.due}
                    onChange={(e) => setTaskForm({ ...taskForm, due: e.target.value })}
                    placeholder="2026-12-20 / Friday"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Est. Hours</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={taskForm.estimatedHours}
                    onChange={(e) => setTaskForm({ ...taskForm, estimatedHours: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Milestone</label>
                  <select
                    value={taskForm.milestoneId}
                    onChange={(e) => setTaskForm({ ...taskForm, milestoneId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">No milestone linked</option>
                    {milestones
                      .filter((m) => !taskForm.clientId || m.clientId === taskForm.clientId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>{m.title}</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Labels (comma separated)</label>
                  <input
                    value={taskForm.labelsText}
                    onChange={(e) => setTaskForm({ ...taskForm, labelsText: e.target.value })}
                    placeholder="Design, Frontend, Client Review"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description / Brief</label>
                <textarea
                  rows={3}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  placeholder="Task requirements, acceptance criteria, or links..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              {/* Subtasks Checklist */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <div className="font-bold text-slate-800">
                  Subtasks Checklist ({taskForm.subtasks.filter((s) => s.done).length}/{taskForm.subtasks.length})
                </div>
                {taskForm.subtasks.map((st, idx) => (
                  <div key={st.id} className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded border border-slate-200">
                    <label className="flex items-center gap-2 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={st.done}
                        onChange={() =>
                          setTaskForm({
                            ...taskForm,
                            subtasks: taskForm.subtasks.map((x, j) => (j === idx ? { ...x, done: !x.done } : x)),
                          })
                        }
                      />
                      <span className={st.done ? "line-through text-slate-400" : "text-slate-800"}>{st.title}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setTaskForm({
                          ...taskForm,
                          subtasks: taskForm.subtasks.filter((_, j) => j !== idx),
                        })
                      }
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    value={newSubtaskTitle}
                    onChange={(e) => setNewSubtaskTitle(e.target.value)}
                    placeholder="Add subtask..."
                    className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded bg-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      if (!newSubtaskTitle.trim()) return;
                      setTaskForm({
                        ...taskForm,
                        subtasks: [
                          ...taskForm.subtasks,
                          { id: `sub-${Date.now()}`, title: newSubtaskTitle.trim(), done: false },
                        ],
                      });
                      setNewSubtaskTitle("");
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>

              {editingTask && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Comments */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <div className="font-bold text-slate-800">Comments ({(editingTask.comments || []).length})</div>
                    <div className="space-y-1.5 max-h-28 overflow-y-auto">
                      {(editingTask.comments || []).map((c: any) => (
                        <div key={c.id} className="bg-white p-2 rounded border border-slate-200 text-[11px]">
                          <strong className="text-slate-900">{c.author}:</strong> {c.text}
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        value={newCommentText}
                        onChange={(e) => setNewCommentText(e.target.value)}
                        placeholder="Write update..."
                        className="flex-1 px-2 py-1 border border-slate-200 rounded bg-white"
                      />
                      <Button type="button" size="sm" variant="secondary" onClick={handleAddComment}>
                        Post
                      </Button>
                    </div>
                  </div>

                  {/* Quick Time Log */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <div className="font-bold text-slate-800">
                      Time Logged: {editingTask.loggedHours || 0}h / Est: {taskForm.estimatedHours}h
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.25"
                        min="0.25"
                        value={quickHours}
                        onChange={(e) => setQuickHours(e.target.value)}
                        placeholder="Hours (e.g. 1.5)"
                        className="flex-1 px-2 py-1 border border-slate-200 rounded bg-white"
                      />
                      <Button type="button" size="sm" variant="secondary" onClick={handleQuickLogTimeOnTask}>
                        Log Time
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-[11px] text-emerald-700 font-medium">
                  Assign karne par user ko instant In-App & Chrome Notification milega.
                </span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setTaskModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" icon={Check} disabled={saving}>
                    {saving ? "Saving..." : editingTask ? "Save Task Changes" : "Create Task"}
                  </Button>
                </div>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* SYNCED PROJECT MODAL */}
      {projectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingProject ? `Edit PM Details — ${editingProject.name}` : "Create Synced Project"}
              </h3>
              <button onClick={() => setProjectModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveProject} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Project Name *</label>
                  <input
                    required
                    disabled={Boolean(editingProject && !isAdmin)}
                    value={projectForm.name}
                    onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Industry / Category</label>
                  <input
                    value={projectForm.industry}
                    onChange={(e) => setProjectForm({ ...projectForm, industry: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">PM Status</label>
                  <select
                    value={projectForm.pmStatus}
                    onChange={(e) => setProjectForm({ ...projectForm, pmStatus: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="planning">Planning</option>
                    <option value="active">Active</option>
                    <option value="on-hold">On Hold</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Priority</label>
                  <select
                    value={projectForm.pmPriority}
                    onChange={(e) => setProjectForm({ ...projectForm, pmPriority: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Project Color</label>
                  <input
                    type="color"
                    value={projectForm.color}
                    onChange={(e) => setProjectForm({ ...projectForm, color: e.target.value })}
                    className="w-full h-9 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Project Lead</label>
                  <select
                    value={projectForm.pmLead}
                    onChange={(e) => setProjectForm({ ...projectForm, pmLead: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {assigneeOptions.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={projectForm.pmStartDate}
                    onChange={(e) => setProjectForm({ ...projectForm, pmStartDate: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Due Date</label>
                  <input
                    type="date"
                    value={projectForm.pmDueDate}
                    onChange={(e) => setProjectForm({ ...projectForm, pmDueDate: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Project Scope / Brief</label>
                <textarea
                  rows={2}
                  value={projectForm.pmDescription}
                  onChange={(e) => setProjectForm({ ...projectForm, pmDescription: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              {isAdmin && users.some((u) => u.role === "user") && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Assign Team Users to Project</label>
                  <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                    {users
                      .filter((u) => u.role === "user")
                      .map((u) => {
                        const checked = projectForm.assignedUserIds.includes(u.id);
                        return (
                          <label key={u.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setProjectForm({
                                  ...projectForm,
                                  assignedUserIds: checked
                                    ? projectForm.assignedUserIds.filter((id) => id !== u.id)
                                    : [...projectForm.assignedUserIds, u.id],
                                })
                              }
                            />
                            <span className="truncate">{u.name}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="secondary" size="sm" onClick={() => setProjectModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" icon={Check} disabled={saving}>
                  {saving ? "Saving..." : editingProject ? "Save Changes" : "Create Synced Project"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* MILESTONE MODAL */}
      {milestoneModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingMilestone ? "Edit Milestone" : "Add Project Milestone"}
              </h3>
              <button onClick={() => setMilestoneModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveMilestone} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Project *</label>
                <select
                  required
                  value={milestoneForm.clientId}
                  onChange={(e) => setMilestoneForm({ ...milestoneForm, clientId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select project...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Milestone Title *</label>
                <input
                  required
                  value={milestoneForm.title}
                  onChange={(e) => setMilestoneForm({ ...milestoneForm, title: e.target.value })}
                  placeholder="e.g. Phase 1 Launch Deliverables"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <textarea
                rows={2}
                value={milestoneForm.description}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, description: e.target.value })}
                placeholder="Deliverable details..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={milestoneForm.startDate}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, startDate: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={milestoneForm.dueDate}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, dueDate: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={milestoneForm.status}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, status: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="planned">Planned</option>
                    <option value="in-progress">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="delayed">Delayed</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Owner</label>
                  <select
                    value={milestoneForm.owner}
                    onChange={(e) => setMilestoneForm({ ...milestoneForm, owner: e.target.value })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {assigneeOptions.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="secondary" size="sm" onClick={() => setMilestoneModalOpen(false)}>Cancel</Button>
                <Button type="submit" size="sm" icon={Check} disabled={saving}>
                  {saving ? "Saving..." : "Save Milestone"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* USER ADD / EDIT MODAL */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? `Edit User — ${editingUser.name}` : "Add New Team User"}
              </h3>
              <button onClick={() => setUserModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Full Name"
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  required
                  placeholder="Job Title (e.g. Developer)"
                  value={userForm.jobTitle}
                  onChange={(e) => setUserForm({ ...userForm, jobTitle: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="email"
                  placeholder="Email address"
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  required={!editingUser}
                  type="password"
                  placeholder={editingUser ? "New password (optional)" : "Login Password"}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  className="px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="user">Team User (Assigned Projects Only)</option>
                <option value="admin">Admin (All Projects + Full Access)</option>
              </select>

              {userForm.role === "user" && (
                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">Assign Projects to {userForm.name || "User"}</div>
                  <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                    {projects.map((p) => {
                      const checked = userForm.assignedClients.includes(p.id);
                      return (
                        <label key={p.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setUserForm({
                                ...userForm,
                                assignedClients: checked
                                  ? userForm.assignedClients.filter((id) => id !== p.id)
                                  : [...userForm.assignedClients, p.id],
                              })
                            }
                          />
                          <span className="truncate">{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="secondary" size="sm" onClick={() => setUserModalOpen(false)}>Cancel</Button>
                <Button type="submit" size="sm" icon={CheckCircle2} disabled={saving}>
                  {saving ? "Saving..." : editingUser ? "Save User" : "Create User"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {inspectingUser && (
        <div
          className="fixed inset-0 z-[75] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectingUser(null)}
        >
          <div className="w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>
          <Card
            className="w-full overflow-hidden max-h-[88vh] flex flex-col"
          >
            <CardHeader
              title={`${inspectingUser.name} — Detailed Work & Time Breakdown`}
              subtitle={`${inspectingUser.jobTitle} • ${inspectingUser.online ? "Online Now" : "Offline"}`}
              action={
                <button
                  type="button"
                  onClick={() => setInspectingUser(null)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              }
            />
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-100">
                  <div className="font-extrabold text-base text-indigo-700">
                    {formatDurationSeconds(inspectingUser.activeTodaySeconds)}
                  </div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Active Today</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="font-extrabold text-base text-slate-800">
                    {formatDurationSeconds(inspectingUser.activeTotalSeconds)}
                  </div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Total Active</div>
                </div>
                <div className="p-3 rounded-xl bg-violet-50 border border-violet-100">
                  <div className="font-extrabold text-base text-violet-700">
                    {inspectingUser.loggedHoursTotal}h
                  </div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">Logged Hours</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                  <div className="font-extrabold text-base text-emerald-700">
                    {inspectingUser.tasksDone} / {inspectingUser.tasksTotal}
                  </div>
                  <div className="text-[10px] text-slate-500 font-semibold uppercase">
                    Done ({inspectingUser.completionPct}%)
                  </div>
                </div>
              </div>

              {Array.isArray(inspectingUser.projectBreakdown) && inspectingUser.projectBreakdown.length > 0 && (
                <div className="space-y-2">
                  <div className="font-bold uppercase text-[11px] text-slate-500">Project-Wise Kaam</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {inspectingUser.projectBreakdown.map((pb: any) => (
                      <div
                        key={pb.clientId}
                        className="p-2.5 rounded-lg border border-slate-200 bg-white flex items-center justify-between"
                      >
                        <span className="font-bold text-slate-800 truncate">{pb.clientName}</span>
                        <span className="text-[11px] text-slate-600 shrink-0">
                          <b className="text-emerald-700">{pb.tasksDone} done</b> •{" "}
                          <b className="text-amber-700">{pb.tasksOpen} open</b> • <b>{pb.hours}h</b>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="font-bold uppercase text-[11px] text-slate-500">Recent Work Logs</div>
                {Array.isArray(inspectingUser.recentLogs) && inspectingUser.recentLogs.length > 0 ? (
                  <div className="space-y-1.5">
                    {inspectingUser.recentLogs.map((l: any) => (
                      <div
                        key={l.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {l.clientName} {l.taskTitle ? `— ${l.taskTitle}` : ""}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {l.note || "Work logged"} • {l.date}
                          </div>
                        </div>
                        <Badge color="green">{l.hours}h</Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-slate-400 py-2">Abhi tak koi manual/timer timesheet log nahi hai.</div>
                )}
              </div>
            </div>
          </Card>
          </div>
        </div>
      )}

      <AccountProfileModal
        open={profileModalOpen}
        user={user}
        onClose={() => setProfileModalOpen(false)}
      />
    </div>
  );
}
