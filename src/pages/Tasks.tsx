import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button } from "../components/ui";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { useOptionalTeamChat } from "../context/ChatContext";
import { AlarmClock, CheckSquare, Clock, AlertTriangle, User, Plus, Pencil, Trash2, X } from "lucide-react";

export function Tasks({ user }: { user?: any }) {
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";
  const chat = useOptionalTeamChat();
  const activeRemindersCount = (chat?.reminders || []).filter((r) => r.status !== "done").length;
  const [filter, setFilter] = useState<string>("all");
  const [tasks, setTasks] = useState<any[]>([]);
  const [teamMembers, setTeamMembers] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);

  // Task Modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    client: "CRM Masters",
    clientId: "crm",
    assignee: "Priya S.",
    priority: "medium",
    due: "Today",
    status: "pending",
  });

  // Team Member Modal
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<any | null>(null);
  const [memberForm, setMemberForm] = useState({
    name: "",
    role: "Social Media Executive",
    email: "",
  });

  async function loadTasks() {
    const [tRes, cRes] = await Promise.all([api.getTasks(), api.getClients()]);
    setTasks(tRes.tasks || []);
    setTeamMembers(tRes.teamMembers || []);
    setClients(cRes.clients || []);
  }

  useEffect(() => {
    loadTasks().catch(() => {});
  }, []);

  useWorkspaceSync(["tasks", "pm", "clients", "users"], () => {
    loadTasks().catch(() => {});
  });

  async function handleToggle(t: any) {
    const nextStatus = t.status === "completed" ? "pending" : "completed";
    await api.updateTask(t.id, { status: nextStatus });
    await loadTasks();
  }

  function openAddTask() {
    setEditingTask(null);
    setTaskForm({
      title: "",
      client: clients[0]?.name || "CRM Masters",
      clientId: clients[0]?.id || "crm",
      assignee: teamMembers[0]?.name || "Priya S.",
      priority: "medium",
      due: "Today",
      status: "pending",
    });
    setTaskModalOpen(true);
  }

  function openEditTask(t: any) {
    setEditingTask(t);
    setTaskForm({
      title: t.title,
      client: t.client,
      clientId: t.client_id || "crm",
      assignee: t.assignee,
      priority: t.priority,
      due: t.due,
      status: t.status,
    });
    setTaskModalOpen(true);
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (editingTask) {
      await api.updateTask(editingTask.id, taskForm);
    } else {
      await api.createTask(taskForm);
    }
    setTaskModalOpen(false);
    await loadTasks();
  }

  async function handleDeleteTask(id: string) {
    if (!window.confirm("Delete this task?")) return;
    await api.deleteTask(id);
    await loadTasks();
  }

  function openAddMember() {
    setEditingMember(null);
    setMemberForm({ name: "", role: "Social Media Executive", email: "" });
    setMemberModalOpen(true);
  }

  function openEditMember(m: any) {
    setEditingMember(m);
    setMemberForm({ name: m.name, role: m.role, email: m.email || "" });
    setMemberModalOpen(true);
  }

  async function handleSaveMember(e: React.FormEvent) {
    e.preventDefault();
    if (editingMember) {
      await api.updateTeamMember(editingMember.id, memberForm);
    } else {
      await api.createTeamMember(memberForm);
    }
    setMemberModalOpen(false);
    await loadTasks();
  }

  async function handleDeleteMember(id: number) {
    if (!window.confirm("Remove this team member?")) return;
    await api.deleteTeamMember(id);
    await loadTasks();
  }

  const filtered =
    filter === "all"
      ? tasks
      : filter === "mine"
      ? tasks.filter(
          (t) =>
            (user?.id && t.assignedUserId === user.id) ||
            (user?.name && (t.assignee || "").toLowerCase().includes(user.name.split(/\s+/)[0].toLowerCase()))
        )
      : tasks.filter((t) => t.priority === filter);

  return (
    <div className="p-8 space-y-6">
      <div className="grid grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-blue-600 mb-1">
            <CheckSquare className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase">All Tasks</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{tasks.length}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-amber-600 mb-1">
            <Clock className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase">In Progress</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{tasks.filter((t) => t.status === "in-progress").length}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-red-600 mb-1">
            <AlertTriangle className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase">High Priority</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{tasks.filter((t) => t.priority === "high").length}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-emerald-600 mb-1">
            <CheckSquare className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase">Completed</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{tasks.filter((t) => t.status === "completed").length}</div>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <div className="lg:col-span-3">
          <Card>
            <CardHeader
              title="Project Tasks"
              subtitle="Add, edit, complete or delete agency tasks"
              action={
                <div className="flex items-center gap-2">
                  {chat && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={AlarmClock}
                      onClick={() => chat.setReminderModalOpen(true)}
                    >
                      My Alarms{activeRemindersCount > 0 ? ` (${activeRemindersCount})` : ""}
                    </Button>
                  )}
                  <Button size="sm" icon={Plus} onClick={openAddTask}>
                    New Task
                  </Button>
                </div>
              }
            />
            <div className="p-4">
              <div className="flex gap-2 mb-4">
                {[
                  { k: "all", label: "All" },
                  { k: "high", label: "High Priority" },
                  { k: "medium", label: "Medium" },
                  { k: "mine", label: "Mine" },
                ].map((f) => (
                  <button
                    key={f.k}
                    onClick={() => setFilter(f.k)}
                    className={
                      "px-3 py-1.5 text-xs font-medium rounded-md transition-colors " +
                      (filter === f.k ? "bg-violet-600 text-white" : "text-slate-600 bg-slate-100 hover:bg-slate-200")
                    }
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                {filtered.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:bg-slate-50/50">
                    <input
                      type="checkbox"
                      checked={t.status === "completed"}
                      onChange={() => handleToggle(t)}
                      className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-xs font-mono text-slate-400">{t.id}</span>
                        <Badge color={t.priority === "high" ? "red" : t.priority === "medium" ? "amber" : "slate"}>
                          {t.priority}
                        </Badge>
                        <Badge color={t.status === "completed" ? "green" : t.status === "in-progress" ? "blue" : "slate"}>
                          {t.status.replace("-", " ")}
                        </Badge>
                      </div>
                      <div className={"text-sm font-medium " + (t.status === "completed" ? "line-through text-slate-400" : "text-slate-900")}>
                        {t.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {t.client} • Due {t.due}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-slate-400" />
                      <span className="text-xs text-slate-600">{t.assignee}</span>
                    </div>
                    <button
                      onClick={() => openEditTask(t)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                      title="Edit task"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteTask(t.id)}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                      title="Delete task"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Team Members"
              subtitle="Per-project team"
              action={isAdmin ? <Button size="sm" variant="secondary" icon={Plus} onClick={openAddMember}>Add</Button> : undefined}
            />
            <div className="p-4 space-y-3">
              {teamMembers.map((m) => (
                <div key={m.id} className="flex items-center gap-2.5 group">
                  <div className="h-9 w-9 rounded-full bg-gradient-to-br from-violet-400 to-indigo-500 flex items-center justify-center text-white text-[11px] font-bold shrink-0">
                    {m.avatar}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{m.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{m.role}</div>
                  </div>
                  {isAdmin && (
                    <>
                      <button
                        onClick={() => openEditMember(m)}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-500 hover:bg-slate-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => handleDeleteMember(m.id)}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-red-500 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Add / Edit Task Modal */}
      {taskModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{editingTask ? "Edit Task" : "New Task"}</h3>
              <button onClick={() => setTaskModalOpen(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveTask} className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-600">Title</label>
                <input
                  required
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Client</label>
                  <select
                    value={taskForm.clientId}
                    onChange={(e) => {
                      const c = clients.find((x) => x.id === e.target.value);
                      setTaskForm({ ...taskForm, clientId: e.target.value, client: c?.name || e.target.value });
                    }}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Assignee</label>
                  <select
                    value={taskForm.assignee}
                    onChange={(e) => setTaskForm({ ...taskForm, assignee: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {Array.from(
                      new Set([
                        ...(user?.name ? [user.name] : []),
                        ...teamMembers.map((m) => m.name).filter(Boolean),
                        ...(taskForm.assignee ? [taskForm.assignee] : []),
                      ])
                    ).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Priority</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Status</label>
                  <select
                    value={taskForm.status}
                    onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="pending">Pending</option>
                    <option value="in-progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Due</label>
                  <input
                    value={taskForm.due}
                    onChange={(e) => setTaskForm({ ...taskForm, due: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setTaskModalOpen(false)}>Cancel</Button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold">
                  Save Task
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Add / Edit Team Member Modal */}
      {memberModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingMember ? "Edit Team Member" : "Add Team Member"}
              </h3>
              <button onClick={() => setMemberModalOpen(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveMember} className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-600">Full Name</label>
                <input
                  required
                  value={memberForm.name}
                  onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Role</label>
                <input
                  required
                  value={memberForm.role}
                  onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  value={memberForm.email}
                  onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setMemberModalOpen(false)}>Cancel</Button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold">
                  Save Member
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
