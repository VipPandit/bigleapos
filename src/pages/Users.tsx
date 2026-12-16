import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button } from "../components/ui";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { Plus, Pencil, Trash2, Shield, Users as UsersIcon, X, Check, Eye, EyeOff } from "lucide-react";

export function UsersPage({ currentUser }: { currentUser: any }) {
  const [users, setUsers] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "user",
    jobTitle: "Social Media Executive",
    assignedClients: [] as string[],
    isActive: true,
  });

  async function loadAll() {
    const [uRes, cRes] = await Promise.all([api.getUsers(), api.getClients()]);
    setUsers(uRes.users || []);
    setClients(cRes.clients || []);
  }

  useEffect(() => {
    loadAll().catch((e) => setNotice({ type: "err", text: e.message }));
  }, []);

  useWorkspaceSync(["users", "clients"], () => {
    loadAll().catch(() => {});
  });

  function openAdd() {
    setEditing(null);
    setForm({
      name: "",
      email: "",
      password: "",
      role: "user",
      jobTitle: "Social Media Executive",
      assignedClients: clients[0] ? [clients[0].id] : [],
      isActive: true,
    });
    setModalOpen(true);
  }

  function openEdit(u: any) {
    setEditing(u);
    setForm({
      name: u.name,
      email: u.email,
      password: "",
      role: u.role,
      jobTitle: u.jobTitle || "Social Media Executive",
      assignedClients: u.assignedClients || [],
      isActive: Boolean(u.isActive),
    });
    setModalOpen(true);
  }

  function toggleClient(clientId: string) {
    setForm((prev) => ({
      ...prev,
      assignedClients: prev.assignedClients.includes(clientId)
        ? prev.assignedClients.filter((id) => id !== clientId)
        : [...prev.assignedClients, clientId],
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await api.updateUser(editing.id, form);
        setNotice({ type: "ok", text: `Updated user "${form.name}"` });
      } else {
        await api.createUser(form);
        setNotice({ type: "ok", text: `Created user "${form.name}" (${form.email})` });
      }
      setModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setNotice({ type: "err", text: err.message });
    }
  }

  async function handleDelete(u: any) {
    if (!window.confirm(`Delete user "${u.name}" (${u.email})?`)) return;
    try {
      await api.deleteUser(u.id);
      setNotice({ type: "ok", text: `Deleted user "${u.name}"` });
      await loadAll();
    } catch (err: any) {
      setNotice({ type: "err", text: err.message });
    }
  }

  return (
    <div className="p-8 space-y-6">
      {notice && (
        <div
          className={
            "p-3 rounded-lg border text-sm flex items-center justify-between " +
            (notice.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800")
          }
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500 uppercase font-semibold">Total Accounts</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{users.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 uppercase font-semibold">Super Admin & Admins</div>
          <div className="text-2xl font-bold text-violet-600 mt-1">
            {users.filter((u) => u.role === "super_admin" || u.role === "admin").length}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500 uppercase font-semibold">Assigned Team Users</div>
          <div className="text-2xl font-bold text-blue-600 mt-1">
            {users.filter((u) => u.role === "user").length}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Users & Project Access Management"
          subtitle="Admin creates users and assigns specific client projects — users only see their assigned projects and tasks"
          action={<Button size="sm" icon={Plus} onClick={openAdd}>Create User</Button>}
        />
        <div className="p-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
              <tr>
                <th className="text-left p-3">User</th>
                <th className="text-left p-3">Role</th>
                <th className="text-left p-3">Job Title</th>
                <th className="text-left p-3">Assigned Projects</th>
                <th className="text-left p-3">Status</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isTopAdmin = u.role === "super_admin";
                return (
                  <tr key={u.id} className="hover:bg-slate-50/50">
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{u.name}</div>
                      <div className="text-xs text-slate-500 font-mono">{u.email}</div>
                    </td>
                    <td className="p-3">
                      <Badge color={u.role === "super_admin" ? "violet" : u.role === "admin" ? "blue" : "slate"}>
                        {u.role === "super_admin" ? (
                          <span className="inline-flex items-center gap-1"><Shield className="h-3 w-3" /> Super Admin</span>
                        ) : u.role === "admin" ? "Admin" : (
                          <span className="inline-flex items-center gap-1"><UsersIcon className="h-3 w-3" /> User</span>
                        )}
                      </Badge>
                    </td>
                    <td className="p-3 text-xs text-slate-600">{u.jobTitle}</td>
                    <td className="p-3">
                      {u.role !== "user" ? (
                        <Badge color="green">All Projects (Full Access)</Badge>
                      ) : (u.assignedClients || []).length === 0 ? (
                        <span className="text-xs text-amber-600">No projects assigned</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {u.assignedClients.map((cid: string) => {
                            const cl = clients.find((c) => c.id === cid);
                            return <Badge key={cid} color="blue">{cl?.name || cid}</Badge>;
                          })}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <Badge color={u.isActive ? "green" : "red"}>{u.isActive ? "Active" : "Disabled"}</Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openEdit(u)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                          title="Edit user & assigned projects"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {!isTopAdmin && u.id !== currentUser?.id && (
                          <button
                            onClick={() => handleDelete(u)}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                            title="Delete user"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? `Edit User — ${editing.name}` : "Create New User"}
              </h3>
              <button onClick={() => setModalOpen(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Full Name / Username</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Login Email</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">
                    {editing ? "Reset Password (optional)" : "Password"}
                  </label>
                  <div className="relative mt-1">
                    <input
                      type={showPassword ? "text" : "password"}
                      required={!editing}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder={editing ? "Leave blank to keep existing" : "Min 4 characters"}
                      className="w-full pl-3 pr-9 py-2 border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Job Title</label>
                  <input
                    value={form.jobTitle}
                    onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Access Role</label>
                  <select
                    disabled={editing?.role === "super_admin"}
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    <option value="user">User / Executive (Assigned Projects Only)</option>
                    <option value="account_manager">Account Manager / Strategist</option>
                    <option value="creator">Creator / Designer</option>
                    <option value="approver">Approver / Publisher</option>
                    <option value="client">Client Portal Reviewer (View & Approve)</option>
                    {currentUser?.role === "super_admin" && (
                      <option value="admin">Admin (Full Access)</option>
                    )}
                    {editing?.role === "super_admin" && (
                      <option value="super_admin">Super Admin</option>
                    )}
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={editing?.role === "super_admin"}
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    />
                    Account Active
                  </label>
                </div>
              </div>

              {!["super_admin", "admin"].includes(form.role) && (
                <div className="pt-2 border-t border-slate-100">
                  <label className="text-xs font-semibold text-slate-700 block mb-2">
                    Assign Projects (User will ONLY see checked projects & their work)
                  </label>
                  <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1">
                    {clients.map((c) => {
                      const checked = form.assignedClients.includes(c.id);
                      return (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => toggleClient(c.id)}
                          className={
                            "flex items-center gap-2 p-2 rounded-lg border text-left text-xs transition-colors " +
                            (checked
                              ? "border-violet-500 bg-violet-50 text-violet-900 font-semibold"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50")
                          }
                        >
                          <span
                            className={
                              "h-4 w-4 rounded flex items-center justify-center border " +
                              (checked ? "bg-violet-600 border-violet-600 text-white" : "border-slate-300 bg-white")
                            }
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <span className="truncate">{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold">
                  {editing ? "Save User" : "Create User"}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
