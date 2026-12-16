import { useEffect, useState } from "react";
import { Card, PlatformIcon, Button } from "../components/ui";
import { PostModal } from "../components/PostModal";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { MessageSquare, Calendar, User, Plus, Pencil, Trash2 } from "lucide-react";

const columns = [
  { id: "draft", title: "Draft", color: "#94a3b8" },
  { id: "ai-review", title: "AI Review", color: "#0891b2" },
  { id: "in-production", title: "In Production", color: "#6366f1" },
  { id: "internal-approval", title: "Internal Approval", color: "#8b5cf6" },
  { id: "revision", title: "Revision Needed", color: "#ef4444" },
  { id: "client-approval", title: "Client Approval", color: "#f59e0b" },
  { id: "scheduled", title: "Scheduled", color: "#3b82f6" },
  { id: "published", title: "Published", color: "#10b981" },
  { id: "failed", title: "Failed", color: "#dc2626" },
];

export function Pipeline() {
  const [posts, setPosts] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<any | null>(null);

  async function loadAll() {
    const [pRes, cRes] = await Promise.all([api.getPosts(), api.getClients()]);
    setPosts(pRes.posts || []);
    setClients(cRes.clients || []);
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  useWorkspaceSync(["posts", "clients", "publishing", "ai"], () => {
    loadAll().catch(() => {});
  });

  async function handleGenerateDraft() {
    setBusy("draft");
    try {
      const c = clients[0] || { id: "crm", platforms: ["LinkedIn"] };
      const topic = "Automated social media growth playbook";
      const gen = await api.runOpenAIGenerate({
        clientId: c.id,
        platform: c.platforms?.[0] || "LinkedIn",
        topic,
      });
      await api.createPost({
        clientId: c.id,
        platform: c.platforms?.[0] || "LinkedIn",
        topic,
        caption: gen.caption,
        scheduledDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        scheduledTime: "10:00",
        status: "draft",
      });
      setStatusNote("Generated new AI draft in pipeline.");
      await loadAll();
    } finally {
      setBusy(null);
    }
  }

  async function handleRunAiReview() {
    setBusy("review");
    try {
      const target = posts.find((p) => p.status === "draft" || p.status === "ai-review");
      if (!target) {
        setStatusNote("No draft/ai-review posts found.");
        return;
      }
      const res = await api.runClaudeReview(target.id);
      setStatusNote(`Claude scored ${target.id}: ${res.score}/100 -> moved to ${res.nextStatus}`);
      await loadAll();
    } finally {
      setBusy(null);
    }
  }

  async function handleSendApprovals() {
    setBusy("approve");
    try {
      const target = posts.find((p) => p.status === "internal-approval");
      if (!target) {
        setStatusNote("No posts awaiting internal approval.");
        return;
      }
      await api.approvePost(target.id, { stage: "internal", approver: "Rahul Verma" });
      setStatusNote(`Moved ${target.id} to Client Approval.`);
      await loadAll();
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete(postId: string) {
    if (!window.confirm(`Delete post ${postId}?`)) return;
    await api.deletePost(postId);
    setStatusNote(`Deleted post ${postId}`);
    await loadAll();
  }

  return (
    <div className="p-8 overflow-x-auto">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Button size="sm" icon={Plus} onClick={() => { setEditingPost(null); setModalOpen(true); }}>
          New Post
        </Button>
        <Button size="sm" variant="secondary" onClick={handleGenerateDraft}>
          {busy === "draft" ? "Generating..." : "AI Draft"}
        </Button>
        <Button size="sm" variant="secondary" onClick={handleRunAiReview}>
          {busy === "review" ? "Reviewing..." : "Run AI Review"}
        </Button>
        <Button size="sm" variant="secondary" onClick={handleSendApprovals}>
          {busy === "approve" ? "Sending..." : "Send Approvals"}
        </Button>
        {statusNote && <span className="text-xs font-medium text-violet-700 bg-violet-50 px-2.5 py-1 rounded-full">{statusNote}</span>}
        <div className="ml-auto flex items-center gap-2 text-xs text-slate-500">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          Backend SQLite synced
        </div>
      </div>

      <div className="flex gap-4 min-w-max pb-4">
        {columns.map((col) => {
          const colPosts = posts.filter((p) => p.status === col.id);
          return (
            <div key={col.id} className="w-72 shrink-0">
              <div className="flex items-center gap-2 mb-3 px-1">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: col.color }} />
                <h3 className="text-sm font-semibold text-slate-800">{col.title}</h3>
                <span className="text-xs text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-full">
                  {colPosts.length}
                </span>
              </div>
              <div className="space-y-2 bg-slate-50 rounded-xl p-2 min-h-[200px]">
                {colPosts.length === 0 && (
                  <div className="text-center py-6 text-xs text-slate-400">No items</div>
                )}
                {colPosts.map((p) => {
                  const client = clients.find((c) => c.id === p.clientId);
                  return (
                    <Card key={p.id} className="p-3 hover:shadow-md transition-shadow border-l-4 group">
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-1.5">
                          <PlatformIcon platform={p.platform} size={12} />
                          <span className="text-[10px] font-mono text-slate-500">{p.id}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {p.aiScore > 0 && (
                            <span
                              className={
                                "text-[10px] font-bold px-1.5 py-0.5 rounded-full " +
                                (p.aiScore >= 85
                                  ? "bg-emerald-100 text-emerald-700"
                                  : p.aiScore >= 70
                                  ? "bg-amber-100 text-amber-700"
                                  : "bg-red-100 text-red-700")
                              }
                            >
                              {p.aiScore}
                            </span>
                          )}
                          <button
                            onClick={() => { setEditingPost(p); setModalOpen(true); }}
                            className="p-1 rounded text-slate-400 hover:text-violet-600 hover:bg-slate-100"
                            title="Edit post"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => handleDelete(p.id)}
                            className="p-1 rounded text-slate-400 hover:text-red-500 hover:bg-red-50"
                            title="Delete post"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 leading-snug mb-2 line-clamp-2">
                        {p.topic}
                      </div>
                      <div className="text-[10px] text-slate-500 leading-snug mb-2 line-clamp-2 italic">
                        "{(p.caption || "").slice(0, 70)}..."
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                        <div className="flex items-center gap-1 text-[10px] text-slate-600">
                          <div
                            className="h-5 w-5 rounded-full flex items-center justify-center text-white text-[8px] font-bold"
                            style={{ backgroundColor: client?.color || "#6366f1" }}
                          >
                            {client?.logo || p.clientName?.slice(0, 2)}
                          </div>
                          <span className="truncate max-w-[80px]">{p.clientName}</span>
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-slate-500">
                          <Calendar className="h-3 w-3" />
                          {p.scheduledDate}
                        </div>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-center gap-1 text-[10px] text-slate-500">
                          <User className="h-3 w-3" />
                          {p.assignee}
                        </div>
                        <div className="flex items-center gap-0.5">
                          <MessageSquare className="h-3 w-3 text-slate-400" />
                          <span className="text-[10px] text-slate-400">v{p.version}</span>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <PostModal
        open={modalOpen}
        initialPost={editingPost}
        clients={clients}
        defaultStatus="draft"
        onClose={() => setModalOpen(false)}
        onSaved={async (msg) => {
          if (msg) setStatusNote(msg);
          await loadAll();
        }}
      />
    </div>
  );
}
