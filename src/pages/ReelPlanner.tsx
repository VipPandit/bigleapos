import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button, PlatformIcon } from "../components/ui";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import {
  CalendarPlus,
  Clapperboard,
  Film,
  Hash,
  Mic,
  Pencil,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const REEL_PLATFORMS = ["Instagram Reels", "YouTube Shorts", "Facebook Reels", "LinkedIn Video"];
const DURATIONS = ["15s", "30s", "45s", "60s"];
const STATUS_COLORS: Record<string, string> = {
  idea: "slate",
  scripted: "violet",
  filming: "amber",
  ready: "green",
};

export function ReelPlanner({ onOpenCalendar }: { onOpenCalendar?: () => void }) {
  const [reels, setReels] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [filterClient, setFilterClient] = useState<string>("all");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [selectedReel, setSelectedReel] = useState<any | null>(null);
  const [editing, setEditing] = useState(false);

  const [genForm, setGenForm] = useState({
    clientId: "",
    platform: "Instagram Reels",
    topic: "",
    duration: "30s",
    tone: "Engaging & Educational",
    scheduledDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  });

  async function loadAll() {
    const [rRes, cRes] = await Promise.all([api.getReels(), api.getClients()]);
    const list = rRes.reels || [];
    const cls = cRes.clients || [];
    setReels(list);
    setClients(cls);
    if (cls.length > 0 && !genForm.clientId) {
      setGenForm((f) => ({ ...f, clientId: cls[0].id }));
    }
    if (list.length > 0 && !selectedReel) {
      setSelectedReel(list[0]);
    }
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  useWorkspaceSync(["reels", "posts", "clients"], () => {
    loadAll().catch(() => {});
  });

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!genForm.clientId || !genForm.topic.trim()) return;
    setBusy(true);
    try {
      const res = await api.generateReelPlan(genForm);
      setMsg(`Generated Reel Plan "${res.reel.title}"`);
      setGenForm((f) => ({ ...f, topic: "" }));
      await loadAll();
      setSelectedReel(res.reel);
      setEditing(false);
    } catch (err: any) {
      setMsg(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit() {
    if (!selectedReel) return;
    setBusy(true);
    try {
      const res = await api.updateReel(selectedReel.id, selectedReel);
      setSelectedReel(res.reel);
      setEditing(false);
      setMsg("Saved Reel Plan updates");
      await loadAll();
    } catch (err: any) {
      setMsg(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Delete this Reel Plan?")) return;
    await api.deleteReel(id);
    if (selectedReel?.id === id) setSelectedReel(null);
    setMsg("Deleted Reel Plan");
    await loadAll();
  }

  async function handleConvertToPost(reel: any) {
    setBusy(true);
    try {
      const res = await api.convertReelToPost(reel.id, { scheduledDate: reel.scheduledDate });
      setMsg(`Scheduled "${reel.title}" onto Content Calendar (${res.post.scheduledDate})`);
      await loadAll();
      setSelectedReel(res.reel);
    } catch (err: any) {
      setMsg(`Error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  const visibleReels = filterClient === "all" ? reels : reels.filter((r) => r.clientId === filterClient);

  return (
    <div className="p-4 md:p-8 space-y-6">
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* AI Reel Plan Generator */}
      <Card>
        <CardHeader
          title="AI Reel & Short-Video Studio"
          subtitle="Generate viral 3-second hooks, scene-by-scene visual directions, voiceover scripts, captions & hashtags"
          action={<Clapperboard className="h-5 w-5 text-violet-600" />}
        />
        <form onSubmit={handleGenerate} className="p-5 grid grid-cols-1 md:grid-cols-6 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Brand / Project</label>
            <select
              value={genForm.clientId}
              onChange={(e) => setGenForm({ ...genForm, clientId: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Video Format</label>
            <select
              value={genForm.platform}
              onChange={(e) => setGenForm({ ...genForm, platform: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              {REEL_PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-slate-600">Duration</label>
            <select
              value={genForm.duration}
              onChange={(e) => setGenForm({ ...genForm, duration: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
            >
              {DURATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-[11px] font-semibold text-slate-600">Reel Idea / Topic</label>
            <input
              required
              placeholder="e.g. 3 automation secrets saving 10 hrs/week"
              value={genForm.topic}
              onChange={(e) => setGenForm({ ...genForm, topic: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {busy ? "Generating..." : "Generate Reel"}
            </button>
          </div>
        </form>
      </Card>

      {/* Split View: Saved Reel Ideas List + Detailed Production Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5">
          <CardHeader
            title={`Planned Reels (${visibleReels.length})`}
            action={
              <select
                value={filterClient}
                onChange={(e) => setFilterClient(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white"
              >
                <option value="all">All Brands</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            }
          />
          <div className="p-3 space-y-2 max-h-[600px] overflow-y-auto">
            {visibleReels.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No reel plans yet. Enter a topic above to generate a complete script, hook & scenes.
              </div>
            ) : (
              visibleReels.map((r) => (
                <button
                  key={r.id}
                  onClick={() => { setSelectedReel(r); setEditing(false); }}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all space-y-1.5 ${
                    selectedReel?.id === r.id
                      ? "border-violet-500 bg-violet-50/40 ring-1 ring-violet-300"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-violet-700">{r.clientName || r.clientId} • {r.duration}</span>
                    <Badge color={STATUS_COLORS[r.status] || "slate"}>{r.status}</Badge>
                  </div>
                  <div className="text-sm font-bold text-slate-900 line-clamp-1">{r.title}</div>
                  <div className="text-xs text-slate-500 line-clamp-1">Hook: {r.hook}</div>
                </button>
              ))
            )}
          </div>
        </Card>

        <Card className="lg:col-span-7">
          {selectedReel ? (
            <>
              <CardHeader
                title={selectedReel.title}
                subtitle={`${selectedReel.clientName} • ${selectedReel.platform} • ${selectedReel.duration}`}
                action={
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={CalendarPlus}
                      onClick={() => handleConvertToPost(selectedReel)}
                    >
                      Schedule to Calendar
                    </Button>
                    {onOpenCalendar && (
                      <Button variant="ghost" size="sm" onClick={onOpenCalendar}>View Calendar</Button>
                    )}
                    <button
                      onClick={() => setEditing(!editing)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                      title="Edit Reel Plan"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(selectedReel.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                      title="Delete Reel Plan"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                }
              />
              <div className="p-5 space-y-4">
                {editing ? (
                  <div className="space-y-3 text-sm">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Title</label>
                        <input
                          value={selectedReel.title}
                          onChange={(e) => setSelectedReel({ ...selectedReel, title: e.target.value })}
                          className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-600">Status</label>
                        <select
                          value={selectedReel.status}
                          onChange={(e) => setSelectedReel({ ...selectedReel, status: e.target.value })}
                          className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                        >
                          <option value="idea">Idea</option>
                          <option value="scripted">Scripted</option>
                          <option value="filming">Filming</option>
                          <option value="ready">Ready / Scheduled</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Opening Hook (First 3s)</label>
                      <input
                        value={selectedReel.hook || ""}
                        onChange={(e) => setSelectedReel({ ...selectedReel, hook: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Full Script</label>
                      <textarea
                        rows={4}
                        value={selectedReel.script || ""}
                        onChange={(e) => setSelectedReel({ ...selectedReel, script: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">Voiceover Narration</label>
                      <textarea
                        rows={3}
                        value={selectedReel.voiceover || ""}
                        onChange={(e) => setSelectedReel({ ...selectedReel, voiceover: e.target.value })}
                        className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
                      <Button size="sm" icon={Save} onClick={handleSaveEdit}>Save Changes</Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 mb-1">
                        3-Second Viral Hook
                      </div>
                      <div className="text-sm font-semibold text-slate-900">{selectedReel.hook}</div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Film className="h-3.5 w-3.5" /> Scene-by-Scene Visual Suggestions
                      </div>
                      <div className="space-y-2">
                        {(selectedReel.scenes || []).map((sc: string, i: number) => (
                          <div key={i} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                            {sc}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="text-xs font-bold text-slate-700">Shooting Script</div>
                        <pre className="text-xs text-slate-600 whitespace-pre-wrap font-sans leading-relaxed">
                          {selectedReel.script}
                        </pre>
                      </div>
                      <div className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                          <Mic className="h-3.5 w-3.5 text-violet-600" /> Voiceover Cue
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">{selectedReel.voiceover}</p>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700">Post Caption & CTA</span>
                        <PlatformIcon platform={selectedReel.platform.includes("YouTube") ? "YouTube" : "Instagram"} size={13} />
                      </div>
                      <p className="text-xs text-slate-700">{selectedReel.caption}</p>
                      <div className="text-xs font-semibold text-violet-700">CTA: {selectedReel.cta}</div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(selectedReel.hashtags || []).map((h: string) => (
                          <span key={h} className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                            <Hash className="h-3 w-3" /> {h.replace(/^#/, "")}
                          </span>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="p-12 text-center text-sm text-slate-400">
              Select a Reel Plan on the left or generate a new one above.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
