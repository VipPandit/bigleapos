import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button, PlatformIcon } from "../components/ui";
import { PostModal } from "../components/PostModal";
import { ImagePromptModal } from "../components/ImagePromptModal";
import { approvalRules } from "../data/mockData";
import { api, withAuthToken } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { openImageLightbox } from "../components/ImageLightbox";
import { Check, X, MessageSquare, Clock, Image as ImageIcon, AlertCircle, Pencil, Trash2, Plus, Bot, Sparkles, Maximize2 } from "lucide-react";

export function Approvals() {
  const [tab, setTab] = useState<"client" | "internal" | "rules">("client");
  const [posts, setPosts] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<any | null>(null);
  const [imagePromptPost, setImagePromptPost] = useState<any | null>(null);
  const [scheduleOverrides, setScheduleOverrides] = useState<Record<string, { date: string; time: string }>>({});

  async function loadAll() {
    const [pRes, cRes] = await Promise.all([api.getPosts(), api.getClients()]);
    setPosts(pRes.posts || []);
    setClients(cRes.clients || []);
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  useWorkspaceSync(["posts", "publishing", "clients"], () => {
    loadAll().catch(() => {});
  });

  const clientApproval = posts.filter((p) => p.status === "client-approval");
  const internalApproval = posts.filter((p) => p.status === "internal-approval");
  const revisionCount = posts.filter((p) => p.status === "revision").length;
  const approvedCount = posts.filter((p) => p.status === "scheduled" || p.status === "published").length;

  async function handleApprove(p: any, stage: "internal" | "client") {
    const ov = scheduleOverrides[p.id];
    const scheduledDate = ov?.date || p.scheduledDate;
    const scheduledTime = ov?.time || p.scheduledTime;
    const res = await api.approvePost(p.id, {
      stage,
      approver: stage === "client" ? "Client Portal" : "Rahul Verma",
      scheduledDate,
      scheduledTime,
    });
    const finalStatus = res.post?.status;
    setNotice(
      stage === "client"
        ? finalStatus === "published"
          ? `Approved ${p.id} — scheduled time was already due, so it auto-published immediately!`
          : `Approved ${p.id} — locked & scheduled for ${scheduledDate} ${scheduledTime}. Auto-publisher will post it on time.`
        : `Internal approval passed for ${p.id} — sent to Client Approval.`
    );
    await loadAll();
  }

  async function handleRequestChanges(p: any, stage: "internal" | "client") {
    const comment = window.prompt("What changes are requested?", "Refine hook and CTA") || "Changes requested";
    await api.requestChanges(p.id, { stage, comment });
    setNotice(`Moved ${p.id} to Revision and created a task.`);
    await loadAll();
  }

  async function handleReminder(p: any) {
    await api.sendReminder(p.id);
    setNotice(`Sent WhatsApp & Email approval reminder for ${p.id}.`);
  }

  async function handleDelete(p: any) {
    if (!window.confirm(`Delete post ${p.id}?`)) return;
    await api.deletePost(p.id);
    setNotice(`Deleted post ${p.id}.`);
    await loadAll();
  }

  async function handleGrokApprove(p: any) {
    try {
      const res = await api.grokApprovePost(p.id);
      setNotice(
        res.actionTaken === "published_immediately"
          ? `Grok approved ${p.id} & auto-published immediately!`
          : res.actionTaken === "scheduled_for_future"
          ? `Grok approved ${p.id} & scheduled for ${p.scheduledDate} ${p.scheduledTime}.`
          : `Grok review (${p.id}): ${res.reason}`
      );
      await loadAll();
    } catch (err: any) {
      setNotice(`Grok error: ${err.message}`);
    }
  }

  const PostCard = ({ p, type }: { p: any; type: "client" | "internal" }) => {
    const ov = scheduleOverrides[p.id] || { date: p.scheduledDate, time: p.scheduledTime };
    return (
      <Card className="overflow-hidden">
        <div className="p-5 flex gap-4">
          <div
            onClick={() =>
              p.mediaUrl &&
              openImageLightbox({
                url: withAuthToken(p.mediaUrl),
                title: p.topic,
                subtitle: `${p.clientName} • ${p.platform}`,
              })
            }
            className={`w-40 h-40 rounded-lg bg-gradient-to-br from-slate-100 via-slate-200 to-slate-300 shrink-0 flex items-center justify-center relative overflow-hidden group ${
              p.mediaUrl ? "cursor-pointer" : ""
            }`}
          >
            {p.mediaUrl ? (
              <>
                <img src={withAuthToken(p.mediaUrl)} alt={p.topic} className="w-full h-full object-cover" />
                <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/45 flex items-center justify-center text-white text-xs font-semibold gap-1">
                  <Maximize2 className="h-4 w-4" /> View Image
                </div>
              </>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <ImageIcon className="h-10 w-10 text-slate-400" />
              </div>
            )}
            <div className="absolute top-2 left-2">
              <PlatformIcon platform={p.platform} size={14} />
            </div>
            <div className="absolute bottom-2 right-2 text-[10px] font-mono bg-black/60 text-white px-1.5 py-0.5 rounded">
              v{p.version}
            </div>
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <PlatformIcon platform={p.platform} />
                  <span className="text-xs font-mono text-slate-500">{p.id}</span>
                  <Badge color="amber">Awaiting {type === "client" ? "client" : "internal"}</Badge>
                  {p.aiScore > 0 && (
                    <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded-full">
                      AI: {p.aiScore}/100
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-900">{p.topic}</h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  {p.clientName} • Assigned to {p.assignee}
                </div>
              </div>
              <div className="flex gap-1">
                <button
                  onClick={() => { setEditingPost(p); setModalOpen(true); }}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                  title="Edit post"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleDelete(p)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                  title="Delete post"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="bg-slate-50 rounded-lg p-3 text-sm text-slate-700 leading-relaxed border border-slate-100">
              {p.caption}
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-3">
              {type === "client" && (
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs">
                  <span className="text-slate-500 font-medium">Publish at:</span>
                  <input
                    type="date"
                    value={ov.date}
                    onChange={(e) => setScheduleOverrides({ ...scheduleOverrides, [p.id]: { ...ov, date: e.target.value } })}
                    className="bg-transparent text-slate-800 font-medium outline-none"
                  />
                  <input
                    type="time"
                    value={ov.time}
                    onChange={(e) => setScheduleOverrides({ ...scheduleOverrides, [p.id]: { ...ov, time: e.target.value } })}
                    className="bg-transparent text-slate-800 font-medium outline-none"
                  />
                </div>
              )}
              {type === "internal" && (
                <>
                  <Button size="sm" variant="success" icon={Check} className="ml-auto" onClick={() => handleApprove(p, "internal")}>
                    Approve (Send to Client)
                  </Button>
                  <Button size="sm" variant="primary" icon={Check} onClick={() => handleApprove(p, "client")}>
                    Approve & Schedule Now
                  </Button>
                  <Button size="sm" variant="secondary" icon={MessageSquare} onClick={() => handleRequestChanges(p, "internal")}>
                    Request changes
                  </Button>
                </>
              )}
              {type === "client" && (
                <>
                  <Button size="sm" variant="primary" icon={Bot} className="ml-auto" onClick={() => handleGrokApprove(p)}>
                    Grok Approve & Post/Schedule
                  </Button>
                  <Button size="sm" variant="secondary" icon={Sparkles} onClick={() => setImagePromptPost(p)}>
                    Image / Prompt
                  </Button>
                  <Button size="sm" variant="success" icon={Check} onClick={() => handleApprove(p, "client")}>
                    Manual Approve
                  </Button>
                  <Button size="sm" variant="secondary" icon={Clock} onClick={() => handleReminder(p)}>
                    Remind
                  </Button>
                  <Button size="sm" variant="danger" icon={X} onClick={() => handleRequestChanges(p, "client")}>
                    Revise
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
        {type === "client" && (
          <div className="px-5 py-2.5 bg-amber-50 border-t border-amber-100 flex items-center gap-2 text-xs text-amber-800">
            <AlertCircle className="h-3.5 w-3.5" />
            <span>Once approved, status moves to Scheduled and auto-publishes at the selected date & time</span>
          </div>
        )}
      </Card>
    );
  };

  return (
    <div className="p-8 space-y-6">
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-xs text-slate-500">Pending client approvals</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{clientApproval.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Pending internal reviews</div>
          <div className="text-2xl font-bold text-violet-600 mt-1">{internalApproval.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Approved & Scheduled/Live</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{approvedCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-slate-500">Revision requests</div>
          <div className="text-2xl font-bold text-red-600 mt-1">{revisionCount}</div>
        </Card>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 bg-white rounded-lg p-1 border border-slate-200 w-fit">
          {[
            { k: "client", label: `Client Approvals (${clientApproval.length})` },
            { k: "internal", label: `Internal Reviews (${internalApproval.length})` },
            { k: "rules", label: "Approval Rules" },
          ].map((t) => (
            <button
              key={t.k}
              onClick={() => setTab(t.k as any)}
              className={
                "px-4 py-1.5 text-sm font-medium rounded-md transition-colors " +
                (tab === t.k ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-100")
              }
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab !== "rules" && (tab === "client" ? clientApproval : internalApproval).length > 0 && (
            <Button
              variant="success"
              size="sm"
              icon={Check}
              onClick={async () => {
                const list = tab === "client" ? clientApproval : internalApproval;
                const res = await api.bulkApprovePosts(
                  list.map((p) => p.id),
                  tab === "internal" ? "internal" : "client"
                );
                setNotice(`Bulk approved ${res.count} ${tab} post(s).`);
                await loadAll();
              }}
            >
              Bulk Approve ({(tab === "client" ? clientApproval : internalApproval).length})
            </Button>
          )}
          <Button
            size="sm"
            icon={Plus}
            onClick={() => {
              setEditingPost({ status: tab === "internal" ? "internal-approval" : "client-approval" });
              setModalOpen(true);
            }}
          >
            Add For Approval
          </Button>
        </div>
      </div>

      {tab === "rules" && (
        <Card>
          <CardHeader title="Automated Approval Rules" subtitle="System response based on client action" />
          <div className="p-5">
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase tracking-wide">Client Action</th>
                    <th className="text-left p-3 text-xs font-semibold text-slate-600 uppercase tracking-wide">Automation Response</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {approvalRules.map((r, i) => (
                    <tr key={i} className="hover:bg-slate-50/50">
                      <td className="p-3 font-medium text-slate-800">{r.action}</td>
                      <td className="p-3 text-slate-600">{r.response}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 p-3 bg-red-50 border border-red-100 rounded-lg text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <strong>Important:</strong> Never automatically approve content because a client has not responded. All non-responses are escalated through the account manager.
              </div>
            </div>
          </div>
        </Card>
      )}

      {(tab === "client" || tab === "internal") && (
        <div className="space-y-4">
          {(tab === "client" ? clientApproval : internalApproval).map((p) => (
            <PostCard key={p.id} p={p} type={tab} />
          ))}
          {(tab === "client" ? clientApproval : internalApproval).length === 0 && (
            <Card className="p-10 text-center text-slate-500">
              No {tab} approvals pending.
            </Card>
          )}
        </div>
      )}

      <PostModal
        open={modalOpen}
        initialPost={editingPost}
        clients={clients}
        defaultStatus="client-approval"
        onClose={() => setModalOpen(false)}
        onSaved={async (msg) => {
          if (msg) setNotice(msg);
          await loadAll();
        }}
      />

      <ImagePromptModal
        open={Boolean(imagePromptPost)}
        post={imagePromptPost}
        client={clients.find((c) => c.id === imagePromptPost?.clientId)}
        onClose={() => setImagePromptPost(null)}
        onGenerated={async (msg) => {
          if (msg) setNotice(msg);
          await loadAll();
        }}
      />
    </div>
  );
}
