import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, Button, PlatformIcon } from "../components/ui";
import { PostModal } from "../components/PostModal";
import { platforms } from "../data/mockData";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import {
  Send, AlertTriangle, CheckCircle2, Clock, ExternalLink, RefreshCw,
  Plus, Key, Play, X, Radio, Pencil, Trash2, Check
} from "lucide-react";

const CREDENTIAL_FIELDS: Record<string, { key: string; label: string; placeholder: string; secret?: boolean }[]> = {
  LinkedIn: [
    { key: "authorUrn", label: "Author URN", placeholder: "urn:li:organization:12345678" },
    { key: "accessToken", label: "OAuth2 Access Token", placeholder: "AQV...", secret: true },
  ],
  Facebook: [
    { key: "pageId", label: "Facebook Page ID", placeholder: "102938475610" },
    { key: "pageAccessToken", label: "Page Access Token", placeholder: "EAAG...", secret: true },
  ],
  Instagram: [
    { key: "igUserId", label: "Instagram Business User ID", placeholder: "178414..." },
    { key: "accessToken", label: "Meta Graph Access Token", placeholder: "EAAG...", secret: true },
  ],
  X: [
    { key: "bearerToken", label: "OAuth 2.0 User Access Token (or use OAuth 1.0a below)", placeholder: "Bearer token...", secret: true },
    { key: "apiKey", label: "API Key (OAuth 1.0a)", placeholder: "Consumer key" },
    { key: "apiSecret", label: "API Secret", placeholder: "Consumer secret", secret: true },
    { key: "accessToken", label: "Access Token", placeholder: "OAuth token" },
    { key: "accessSecret", label: "Access Token Secret", placeholder: "OAuth token secret", secret: true },
  ],
  YouTube: [
    { key: "accessToken", label: "Google OAuth2 Access Token", placeholder: "ya29...", secret: true },
    { key: "refreshToken", label: "Refresh Token (recommended)", placeholder: "1//0g...", secret: true },
    { key: "clientId", label: "Google Client ID", placeholder: "...apps.googleusercontent.com" },
    { key: "clientSecret", label: "Google Client Secret", placeholder: "GOCSPX-...", secret: true },
  ],
  "Google Business": [
    { key: "locationName", label: "Location Resource Name", placeholder: "accounts/123/locations/456" },
    { key: "accessToken", label: "Google OAuth2 Access Token", placeholder: "ya29...", secret: true },
  ],
};

const CORE_CHANNELS = ["Facebook", "Instagram", "LinkedIn"];

export function Publishing({ user }: { user?: any }) {
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";
  const [overview, setOverview] = useState<any>(null);
  const [clients, setClients] = useState<any[]>([]);
  const [allPosts, setAllPosts] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [postModalOpen, setPostModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<any | null>(null);

  const [connectPlatform, setConnectPlatform] = useState<string | null>(null);
  const [connectClientId, setConnectClientId] = useState("crm");
  const [connectAccountRecordId, setConnectAccountRecordId] = useState<number | null>(null);
  const [connectMode, setConnectMode] = useState<"sandbox" | "live">("live");
  const [connectAccountName, setConnectAccountName] = useState("");
  const [connectAccountId, setConnectAccountId] = useState("");
  const [connectCreds, setConnectCreds] = useState<Record<string, string>>({});

  async function loadAll() {
    try {
      const [ov, cl, po] = await Promise.all([
        api.getPublishingOverview(),
        api.getClients(),
        api.getPosts(),
      ]);
      setOverview(ov);
      setClients(cl.clients || []);
      setAllPosts(po.posts || []);
    } catch (e: any) {
      setBannerMsg({ type: "err", text: e.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 10000);
    return () => clearInterval(timer);
  }, []);

  useWorkspaceSync(["posts", "publishing", "clients"], () => {
    void loadAll();
  });

  function openConnectModal(platformName: string) {
    setConnectPlatform(platformName);
    const existing = overview?.accounts?.find(
      (a: any) => a.clientId === connectClientId && a.platform === platformName
    );
    setConnectAccountRecordId(existing?.id || null);
    setConnectMode(existing?.mode || "live");
    setConnectAccountName(existing?.accountName || "");
    setConnectAccountId(existing?.accountId || "");
    setConnectCreds(existing?.credentialsMasked || {});
  }

  useEffect(() => {
    if (!connectPlatform || !overview?.accounts) return;
    const existing = overview.accounts.find(
      (a: any) => a.clientId === connectClientId && a.platform === connectPlatform
    );
    setConnectAccountRecordId(existing?.id || null);
    setConnectMode(existing?.mode || "sandbox");
    setConnectAccountName(existing?.accountName || "");
    setConnectAccountId(existing?.accountId || "");
    setConnectCreds(existing?.credentialsMasked || {});
  }, [connectClientId, connectPlatform]);

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!connectPlatform) return;
    try {
      await api.saveSocialAccount({
        clientId: connectClientId,
        platform: connectPlatform,
        accountName: connectAccountName,
        accountId: connectAccountId,
        mode: connectMode,
        credentials: connectCreds,
      });
      setBannerMsg({ type: "ok", text: `Saved ${connectPlatform} API settings (${connectMode.toUpperCase()})` });
      setConnectPlatform(null);
      await loadAll();
    } catch (err: any) {
      setBannerMsg({ type: "err", text: err.message });
    }
  }

  async function handleDeleteAccount() {
    if (!connectAccountRecordId || !window.confirm("Remove these saved social account credentials?")) return;
    await api.deleteSocialAccount(connectAccountRecordId);
    setConnectPlatform(null);
    setBannerMsg({ type: "ok", text: "Social account configuration removed." });
    await loadAll();
  }

  async function handleApproveAndSchedule(p: any) {
    setBusyId(p.id);
    try {
      const res = await api.approvePost(p.id, {
        stage: "client",
        approver: "Project Lead",
        scheduledDate: p.scheduledDate,
        scheduledTime: p.scheduledTime,
      });
      setBannerMsg({
        type: "ok",
        text:
          res.post?.status === "published"
            ? `${p.id} approved & auto-published immediately!`
            : `${p.id} approved & scheduled for ${p.scheduledDate} ${p.scheduledTime} — will auto-publish on time.`,
      });
      await loadAll();
    } catch (err: any) {
      setBannerMsg({ type: "err", text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeletePost(postId: string) {
    if (!window.confirm(`Delete post ${postId}?`)) return;
    await api.deletePost(postId);
    setBannerMsg({ type: "ok", text: `Deleted post ${postId}` });
    await loadAll();
  }

  async function handlePublishNow(postId: string) {
    setBusyId(postId);
    try {
      const res = await api.publishNow(postId);
      setBannerMsg({
        type: "ok",
        text: `Published ${postId} via ${res.mode} API! ${res.post?.postUrl || ""}`,
      });
      await loadAll();
    } catch (err: any) {
      setBannerMsg({ type: "err", text: err.message });
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRetry(postId: string) {
    setBusyId(postId);
    try {
      const res = await api.retryPost(postId);
      setBannerMsg({ type: "ok", text: `Retry succeeded for ${postId} (${res.mode})` });
      await loadAll();
    } catch (err: any) {
      setBannerMsg({ type: "err", text: err.message });
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleTickNow() {
    setBusyId("tick");
    try {
      const res = await api.runSchedulerTick();
      setBannerMsg({
        type: "ok",
        text: `Scheduler tick complete: checked ${res.checkedDue} due post(s).`,
      });
      await loadAll();
    } catch (err: any) {
      setBannerMsg({ type: "err", text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function handlePublishAll() {
    setBusyId("all");
    try {
      const res = await api.publishAllScheduled();
      const okCount = (res.outcomes || []).filter((o: any) => o.ok).length;
      setBannerMsg({ type: "ok", text: `Dispatched ${okCount}/${res.count} scheduled posts via Direct API.` });
      await loadAll();
    } catch (err: any) {
      setBannerMsg({ type: "err", text: err.message });
    } finally {
      setBusyId(null);
    }
  }

  const scheduled = overview?.scheduled || [];
  const published = overview?.published || [];
  const failed = overview?.failed || [];
  const logs = overview?.logs || [];
  const accounts = overview?.accounts || [];
  const scheduler = overview?.scheduler;

  const projectFilteredPosts =
    selectedProject === "all" ? allPosts : allPosts.filter((p) => p.clientId === selectedProject);

  return (
    <div className="p-8 space-y-6">
      <Card className="p-4 bg-gradient-to-r from-slate-900 to-indigo-950 text-white border-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
              <Radio className="h-5 w-5 text-emerald-400 animate-pulse" />
            </div>
            <div>
              <div className="text-sm font-bold flex items-center gap-2">
                Direct Social API Auto-Scheduler
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {scheduler?.running ? "Running (15s poll)" : "Starting..."}
                </span>
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                Review → Approve → Auto-Schedule → Auto-Publish via official APIs • Last tick:{" "}
                {scheduler?.lastTickAt ? new Date(scheduler.lastTickAt).toLocaleTimeString() : "—"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" icon={Play} onClick={handleTickNow}>
              {busyId === "tick" ? "Checking..." : "Check Due Now"}
            </Button>
            <Button size="sm" icon={Plus} onClick={() => { setEditingPost(null); setPostModalOpen(true); }}>
              Schedule Post
            </Button>
          </div>
        </div>
      </Card>

      {bannerMsg && (
        <div
          className={
            "p-3 rounded-lg border text-sm flex items-center justify-between " +
            (bannerMsg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800")
          }
        >
          <span>{bannerMsg.text}</span>
          <button onClick={() => setBannerMsg(null)} className="p-1 hover:opacity-70">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Platform cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {platforms.map((p) => {
          const platAccounts = accounts.filter((a: any) => a.platform === p.name);
          const liveCount = platAccounts.filter((a: any) => a.mode === "live").length;
          return (
            <Card
              key={p.name}
              className="p-4 text-center hover:shadow-md hover:border-violet-300 transition-all cursor-pointer"
            >
              <div onClick={() => isAdmin && openConnectModal(p.name)}>
                <div
                  className="h-12 w-12 mx-auto rounded-xl flex items-center justify-center mb-2"
                  style={{ backgroundColor: `${p.color}15`, color: p.color }}
                >
                  <PlatformIcon platform={p.name} size={24} />
                </div>
                <div className="text-sm font-bold text-slate-900">{p.name}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">{p.description}</div>
                <div className="mt-2 flex items-center justify-center gap-1">
                  <span className={"h-1.5 w-1.5 rounded-full " + (liveCount > 0 ? "bg-emerald-500" : "bg-amber-400")} />
                  <span className={"text-[10px] font-medium " + (liveCount > 0 ? "text-emerald-600" : "text-amber-600")}>
                    {liveCount > 0 ? `${liveCount} Live API` : isAdmin ? "Sandbox • Configure" : "Sandbox"}
                  </span>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Project-Wise Separate Facebook, Instagram & LinkedIn Posts */}
      <Card>
        <CardHeader
          title="Project-Wise Channel Posts (Facebook • Instagram • LinkedIn)"
          subtitle="Platform posts organized by project — once approved in Review, they schedule & auto-publish automatically"
          action={
            <select
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white font-medium"
            >
              <option value="all">All Projects ({clients.length})</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          }
        />
        <div className="p-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
          {CORE_CHANNELS.map((channel) => {
            const channelPosts = projectFilteredPosts.filter((p) => p.platform === channel);
            const platMeta = platforms.find((pl) => pl.name === channel);
            return (
              <div key={channel} className="rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col overflow-hidden">
                <div className="p-3.5 bg-white border-b border-slate-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PlatformIcon platform={channel} size={18} />
                    <div>
                      <div className="text-sm font-bold text-slate-900">{channel}</div>
                      <div className="text-[10px] text-slate-500">{channelPosts.length} posts</div>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={Plus}
                    onClick={() => {
                      setEditingPost({
                        clientId: selectedProject === "all" ? clients[0]?.id || "crm" : selectedProject,
                        platform: channel,
                        status: "client-approval",
                      });
                      setPostModalOpen(true);
                    }}
                  >
                    Add
                  </Button>
                </div>

                <div className="p-3 space-y-2.5 max-h-[460px] overflow-y-auto">
                  {channelPosts.length === 0 && (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No {channel} posts for this project yet.
                    </div>
                  )}
                  {channelPosts.map((p) => {
                    const isReviewStage = ["draft", "ai-review", "in-production", "internal-approval", "client-approval", "revision"].includes(p.status);
                    return (
                      <div key={p.id} className="bg-white rounded-lg border border-slate-200 p-3 space-y-2 shadow-2xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 truncate">
                            {p.clientName}
                          </span>
                          <Badge
                            color={
                              p.status === "published"
                                ? "green"
                                : p.status === "scheduled"
                                ? "blue"
                                : p.status === "failed"
                                ? "red"
                                : p.status.includes("approval")
                                ? "amber"
                                : "slate"
                            }
                          >
                            {p.status.replace("-", " ")}
                          </Badge>
                        </div>

                        <div className="text-xs font-bold text-slate-900 line-clamp-2">{p.topic}</div>
                        <div className="text-[11px] text-slate-500 line-clamp-2">{p.caption}</div>

                        <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                          <span className="font-mono">{p.id}</span>
                          <span>{p.scheduledDate} {p.scheduledTime}</span>
                        </div>

                        <div className="flex items-center gap-1.5 pt-1">
                          {isReviewStage && (
                            <Button
                              size="sm"
                              variant="success"
                              icon={Check}
                              onClick={() => handleApproveAndSchedule(p)}
                              className="flex-1 justify-center"
                            >
                              {busyId === p.id ? "..." : "Approve & Schedule"}
                            </Button>
                          )}
                          {p.status === "scheduled" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={Send}
                              onClick={() => handlePublishNow(p.id)}
                              className="flex-1 justify-center"
                            >
                              {busyId === p.id ? "..." : "Publish Now"}
                            </Button>
                          )}
                          {p.status === "failed" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={RefreshCw}
                              onClick={() => handleRetry(p.id)}
                              className="flex-1 justify-center"
                            >
                              Retry
                            </Button>
                          )}
                          {p.status === "published" && p.postUrl && (
                            <a
                              href={p.postUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="flex-1 text-center text-[11px] font-semibold text-emerald-700 bg-emerald-50 py-1 rounded-md hover:bg-emerald-100"
                            >
                              View Live ↗
                            </a>
                          )}
                          <button
                            onClick={() => { setEditingPost(p); setPostModalOpen(true); }}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
                            title="Edit"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeletePost(p.id)}
                            className="p-1.5 rounded text-red-500 hover:bg-red-50"
                            title="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="h-1" style={{ backgroundColor: platMeta?.color || "#6366f1" }} />
              </div>
            );
          })}
        </div>
      </Card>

      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-emerald-600 mb-1">
            <CheckCircle2 className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Published</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{loading ? "—" : published.length}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-blue-600 mb-1">
            <Clock className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Scheduled</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{loading ? "—" : scheduled.length}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-red-600 mb-1">
            <AlertTriangle className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Failed</span>
          </div>
          <div className="text-2xl font-bold text-slate-900">{loading ? "—" : failed.length}</div>
        </Card>
      </div>

      {failed.length > 0 && (
        <Card className="border-red-200 bg-red-50/40">
          <CardHeader title="Failed Publishing Events" subtitle="Fix credentials, edit or retry via API" />
          <div className="divide-y divide-red-100">
            {failed.map((f: any) => (
              <div key={f.id} className="p-4 flex items-center gap-3">
                <AlertTriangle className="h-5 w-5 text-red-500 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{f.id}</span>
                    <PlatformIcon platform={f.platform} />
                    <Badge color="red">{f.platform}</Badge>
                  </div>
                  <div className="text-xs text-red-700 mt-0.5">{f.errorMessage || "Publishing failed"}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {f.clientName} • Scheduled {f.scheduledDate} {f.scheduledTime}
                  </div>
                </div>
                <button
                  onClick={() => { setEditingPost(f); setPostModalOpen(true); }}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-white"
                  title="Edit"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleDeletePost(f.id)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-white"
                  title="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => handleRetry(f.id)}>
                  {busyId === f.id ? "Retrying..." : "Retry"}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader
            title="Upcoming Scheduled Posts"
            subtitle="Auto-publishes at scheduled time"
            action={
              <Button size="sm" icon={Send} onClick={handlePublishAll}>
                {busyId === "all" ? "Publishing..." : "Publish All Now"}
              </Button>
            }
          />
          <div className="divide-y divide-slate-100">
            {scheduled.length === 0 && (
              <div className="p-8 text-center text-sm text-slate-400">
                No scheduled posts queued. Approve a review post or click "Schedule Post" above.
              </div>
            )}
            {scheduled.map((p: any) => (
              <div key={p.id} className="p-4 flex items-center gap-2.5 hover:bg-slate-50/50">
                <PlatformIcon platform={p.platform} size={18} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{p.topic}</div>
                  <div className="text-[11px] text-slate-500">
                    {p.clientName} • {p.id}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-blue-600">
                    {p.scheduledDate} {p.scheduledTime}
                  </div>
                  <div className="text-[10px] text-slate-500">{p.timezone}</div>
                </div>
                <button
                  onClick={() => { setEditingPost(p); setPostModalOpen(true); }}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                  title="Edit / Reschedule"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => handleDeletePost(p.id)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <Button size="sm" variant="secondary" icon={Send} onClick={() => handlePublishNow(p.id)}>
                  {busyId === p.id ? "..." : "Post Now"}
                </Button>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Recently Published" subtitle="Direct API dispatches" />
          <div className="divide-y divide-slate-100">
            {published.map((p: any) => (
              <div key={p.id} className="p-4 flex items-center gap-3 hover:bg-slate-50/50">
                <PlatformIcon platform={p.platform} size={18} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">{p.topic}</div>
                  <div className="text-[11px] text-slate-500">
                    {p.clientName} • {p.id} • {p.platformPostId || "Published"}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1 text-emerald-600">
                    <CheckCircle2 className="h-4 w-4" />
                    <span className="text-xs font-medium">Live</span>
                  </div>
                  {p.postUrl && (
                    <a
                      href={p.postUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 hover:bg-slate-100 rounded-md"
                      title={p.postUrl}
                    >
                      <ExternalLink className="h-4 w-4 text-slate-400" />
                    </a>
                  )}
                  <button
                    onClick={() => handleDeletePost(p.id)}
                    className="p-1.5 rounded-lg text-red-400 hover:text-red-600 hover:bg-red-50"
                    title="Delete record"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Publishing Execution Logs" subtitle="Every API dispatch & scheduler run" />
        <div className="p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="text-left p-2.5">Post ID</th>
                <th className="text-left p-2.5">Platform</th>
                <th className="text-left p-2.5">Mode</th>
                <th className="text-left p-2.5">Status</th>
                <th className="text-left p-2.5">Platform Post ID / Error</th>
                <th className="text-left p-2.5">Executed At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.slice(0, 15).map((l: any) => (
                <tr key={l.id}>
                  <td className="p-2.5 font-mono text-slate-700">{l.post_id}</td>
                  <td className="p-2.5">{l.platform}</td>
                  <td className="p-2.5">
                    <Badge color={l.mode === "live" ? "violet" : "slate"}>{l.mode}</Badge>
                  </td>
                  <td className="p-2.5">
                    <Badge color={l.status === "success" ? "green" : "red"}>{l.status}</Badge>
                  </td>
                  <td className="p-2.5 max-w-md truncate text-slate-600">
                    {l.status === "success" ? l.post_url || l.platform_post_id : l.error_message}
                  </td>
                  <td className="p-2.5 text-slate-500">{l.executed_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <PostModal
        open={postModalOpen}
        initialPost={editingPost}
        clients={clients}
        onClose={() => setPostModalOpen(false)}
        onSaved={async (msg) => {
          if (msg) setBannerMsg({ type: "ok", text: msg });
          await loadAll();
        }}
      />

      {connectPlatform && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="h-4 w-4 text-violet-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Configure {connectPlatform} Direct API
                </h3>
              </div>
              <button onClick={() => setConnectPlatform(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAccount} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Client Workspace</label>
                  <select
                    value={connectClientId}
                    onChange={(e) => setConnectClientId(e.target.value)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Dispatch Mode</label>
                  <select
                    value={connectMode}
                    onChange={(e) => setConnectMode(e.target.value as any)}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="live">Live (Real Social API)</option>
                    <option value="sandbox">Sandbox (Local Test)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Account Display Name</label>
                  <input
                    value={connectAccountName}
                    onChange={(e) => setConnectAccountName(e.target.value)}
                    placeholder={`e.g. Big Leap ${connectPlatform}`}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Account / Handle ID</label>
                  <input
                    value={connectAccountId}
                    onChange={(e) => setConnectAccountId(e.target.value)}
                    placeholder="Optional reference ID"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  Encrypted API Credentials (AES-256-GCM)
                </div>
                {(CREDENTIAL_FIELDS[connectPlatform] || []).map((field) => (
                  <div key={field.key}>
                    <label className="text-xs font-medium text-slate-700">{field.label}</label>
                    <input
                      type={field.secret ? "password" : "text"}
                      value={connectCreds[field.key] || ""}
                      onChange={(e) => setConnectCreds({ ...connectCreds, [field.key]: e.target.value })}
                      placeholder={field.placeholder}
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg font-mono text-xs"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                {connectAccountRecordId ? (
                  <Button variant="danger" size="sm" icon={Trash2} onClick={handleDeleteAccount}>
                    Remove Account
                  </Button>
                ) : <span />}
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setConnectPlatform(null)}>Cancel</Button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-sm font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 text-white"
                  >
                    Save Encrypted Credentials
                  </button>
                </div>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
