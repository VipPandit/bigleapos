import { useEffect, useState } from "react";
import { Card, CardHeader, Badge, ProgressBar, PlatformIcon, Button } from "../components/ui";
import { api } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { TrendingUp, Users, Eye, Heart, Sparkles, FileDown, FileText, CheckCircle2 } from "lucide-react";

export function Analytics() {
  const [clients, setClients] = useState<any[]>([]);
  const [selectedClient, setSelectedClient] = useState<string>("");
  const [reportMonth, setReportMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [analytics, setAnalytics] = useState<any>(null);
  const [report, setReport] = useState<any>(null);

  async function loadAll(cId = selectedClient, month = reportMonth) {
    const [aRes, cRes, rRes] = await Promise.all([
      api.getAnalytics(cId || undefined),
      api.getClients(),
      api.getMonthlyReport({ clientId: cId || undefined, month }),
    ]);
    setAnalytics(aRes);
    setClients(cRes.clients || []);
    setReport(rRes);
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, [selectedClient, reportMonth]);

  useWorkspaceSync(["posts", "clients", "publishing"], () => {
    loadAll(selectedClient, reportMonth).catch(() => {});
  });

  function downloadFile(filename: string, content: string, type = "text/plain;charset=utf-8;") {
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function exportCsvReport() {
    if (!report?.posts) return;
    const rows = [
      ["ID", "Client", "Platform", "Topic", "Date", "Status", "AI Score"].join(","),
      ...report.posts.map((p: any) =>
        [p.id, `"${p.clientName}"`, p.platform, `"${(p.topic || "").replace(/"/g, '""')}"`, p.scheduledDate, p.status, p.aiScore].join(",")
      ),
    ];
    downloadFile(`social-report-${report.month}.csv`, rows.join("\n"), "text/csv;charset=utf-8;");
  }

  const s = analytics?.summary || {
    totalPosts: 0,
    published: 0,
    scheduled: 0,
    pending: 0,
    totalReach: 0,
    totalEngagements: 0,
    newFollowers: 0,
    avgAiScore: 0,
    publishSuccessRate: 100,
    reelsPlanned: 0,
  };
  const platformBreakdown: any[] = analytics?.platformBreakdown || [];
  const brandBreakdown: any[] = analytics?.brandBreakdown || [];
  const topPosts: any[] = analytics?.topPosts || [];

  return (
    <div className="p-4 md:p-8 space-y-6">
      {/* Top Filters & Report Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Analytics & Monthly Performance Reports</h2>
          <p className="text-xs text-slate-500">Real-time reach, engagement, publishing success & exportable client reports</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedClient}
            onChange={(e) => setSelectedClient(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white"
          >
            <option value="">All Brands</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input
            type="month"
            value={reportMonth}
            onChange={(e) => setReportMonth(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white"
          />
          <Button variant="secondary" size="sm" icon={FileDown} onClick={exportCsvReport}>
            Export CSV Report
          </Button>
          <Button
            size="sm"
            icon={FileText}
            onClick={() => report?.markdown && downloadFile(`monthly-report-${report.month}.md`, report.markdown, "text/markdown;charset=utf-8;")}
          >
            Download Monthly Report (.md)
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Estimated Reach", value: s.totalReach.toLocaleString(), sub: `${s.published} live / ${s.scheduled} scheduled`, icon: Eye, color: "#2563eb" },
          { label: "Engagements", value: s.totalEngagements.toLocaleString(), sub: `Avg AI QC ${s.avgAiScore}/100`, icon: Heart, color: "#ec4899" },
          { label: "Follower Growth", value: `+${s.newFollowers.toLocaleString()}`, sub: `${s.reelsPlanned} reels planned`, icon: Users, color: "#10b981" },
          { label: "Publish Reliability", value: `${s.publishSuccessRate}%`, sub: `${s.totalPosts} total posts tracked`, icon: CheckCircle2, color: "#7c3aed" },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs text-slate-500 font-medium uppercase tracking-wide">{k.label}</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{k.value}</div>
                  <div className="flex items-center gap-1 mt-1 text-xs font-medium text-emerald-600">
                    <TrendingUp className="h-3 w-3" /> {k.sub}
                  </div>
                </div>
                <div className="h-10 w-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${k.color}15`, color: k.color }}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Platform Breakdown & Brand Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Channel Performance Breakdown" subtitle="Posts, reach & status per social network" />
          <div className="p-5 space-y-4">
            {platformBreakdown.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-6">No posts recorded for this filter.</div>
            ) : (
              platformBreakdown.map((pl) => {
                const maxReach = Math.max(...platformBreakdown.map((x) => x.estReach), 1);
                const pct = Math.round((pl.estReach / maxReach) * 100);
                return (
                  <div key={pl.platform} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <PlatformIcon platform={pl.platform} size={13} />
                        <span className="font-semibold text-slate-800">{pl.platform}</span>
                        <span className="text-slate-400">({pl.published} published • {pl.scheduled} scheduled)</span>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">{pl.estReach.toLocaleString()} reach</span>
                    </div>
                    <ProgressBar value={pct} color="#7c3aed" height={7} />
                  </div>
                );
              })
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Monthly Brand Completion & AI Quality" subtitle={`Report window: ${reportMonth}`} action={<Sparkles className="h-4 w-4 text-violet-500" />} />
          <div className="p-5 space-y-4">
            {brandBreakdown.map((b) => (
              <div key={b.clientId} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{b.name}</span>
                  <span className="text-slate-600 tabular-nums">
                    {b.published + b.scheduled}/{b.target} target • QC {b.avgAiScore || "—"}/100
                  </span>
                </div>
                <ProgressBar value={b.completionPct} color={b.color || "#2563eb"} height={7} />
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Top Performing Posts Table */}
      <Card>
        <CardHeader title="Top Content Performance" subtitle="Live posts ranked by publication status & AI quality score" />
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-100 text-left">
                <th className="py-3 px-5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Brand</th>
                <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Topic</th>
                <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Platform</th>
                <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Est. Reach</th>
                <th className="py-3 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Eng. Rate</th>
                <th className="py-3 px-5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {topPosts.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="py-3 px-5 font-medium text-slate-900">{p.clientName}</td>
                  <td className="py-3 px-4 text-slate-700">{p.topic}</td>
                  <td className="py-3 px-4 text-slate-600">
                    <div className="inline-flex items-center gap-1.5">
                      <PlatformIcon platform={p.platform} size={12} />
                      <span>{p.platform}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-semibold text-slate-900 tabular-nums">{p.reach.toLocaleString()}</td>
                  <td className="py-3 px-4 font-semibold text-emerald-600 tabular-nums">{p.engagementRate}%</td>
                  <td className="py-3 px-5">
                    <Badge color={p.status === "published" ? "green" : p.status === "scheduled" ? "blue" : "amber"}>
                      {p.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
