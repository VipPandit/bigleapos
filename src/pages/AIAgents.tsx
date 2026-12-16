import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, ProgressBar, Button } from "../components/ui";
import { aiAgents } from "../data/mockData";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { Bot, Zap, Brain, Sparkles, CheckCircle2, AlertTriangle, Search, FileEdit, Shield } from "lucide-react";

export function AIAgents() {
  const [runs, setRuns] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [outputBox, setOutputBox] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const agentIcons: Record<string, any> = {
    grok: Search,
    chatgpt: FileEdit,
    claude: Shield,
  };

  async function loadAll() {
    const [rRes, pRes] = await Promise.all([api.getAiRuns(), api.getPosts()]);
    setRuns(rRes.runs || []);
    setPosts(pRes.posts || []);
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, []);

  useWorkspaceSync(["ai", "posts", "clients"], () => {
    loadAll().catch(() => {});
  });

  async function handleRunAgent(agentId: string) {
    setBusy(agentId);
    try {
      if (agentId === "grok") {
        const pending = posts.find((p) => p.status === "client-approval" || p.status === "internal-approval");
        if (pending) {
          const res = await api.grokApprovePost(pending.id);
          setOutputBox(`[Grok Approval for ${pending.id}]\nApproved: ${res.approved}\nAction: ${res.actionTaken}\nReason: ${res.reason}`);
        } else {
          const res = await api.runGrokResearch({ clientId: "crm", topic: "Latest B2B automation trends" });
          setOutputBox(`[Grok Research Digest]\n${res.output}`);
        }
      } else if (agentId === "chatgpt") {
        const target = posts.find((p) => !p.mediaUrl) || posts[0];
        if (target) {
          const res = await api.generateChatGPTImage(target.id);
          setOutputBox(`[ChatGPT Visual Studio for ${target.id}]\nGenerated Image URL: ${res.mediaUrl}`);
        } else {
          const res = await api.runOpenAIGenerate({ clientId: "crm", platform: "LinkedIn", topic: "AI workflow automation ROI" });
          setOutputBox(`[ChatGPT Draft]\n${res.caption}`);
        }
      } else {
        const res = await api.generateClaudeCalendar({
          clientId: "crm",
          platforms: ["Facebook", "Instagram", "LinkedIn"],
          count: 2,
          startDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
          defaultTime: "10:00",
        });
        setOutputBox(`[Claude Content Calendar]\nCreated ${res.posts?.length || 0} posts & assigned tasks:\n` + (res.posts || []).map((p: any) => `• ${p.platform}: ${p.topic} (${p.scheduledDate})`).join("\n"));
      }
      await loadAll();
    } catch (err: any) {
      setOutputBox(`Error: ${err.message}`);
    } finally {
      setBusy(null);
    }
  }

  const reviewedPosts = posts.filter((p) => p.aiScore > 0).slice(0, 8);

  return (
    <div className="p-8 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {aiAgents.map((a) => {
          const Icon = agentIcons[a.id] || Bot;
          const desc =
            a.id === "grok"
              ? "Trend research & Final Grok Approval gate (auto-publishes due posts or schedules future posts)"
              : a.id === "chatgpt"
              ? "Generates branded post images (OpenAI Image API) and social captions"
              : "Generates full content calendars, assigns user tasks & performs quality scoring";
          return (
            <Card key={a.id} className="overflow-hidden">
              <div className="h-1.5" style={{ backgroundColor: a.color }} />
              <div className="p-5">
                <div className="flex items-start justify-between mb-3">
                  <div
                    className="h-14 w-14 rounded-2xl flex items-center justify-center text-white shadow-md"
                    style={{ backgroundColor: a.color }}
                  >
                    <Icon className="h-7 w-7" />
                  </div>
                  <Badge color="green">● Active</Badge>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{a.name}</h3>
                <p className="text-sm text-slate-500 mb-3">{a.role}</p>
                <p className="text-xs text-slate-600 mb-4 leading-relaxed">{desc}</p>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100">
                  <div>
                    <div className="text-[10px] uppercase text-slate-400 font-semibold tracking-wide">Jobs logged</div>
                    <div className="text-lg font-bold text-slate-900 tabular-nums">
                      {a.jobsThisMonth + runs.filter((r) => r.agent === a.id).length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-slate-400 font-semibold tracking-wide">Avg latency</div>
                    <div className="text-lg font-bold text-slate-900 tabular-nums">{a.avgLatency}</div>
                  </div>
                </div>
                <div className="flex gap-2 mt-4">
                  <Button size="sm" className="flex-1" icon={Zap} onClick={() => handleRunAgent(a.id)}>
                    {busy === a.id ? "Running..." : "Run Agent"}
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {outputBox && (
        <Card className="p-5 bg-slate-900 text-slate-100">
          <div className="text-xs font-bold uppercase tracking-wider text-violet-300 mb-2">Latest Agent Output</div>
          <pre className="text-xs whitespace-pre-wrap font-sans leading-relaxed">{outputBox}</pre>
        </Card>
      )}

      <Card>
        <CardHeader
          title="AI Quality Scoring System"
          subtitle="Every AI-generated post passes a structured Claude review"
          action={<Badge color="violet">Automated</Badge>}
        />
        <div className="p-5">
          <div className="grid grid-cols-3 gap-4 mb-6">
            <div className="rounded-lg border-2 border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                <span className="font-bold text-emerald-800">85–100</span>
              </div>
              <div className="text-sm font-semibold text-emerald-900">Proceed to production</div>
              <div className="text-xs text-emerald-700 mt-1">Content meets brand standards</div>
            </div>
            <div className="rounded-lg border-2 border-amber-200 bg-amber-50 p-4">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <span className="font-bold text-amber-800">70–84</span>
              </div>
              <div className="text-sm font-semibold text-amber-900">AI revises automatically</div>
              <div className="text-xs text-amber-700 mt-1">Up to 2 auto-revision attempts</div>
            </div>
            <div className="rounded-lg border-2 border-red-200 bg-red-50 p-4">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="h-5 w-5 text-red-600" />
                <span className="font-bold text-red-800">Below 70</span>
              </div>
              <div className="text-sm font-semibold text-red-900">Regenerate or escalate</div>
              <div className="text-xs text-red-700 mt-1">Human intervention required</div>
            </div>
          </div>

          <div className="text-sm font-semibold text-slate-900 mb-3">Recent Quality Reviews</div>
          <div className="space-y-2">
            {reviewedPosts.map((q) => {
              const status = q.aiScore >= 85 ? "pass" : q.aiScore >= 70 ? "revise" : "regenerate";
              return (
                <div key={q.id} className="flex items-center gap-4 p-3 rounded-lg border border-slate-200 hover:bg-slate-50">
                  <span className="font-mono text-xs text-slate-500 w-28 shrink-0">{q.id}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{q.topic}</div>
                  </div>
                  <div className="w-40 shrink-0">
                    <ProgressBar
                      value={q.aiScore}
                      color={q.aiScore >= 85 ? "#10b981" : q.aiScore >= 70 ? "#f59e0b" : "#ef4444"}
                      height={6}
                    />
                  </div>
                  <span
                    className={
                      "text-sm font-bold tabular-nums w-12 text-right " +
                      (q.aiScore >= 85 ? "text-emerald-600" : q.aiScore >= 70 ? "text-amber-600" : "text-red-600")
                    }
                  >
                    {q.aiScore}
                  </span>
                  <Badge color={status === "pass" ? "green" : status === "revise" ? "amber" : "red"}>
                    {status}
                  </Badge>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Seven Specialised AI Workflows" subtitle="Using ChatGPT, Grok and Claude as specialised agents" />
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            { agent: "Grok", title: "Daily trend monitoring", desc: "Industry news, viral topics, emerging conversations" },
            { agent: "Grok", title: "Weekly competitor intel", desc: "Competitor content, gaps, and campaign analysis" },
            { agent: "ChatGPT", title: "Monthly calendar generation", desc: "Full-month content plan per client based on strategy" },
            { agent: "ChatGPT", title: "Caption & brief generation", desc: "Platform-specific captions, hashtags, creative briefs" },
            { agent: "ChatGPT", title: "AI image generation", desc: "Branded creative concepts based on brief" },
            { agent: "Claude", title: "Quality & brand review", desc: "Fact-check, brand voice, consistency, plagiarism" },
            { agent: "Claude", title: "Performance insights", desc: "Weekly/monthly analysis and growth recommendations" },
          ].map((w, i) => (
            <div key={i} className="flex gap-3 p-3 rounded-lg border border-slate-200">
              <div
                className="shrink-0 h-9 w-9 rounded-lg flex items-center justify-center text-white"
                style={{ backgroundColor: w.agent === "Grok" ? "#0891b2" : w.agent === "ChatGPT" ? "#2563eb" : "#d97706" }}
              >
                <Brain className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{w.title}</span>
                  <Badge color={w.agent === "Grok" ? "teal" : w.agent === "ChatGPT" ? "blue" : "amber"}>{w.agent}</Badge>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">{w.desc}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader title="Quick AI Actions" />
        <div className="p-5 grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Research trends", icon: Search, color: "#0891b2", agent: "grok" },
            { label: "Write captions", icon: FileEdit, color: "#7c3aed", agent: "chatgpt" },
            { label: "Run quality review", icon: Shield, color: "#d97706", agent: "claude" },
            { label: "Generate calendar", icon: Sparkles, color: "#2563eb", agent: "chatgpt" },
          ].map((a) => {
            const Icon = a.icon;
            return (
              <button
                key={a.label}
                onClick={() => handleRunAgent(a.agent)}
                className="p-4 rounded-xl border border-slate-200 hover:border-violet-300 hover:bg-violet-50/30 transition-all text-left group"
              >
                <div
                  className="h-10 w-10 rounded-lg flex items-center justify-center mb-3 group-hover:scale-110 transition-transform"
                  style={{ backgroundColor: `${a.color}15`, color: a.color }}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="text-sm font-semibold text-slate-900">{a.label}</div>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
