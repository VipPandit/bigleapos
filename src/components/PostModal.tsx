import { useEffect, useState } from "react";
import { Card, Button, Badge } from "./ui";
import { platforms } from "../data/mockData";
import { api } from "../lib/api";
import { Sparkles, Trash2, X, Lock, Unlock, Unlink, RotateCcw, Copy, CheckCircle2, History } from "lucide-react";

type PostModalProps = {
  open: boolean;
  initialPost?: any | null;
  clients: any[];
  defaultStatus?: string;
  onClose: () => void;
  onSaved: (msg?: string) => Promise<void> | void;
};

const STATUS_OPTIONS = [
  "draft",
  "ai-review",
  "in-production",
  "internal-approval",
  "revision",
  "client-approval",
  "scheduled",
  "published",
];

export function PostModal({
  open,
  initialPost,
  clients,
  defaultStatus = "scheduled",
  onClose,
  onSaved,
}: PostModalProps) {
  const isEdit = Boolean(initialPost?.id);
  const [form, setForm] = useState<any>({
    clientId: "crm",
    platform: "LinkedIn",
    platforms: ["LinkedIn"],
    distributionMode: "independent",
    topic: "",
    caption: "",
    cta: "",
    pillar: "",
    imagePrompt: "",
    mediaUrl: "",
    mediaType: "none",
    scheduledDate: new Date().toISOString().slice(0, 10),
    scheduledTime: "10:00",
    timezone: "Asia/Kolkata",
    status: defaultStatus,
    assignee: "Priya S.",
    updateLinked: false,
  });
  const [saving, setSaving] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);
  const [versions, setVersions] = useState<any[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setShowVersions(false);
    setVersions([]);
    if (initialPost) {
      setForm({
        clientId: initialPost.clientId || clients[0]?.id || "crm",
        platform: initialPost.platform || "LinkedIn",
        platforms: [initialPost.platform || "LinkedIn"],
        distributionMode: initialPost.distributionMode || "independent",
        topic: initialPost.topic || "",
        caption: initialPost.caption || "",
        cta: initialPost.cta || "",
        pillar: initialPost.pillar || "",
        imagePrompt: initialPost.imagePrompt || "",
        mediaUrl: initialPost.mediaUrl || "",
        mediaType: initialPost.mediaType || "none",
        scheduledDate: initialPost.scheduledDate || new Date().toISOString().slice(0, 10),
        scheduledTime: initialPost.scheduledTime || "10:00",
        timezone: initialPost.timezone || "Asia/Kolkata",
        status: initialPost.status || defaultStatus,
        assignee: initialPost.assignee || "Priya S.",
        updateLinked: Boolean(initialPost.isLinked),
      });
      if (initialPost.id) {
        api.getPostVersions(initialPost.id).then((r) => setVersions(r.versions || [])).catch(() => {});
      }
    } else {
      setForm({
        clientId: clients[0]?.id || "crm",
        platform: "LinkedIn",
        platforms: ["LinkedIn"],
        distributionMode: "independent",
        topic: "",
        caption: "",
        cta: "",
        pillar: "",
        mediaUrl: "",
        mediaType: "none",
        scheduledDate: new Date().toISOString().slice(0, 10),
        scheduledTime: new Date(Date.now() + 5 * 60000).toTimeString().slice(0, 5),
        timezone: "Asia/Kolkata",
        status: defaultStatus,
        assignee: "Priya S.",
        updateLinked: false,
      });
    }
  }, [open, initialPost, clients, defaultStatus]);

  if (!open) return null;

  function toggleTargetPlatform(name: string) {
    setForm((prev: any) => {
      const exists = prev.platforms.includes(name);
      const next = exists ? prev.platforms.filter((p: string) => p !== name) : [...prev.platforms, name];
      return {
        ...prev,
        platforms: next.length > 0 ? next : [name],
        platform: next[0] || name,
      };
    });
  }

  async function handleAiDraft() {
    if (!form.topic.trim()) {
      setErr("Enter a topic first so AI can draft the caption.");
      return;
    }
    setAiDrafting(true);
    setErr(null);
    try {
      const res = await api.runOpenAIGenerate({
        clientId: form.clientId,
        platform: form.platform,
        topic: form.topic,
      });
      setForm((f: any) => ({ ...f, caption: res.caption }));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setAiDrafting(false);
    }
  }

  async function handleRegenerate(mode: "caption" | "hook" | "cta") {
    if (!isEdit) return;
    setAiDrafting(true);
    setErr(null);
    try {
      const res = await api.regeneratePost(initialPost.id, mode);
      setForm((f: any) => ({
        ...f,
        topic: res.post.topic,
        caption: res.post.caption,
        cta: res.post.cta || f.cta,
        status: res.post.status,
      }));
      await onSaved(`Regenerated ${mode} for ${initialPost.id}`);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setAiDrafting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      if (isEdit) {
        await api.updatePost(initialPost.id, form);
        await onSaved(`Updated post ${initialPost.id}${form.updateLinked && initialPost.isLinked ? " (+ linked posts)" : ""}`);
      } else {
        const res = await api.createPost(form);
        await onSaved(`Created ${(res as any).posts?.length || 1} post(s)`);
      }
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!isEdit || !window.confirm(`Delete post ${initialPost.id}?`)) return;
    setSaving(true);
    try {
      await api.deletePost(initialPost.id);
      await onSaved(`Deleted post ${initialPost.id}`);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">
              {isEdit ? `Edit Post (${initialPost.id})` : "Create / Schedule Post"}
            </h3>
            {isEdit && initialPost.versionLocked && <Badge color="blue">Locked v{initialPost.version}</Badge>}
            {isEdit && initialPost.isLinked && <Badge color="violet">Linked ({initialPost.distributionMode})</Badge>}
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick Toolbar for Existing Posts */}
        {isEdit && (
          <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-100">
            <Button
              variant="secondary"
              size="sm"
              icon={initialPost.versionLocked ? Unlock : Lock}
              onClick={async () => {
                await api.lockPost(initialPost.id);
                await onSaved(initialPost.versionLocked ? "Post unlocked" : "Post locked");
                onClose();
              }}
            >
              {initialPost.versionLocked ? "Unlock" : "Lock"}
            </Button>
            {initialPost.isLinked && (
              <Button
                variant="secondary"
                size="sm"
                icon={Unlink}
                onClick={async () => {
                  await api.unlinkPost(initialPost.id);
                  await onSaved("Unlinked variant from group");
                  onClose();
                }}
              >
                Unlink
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={Copy}
              onClick={async () => {
                await api.duplicatePost(initialPost.id);
                await onSaved(`Duplicated post ${initialPost.id}`);
                onClose();
              }}
            >
              Duplicate
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={History}
              onClick={() => setShowVersions(!showVersions)}
            >
              Versions ({versions.length})
            </Button>
            {initialPost.status !== "published" && (
              <Button
                variant="success"
                size="sm"
                icon={CheckCircle2}
                onClick={async () => {
                  const url = window.prompt("Optional live post URL after manual publish:", "") ?? "";
                  await api.manualPublishPost(initialPost.id, url);
                  await onSaved(`Marked ${initialPost.id} as published manually`);
                  onClose();
                }}
              >
                Manual Publish Done
              </Button>
            )}
          </div>
        )}

        {showVersions && versions.length > 0 && (
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 max-h-40 overflow-y-auto text-xs">
            <div className="font-bold text-slate-700">Content Version History</div>
            {versions.map((v) => (
              <div key={v.version} className="flex items-center justify-between gap-2 bg-white p-2 rounded border border-slate-100">
                <div className="min-w-0">
                  <span className="font-bold">v{v.version}</span> • {v.changedBy} — <span className="text-slate-500">{v.changeNote}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await api.restorePostVersion(initialPost.id, v.version);
                    setForm((f: any) => ({ ...f, topic: res.post.topic, caption: res.post.caption, status: res.post.status }));
                    await onSaved(`Restored v${v.version}`);
                  }}
                  className="text-violet-600 font-semibold hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="h-3 w-3" /> Restore
                </button>
              </div>
            ))}
          </div>
        )}

        {err && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Client / Brand</label>
              <select
                disabled={isEdit}
                value={form.clientId}
                onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Distribution Mode</label>
              <select
                disabled={isEdit}
                value={form.distributionMode}
                onChange={(e) => setForm({ ...form, distributionMode: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="independent">Independent per platform</option>
                <option value="same">Same content (linked across platforms)</option>
                <option value="adapted">Adapted variants (linked master idea)</option>
                <option value="mixed">Mixed (custom override)</option>
              </select>
            </div>
          </div>

          {!isEdit ? (
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">Destination Platform(s)</label>
              <div className="flex flex-wrap gap-1.5">
                {platforms.map((p) => {
                  const sel = form.platforms.includes(p.name);
                  return (
                    <button
                      type="button"
                      key={p.name}
                      onClick={() => toggleTargetPlatform(p.name)}
                      className={`px-2.5 py-1 rounded-full text-xs border ${
                        sel ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            initialPost.isLinked && (
              <label className="flex items-center gap-2 text-xs font-medium text-violet-700 bg-violet-50 p-2 rounded-lg">
                <input
                  type="checkbox"
                  checked={form.updateLinked}
                  onChange={(e) => setForm({ ...form, updateLinked: e.target.checked })}
                />
                Apply topic/caption changes to all linked platform siblings (invalidates locked approvals)
              </label>
            )
          )}

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600">Topic / Hook</label>
              {isEdit && !initialPost.versionLocked && (
                <button type="button" onClick={() => handleRegenerate("hook")} className="text-[11px] text-violet-600 hover:underline">
                  Regenerate Hook
                </button>
              )}
            </div>
            <input
              required
              value={form.topic}
              onChange={(e) => setForm({ ...form, topic: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600">Caption</label>
              <div className="flex items-center gap-3">
                {isEdit && !initialPost.versionLocked && (
                  <button type="button" onClick={() => handleRegenerate("caption")} className="text-[11px] text-indigo-600 hover:underline">
                    Regenerate Caption
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAiDraft}
                  disabled={aiDrafting}
                  className="text-xs font-medium text-violet-600 hover:text-violet-800 inline-flex items-center gap-1"
                >
                  <Sparkles className="h-3 w-3" />
                  {aiDrafting ? "Drafting..." : "AI Draft"}
                </button>
              </div>
            </div>
            <textarea
              required
              rows={4}
              value={form.caption}
              onChange={(e) => setForm({ ...form, caption: e.target.value })}
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600">CTA</label>
                {isEdit && !initialPost.versionLocked && (
                  <button type="button" onClick={() => handleRegenerate("cta")} className="text-[11px] text-violet-600 hover:underline">
                    Regenerate CTA
                  </button>
                )}
              </div>
              <input
                value={form.cta}
                onChange={(e) => setForm({ ...form, cta: e.target.value })}
                placeholder="Book demo / Comment below"
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Content Pillar</label>
              <input
                value={form.pillar}
                onChange={(e) => setForm({ ...form, pillar: e.target.value })}
                placeholder="Education / Case Study / Promo"
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-semibold text-slate-600">Media URL (optional)</label>
              <input
                value={form.mediaUrl}
                onChange={(e) => setForm({ ...form, mediaUrl: e.target.value })}
                placeholder="https://..."
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Media Type</label>
              <select
                value={form.mediaType}
                onChange={(e) => setForm({ ...form, mediaType: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="none">Text Only</option>
                <option value="image">Image</option>
                <option value="video">Video / Reel</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-600">AI Image Prompt (with Brand Logo & Guidelines)</label>
              {isEdit && !initialPost.versionLocked && (
                <button
                  type="button"
                  disabled={aiDrafting}
                  onClick={async () => {
                    setAiDrafting(true);
                    setErr(null);
                    try {
                      const imgRes: any = await api.generateChatGPTImage(initialPost.id, form.imagePrompt);
                      setForm((f: any) => ({
                        ...f,
                        mediaUrl: imgRes.mediaUrl,
                        mediaType: "image",
                        imagePrompt: imgRes.imagePrompt || f.imagePrompt,
                      }));
                      await onSaved(`Generated visual for ${initialPost.id}`);
                    } catch (e: any) {
                      setErr(e?.message || "Image generation failed");
                    } finally {
                      setAiDrafting(false);
                    }
                  }}
                  className="text-[11px] font-semibold text-violet-600 hover:underline inline-flex items-center gap-1"
                >
                  <Sparkles className="h-3 w-3" />
                  {aiDrafting ? "Generating..." : form.mediaUrl ? "Regenerate Image from Prompt" : "Generate Image from Prompt"}
                </button>
              )}
            </div>
            <textarea
              rows={2}
              value={form.imagePrompt}
              onChange={(e) => setForm({ ...form, imagePrompt: e.target.value })}
              placeholder="Describe visual scene, colors, mood & layout..."
              className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Date</label>
              <input
                type="date"
                required
                value={form.scheduledDate}
                onChange={(e) => setForm({ ...form, scheduledDate: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Exact Time</label>
              <input
                type="time"
                required
                value={form.scheduledTime}
                onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">Assignee</label>
              <input
                value={form.assignee}
                onChange={(e) => setForm({ ...form, assignee: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Timezone</label>
              <select
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="Asia/Kolkata">IST (Asia/Kolkata)</option>
                <option value="UTC">UTC</option>
                <option value="America/New_York">EST (New York)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {isEdit ? (
              <Button variant="danger" size="sm" icon={Trash2} onClick={handleDelete}>
                Delete Post
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-sm font-medium rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 text-white"
              >
                {saving ? "Saving..." : isEdit ? "Save Changes" : "Save & Schedule"}
              </button>
            </div>
          </div>
        </form>
      </Card>
    </div>
  );
}
