import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button } from "../components/ui";
import { implementationPhases } from "../data/mockData";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import {
  Play, Pause, RefreshCw, Clock, Activity, CheckCircle2, Zap,
  GitBranch, Calendar as CalIcon, Plus, Pencil, Trash2, X
} from "lucide-react";

export function Automations() {
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWf, setEditingWf] = useState<any | null>(null);
  const [wfForm, setWfForm] = useState({ name: "", trigger: "Manual / API", status: "active" });

  async function loadWorkflows() {
    const res = await api.getWorkflows();
    setWorkflows(res.workflows || []);
  }

  useEffect(() => {
    loadWorkflows().catch(() => {});
  }, []);

  useWorkspaceSync(["publishing", "posts", "ai", "clients"], () => {
    loadWorkflows().catch(() => {});
  });

  async function handleRun(id: string) {
    await api.runWorkflow(id);
    await loadWorkflows();
  }

  async function handleToggle(id: string) {
    await api.toggleWorkflow(id);
    await loadWorkflows();
  }

  function openAdd() {
    setEditingWf(null);
    setWfForm({ name: "", trigger: "Daily 10:00", status: "active" });
    setModalOpen(true);
  }

  function openEdit(w: any) {
    setEditingWf(w);
    setWfForm({ name: w.name, trigger: w.trigger, status: w.status });
    setModalOpen(true);
  }

  async function handleSaveWf(e: React.FormEvent) {
    e.preventDefault();
    if (editingWf) {
      await api.updateWorkflow(editingWf.id, wfForm);
    } else {
      await api.createWorkflow(wfForm);
    }
    setModalOpen(false);
    await loadWorkflows();
  }

  async function handleDeleteWf(id: string) {
    if (!window.confirm(`Delete workflow ${id}?`)) return;
    await api.deleteWorkflow(id);
    await loadWorkflows();
  }

  const activeCount = workflows.filter((w) => w.status === "active").length;
  const totalRuns = workflows.reduce((a, w) => a + w.runs, 0);
  const paused = workflows.filter((w) => w.status === "paused").length;

  return (
    <div className="p-8 space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-emerald-600 mb-1">
            <Activity className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Active Workflows</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {activeCount}<span className="text-base text-slate-400">/{workflows.length}</span>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-violet-600 mb-1">
            <Zap className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Total Runs</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{totalRuns.toLocaleString()}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-amber-600 mb-1">
            <Pause className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Paused</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{paused}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-blue-600 mb-1">
            <GitBranch className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Engine</span>
          </div>
          <div className="text-lg font-bold text-slate-900">
            Node.js <span className="text-xs font-normal text-slate-500">Direct API</span>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="API Automation Workflows"
          subtitle="Add, edit, run, pause or delete automated workflows"
          action={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" icon={RefreshCw} onClick={loadWorkflows}>Refresh</Button>
              <Button size="sm" icon={Plus} onClick={openAdd}>New Workflow</Button>
            </div>
          }
        />
        <div className="p-4">
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase">ID</th>
                  <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase">Workflow</th>
                  <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase">Trigger</th>
                  <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase text-center">Runs</th>
                  <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase">Last Run</th>
                  <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase">Status</th>
                  <th className="p-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workflows.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/50">
                    <td className="p-3 font-mono text-xs text-violet-600 font-semibold">{w.id}</td>
                    <td className="p-3 font-medium text-slate-900">{w.name}</td>
                    <td className="p-3 text-slate-600 text-xs">
                      {w.trigger.includes("Daily") || w.trigger.includes("Weekly") || w.trigger.includes("Monthly") ? (
                        <span className="inline-flex items-center gap-1">
                          <CalIcon className="h-3 w-3" /> {w.trigger}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Zap className="h-3 w-3" /> {w.trigger}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center text-slate-700 font-semibold tabular-nums">{w.runs}</td>
                    <td className="p-3 text-slate-500 text-xs">{w.lastRun}</td>
                    <td className="p-3">
                      {w.status === "active" ? (
                        <Badge color="green">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Active
                          </span>
                        </Badge>
                      ) : (
                        <Badge color="slate">
                          <span className="inline-flex items-center gap-1">
                            <Pause className="h-2.5 w-2.5" />
                            Paused
                          </span>
                        </Badge>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1 justify-end">
                        <button
                          onClick={() => handleRun(w.id)}
                          title="Run workflow now"
                          className="p-1.5 rounded hover:bg-emerald-50 text-emerald-600"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggle(w.id)}
                          title="Toggle active/paused"
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500"
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => openEdit(w)}
                          title="Edit workflow"
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-500"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteWf(w.id)}
                          title="Delete workflow"
                          className="p-1.5 rounded hover:bg-red-50 text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Implementation Roadmap – 60 Days" subtitle="Pilot with 3 clients, then replicate across all 8" />
        <div className="p-5">
          <div className="relative mb-6 px-4">
            <div className="absolute left-4 right-4 top-5 h-0.5 bg-slate-200" />
            <div className="relative grid grid-cols-8 gap-2">
              {["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"].map((w, i) => {
                const current = i === 2;
                return (
                  <div key={w} className="flex flex-col items-center">
                    <div
                      className={
                        "h-10 w-10 rounded-full flex items-center justify-center z-10 text-xs font-bold " +
                        (current
                          ? "bg-violet-600 text-white ring-4 ring-violet-200"
                          : i < 2
                          ? "bg-emerald-500 text-white"
                          : "bg-white border-2 border-slate-300 text-slate-400")
                      }
                    >
                      {current ? <Clock className="h-4 w-4" /> : i < 2 ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 font-semibold">{w}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="space-y-2">
            {implementationPhases.map((p, i) => (
              <div key={i} className="flex items-center gap-4 p-3 rounded-lg border border-slate-200 hover:bg-slate-50/50">
                <div className="h-8 w-8 rounded flex items-center justify-center text-white text-xs font-bold shrink-0" style={{ backgroundColor: p.color }}>
                  {i + 1}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-semibold text-slate-900">{p.phase}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{p.deliverables}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-700">{p.timeline}</div>
                  <Badge color={i < 3 ? "green" : i === 3 ? "blue" : "slate"}>
                    {i < 2 ? "Completed" : i === 2 ? "In Progress" : i === 3 ? "Next up" : "Planned"}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingWf ? `Edit Workflow (${editingWf.id})` : "New Workflow"}
              </h3>
              <button onClick={() => setModalOpen(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveWf} className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-600">Workflow Name</label>
                <input
                  required
                  value={wfForm.name}
                  onChange={(e) => setWfForm({ ...wfForm, name: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Trigger / Schedule</label>
                <input
                  required
                  value={wfForm.trigger}
                  onChange={(e) => setWfForm({ ...wfForm, trigger: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Status</label>
                <select
                  value={wfForm.status}
                  onChange={(e) => setWfForm({ ...wfForm, status: e.target.value })}
                  className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold">
                  Save Workflow
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
