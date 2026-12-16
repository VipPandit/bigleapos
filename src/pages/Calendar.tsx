import { useEffect, useRef, useState } from "react";
import { Card, CardHeader, Badge, Button, PlatformIcon } from "../components/ui";
import { PostModal } from "../components/PostModal";
import { ImagePromptModal } from "../components/ImagePromptModal";
import { monthlySchedule, platforms as allPlatforms } from "../data/mockData";
import { api, withAuthToken } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { openImageLightbox } from "../components/ImageLightbox";
import { ChevronLeft, ChevronRight, Plus, Sparkles, X, Pencil, Trash2, Bot, Mail, CheckCircle2, FileSpreadsheet, Download, Upload, Eye } from "lucide-react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d);
  const day = copy.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  copy.setDate(copy.getDate() + diff);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

export function CalendarPage() {
  const now = new Date();
  const [viewMode, setViewMode] = useState<"month" | "week">("month");
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [year, setYear] = useState(now.getFullYear());
  const [weekStart, setWeekStart] = useState<Date>(() => getMondayOfWeek(now));
  const [selectedClient, setSelectedClient] = useState<string>("all");
  const [posts, setPosts] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [assignees, setAssignees] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<any | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Sheet Upload -> Apply to Calendar
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetClientId, setSheetClientId] = useState<string>("");
  const [sheetBusy, setSheetBusy] = useState(false);
  const sheetInputRef = useRef<HTMLInputElement>(null);

  // Claude Calendar + ChatGPT Images + Approval Email + Grok Approval Pipeline Modal
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [pipelineBusy, setPipelineBusy] = useState(false);
  const [pipelineResult, setPipelineResult] = useState<any | null>(null);
  const [imagePromptPost, setImagePromptPost] = useState<any | null>(null);
  const [pipeForm, setPipeForm] = useState({
    clientId: "crm",
    platforms: ["Facebook", "Instagram", "LinkedIn"],
    count: 3,
    startDate: now.toISOString().slice(0, 10),
    defaultTime: "10:00",
    assignedUserId: "",
    topicFocus: "",
    approvalEmail: "",
    titleMaxWords: 10,
    captionMaxWords: 60,
    hashtagCount: 5,
    generateImages: false,
    sendApprovalMail: false,
    autoGrokApprove: false,
  });

  async function loadData() {
    const [pRes, cRes, aRes] = await Promise.all([
      api.getPosts(),
      api.getClients(),
      api.getAssignees().catch(() => ({ assignees: [] })),
    ]);
    setPosts(pRes.posts || []);
    const cls = cRes.clients || [];
    setClients(cls);
    const users = aRes.assignees || [];
    setAssignees(users);
    if (cls.length > 0 && !sheetClientId) {
      setSheetClientId(cls[0].id);
    }
    if (cls.length > 0 && !cls.some((c: any) => c.id === pipeForm.clientId)) {
      setPipeForm((f) => ({ ...f, clientId: cls[0].id, approvalEmail: cls[0].contactEmail || "" }));
    }
    if (users.length > 0 && !pipeForm.assignedUserId) {
      const firstUser = users.find((u: any) => u.role === "user") || users[0];
      setPipeForm((f) => ({ ...f, assignedUserId: String(firstUser.id) }));
    }
  }

  useEffect(() => {
    loadData().catch(() => {});
  }, []);

  useWorkspaceSync(["posts", "clients", "publishing", "ai", "users"], () => {
    loadData().catch(() => {});
  });

  const monthName = MONTHS[monthIndex];
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const leadingBlanks = (firstDay + 6) % 7;

  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const filteredPosts = posts.filter((p) => {
    const matchesClient = selectedClient === "all" || p.clientId === selectedClient;
    const matchesMonth = (p.scheduledDate || "").startsWith(monthPrefix);
    return matchesClient && matchesMonth;
  });

  const postsByDay: Record<number, any[]> = {};
  filteredPosts.forEach((p) => {
    const d = parseInt((p.scheduledDate || "").split("-")[2], 10);
    if (!postsByDay[d]) postsByDay[d] = [];
    postsByDay[d].push(p);
  });

  const isCurrentMonth = year === now.getFullYear() && monthIndex === now.getMonth();
  const todayDay = isCurrentMonth ? now.getDate() : -1;

  async function handleDelete(postId: string) {
    if (!window.confirm(`Delete post ${postId}?`)) return;
    await api.deletePost(postId);
    setMsg(`Deleted post ${postId}`);
    await loadData();
  }

  function togglePipePlatform(name: string) {
    setPipeForm((prev) => ({
      ...prev,
      platforms: prev.platforms.includes(name)
        ? prev.platforms.filter((p) => p !== name)
        : [...prev.platforms, name],
    }));
  }

  async function handleApplySheet(files: FileList | null) {
    if (!files || files.length === 0) return;
    const targetClient = selectedClient !== "all" ? selectedClient : sheetClientId || clients[0]?.id;
    if (!targetClient) {
      setMsg("Please create or select a Brand/Project first.");
      return;
    }
    setSheetBusy(true);
    try {
      const res: any = await api.importClientSheet(targetClient, files[0]);
      setSheetOpen(false);
      await loadData();
      if (res.firstDate && /^\d{4}-\d{2}-\d{2}$/.test(res.firstDate)) {
        const [yy, mm, dd] = res.firstDate.split("-").map(Number);
        setYear(yy);
        setMonthIndex(mm - 1);
        setWeekStart(getMondayOfWeek(new Date(yy, mm - 1, dd)));
      }
      if (selectedClient !== "all" && selectedClient !== targetClient) {
        setSelectedClient(targetClient);
      }
      setMsg(`Applied ${res.importedCount ?? (res.posts || []).length} post(s) from "${files[0].name}" directly into Content Calendar!`);
    } catch (err: any) {
      setMsg(`Sheet import error: ${err.message}`);
    } finally {
      setSheetBusy(false);
      if (sheetInputRef.current) sheetInputRef.current.value = "";
    }
  }

  function downloadSampleSheet() {
    const d1 = now.toISOString().slice(0, 10);
    const d2 = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
    const d3 = new Date(now.getTime() + 2 * 86400000).toISOString().slice(0, 10);
    const csv = [
      "Date,Day,Content Type,Format,Platform,Topic / Hook,Dummy Caption,CTA,Status",
      `${d1},Monday,Product Launch,Reel,Instagram,"3 workflows killing your team productivity","Save 10+ hours weekly with automated scheduling & AI review.",Try it free today,Scheduled`,
      `${d2},Tuesday,Case Study,Carousel,LinkedIn,"How our clients scaled 3x across 4 platforms","From spreadsheets to full AI content calendar in 1 click.",Read full story,Approved`,
      `${d3},Wednesday,Behind the Scenes,Single Image,Facebook,"Inside next month's content studio","Sneak peek at what our creative team is shipping this week.",Comment below,Pending`,
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "social-content-calendar-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function handleRunPipeline(e: React.FormEvent) {
    e.preventDefault();
    setPipelineBusy(true);
    setPipelineResult(null);
    try {
      const res = await api.runCalendarPipeline({
        ...pipeForm,
        assignedUserId: pipeForm.assignedUserId || null,
      });
      setPipelineResult(res);
      const publishedCount = (res.grokApprovals || []).filter((g: any) => g.status === "published").length;
      const scheduledCount = (res.grokApprovals || []).filter((g: any) => g.status === "scheduled").length;
      setMsg(
        `Pipeline complete: Claude created ${res.claudeCalendar?.count || 0} posts, ChatGPT generated ${res.chatgptImages?.count || 0} images, Approval Email sent to ${res.approvalEmail?.recipient || "client"}, Grok processed (${publishedCount} published immediately, ${scheduledCount} scheduled for future).`
      );
      await loadData();
    } catch (err: any) {
      setMsg(`Pipeline error: ${err.message}`);
    } finally {
      setPipelineBusy(false);
    }
  }

  function exportCalendarCsv() {
    const rows = [
      ["Date", "Day", "Content Type", "Format", "Platform", "Topic / Hook", "Caption", "CTA", "Status", "Client", "Locked"].join(","),
      ...displayListPosts.map((p) =>
        [
          p.scheduledDate,
          p.dayLabel || "",
          `"${(p.contentType || p.pillar || "").replace(/"/g, '""')}"`,
          `"${(p.postFormat || p.mediaType || "").replace(/"/g, '""')}"`,
          p.platform,
          `"${(p.topic || "").replace(/"/g, '""')}"`,
          `"${(p.caption || "").replace(/"/g, '""')}"`,
          `"${(p.cta || "").replace(/"/g, '""')}"`,
          p.status,
          `"${(p.clientName || "").replace(/"/g, '""')}"`,
          p.versionLocked ? "Locked" : "Unlocked",
        ].join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `content-calendar-${monthPrefix}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg(`Exported ${displayListPosts.length} calendar item(s) to CSV.`);
  }

  async function handleFillEmptyDates() {
    const target = selectedClient !== "all" ? selectedClient : clients[0]?.id;
    if (!target) return;
    setPipelineBusy(true);
    try {
      const res = await api.fillCalendarGaps(target, { month: monthPrefix, maxNewPosts: 3 });
      setMsg(`Filled ${res.createdCount} empty date(s) in ${monthPrefix} while preserving locked/approved posts.`);
      await loadData();
    } catch (err: any) {
      setMsg(`Fill gaps error: ${err.message}`);
    } finally {
      setPipelineBusy(false);
    }
  }

  async function handleDropOnDate(e: React.DragEvent, targetDate: string) {
    e.preventDefault();
    const postId = e.dataTransfer.getData("text/plain");
    if (!postId) return;
    try {
      await api.updatePost(postId, { scheduledDate: targetDate, changedBy: "Calendar Drag & Drop" });
      setMsg(`Moved post ${postId} to ${targetDate}`);
      await loadData();
    } catch (err: any) {
      setMsg(`Could not move post: ${err.message}`);
    }
  }

  const weekDays = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { date: d, iso, label: DAYS[i], dayNum: d.getDate() };
  });
  const weekRangeTitle = `${weekDays[0].date.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${weekDays[6].date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;

  const weekFilteredPosts = posts.filter((p) => {
    const matchesClient = selectedClient === "all" || p.clientId === selectedClient;
    return matchesClient && weekDays.some((wd) => wd.iso === p.scheduledDate);
  });

  const displayListPosts = viewMode === "week" ? weekFilteredPosts : filteredPosts;

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {monthlySchedule.slice(0, 4).map((s, i) => (
          <Card key={i} className="p-4">
            <div className="flex items-center gap-2 mb-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: s.color }}>
                {s.day}
              </span>
            </div>
            <div className="text-sm font-semibold text-slate-900">{s.title}</div>
            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{s.desc}</div>
          </Card>
        ))}
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <Card>
        <CardHeader
          title={viewMode === "week" ? `Week of ${weekRangeTitle}` : `${monthName} ${year}`}
          subtitle={`${displayListPosts.length} content items • Upload Sheet (.xlsx/.csv) to apply directly, or use AI Calendar Pipeline`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                <button
                  onClick={() => setViewMode("month")}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md ${viewMode === "month" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
                >
                  Monthly
                </button>
                <button
                  onClick={() => setViewMode("week")}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md ${viewMode === "week" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
                >
                  Weekly
                </button>
              </div>
              <select
                value={selectedClient}
                onChange={(e) => setSelectedClient(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
              >
                <option value="all">All clients</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <Button
                variant="secondary"
                size="sm"
                icon={ChevronLeft}
                onClick={() => {
                  if (viewMode === "week") {
                    const prev = new Date(weekStart);
                    prev.setDate(prev.getDate() - 7);
                    setWeekStart(prev);
                  } else if (monthIndex === 0) { setMonthIndex(11); setYear((y) => y - 1); }
                  else setMonthIndex((m) => m - 1);
                }}
              />
              <Button
                variant="secondary"
                size="sm"
                icon={ChevronRight}
                onClick={() => {
                  if (viewMode === "week") {
                    const next = new Date(weekStart);
                    next.setDate(next.getDate() + 7);
                    setWeekStart(next);
                  } else if (monthIndex === 11) { setMonthIndex(0); setYear((y) => y + 1); }
                  else setMonthIndex((m) => m + 1);
                }}
              />
              <Button size="sm" variant="secondary" icon={FileSpreadsheet} onClick={() => setSheetOpen(true)}>
                Upload Sheet
              </Button>
              <Button size="sm" variant="secondary" icon={Download} onClick={exportCalendarCsv}>
                Export CSV
              </Button>
              <Button size="sm" variant="secondary" icon={Bot} onClick={handleFillEmptyDates}>
                {pipelineBusy ? "Filling..." : "Fill Empty Dates"}
              </Button>
              <Button size="sm" icon={Sparkles} onClick={() => { setPipelineResult(null); setPipelineOpen(true); }}>
                AI Calendar Pipeline
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={Plus}
                onClick={() => { setEditingPost(null); setModalOpen(true); }}
              >
                New Post
              </Button>
            </div>
          }
        />
        <div className="p-4">
          {viewMode === "week" ? (
            <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
              {weekDays.map((wd) => {
                const dayPosts = weekFilteredPosts.filter((p) => p.scheduledDate === wd.iso);
                const isTodayCell = wd.iso === now.toISOString().slice(0, 10);
                return (
                  <div
                    key={wd.iso}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => handleDropOnDate(e, wd.iso)}
                    onClick={() => {
                      setEditingPost({ scheduledDate: wd.iso, scheduledTime: "10:00", clientId: selectedClient === "all" ? clients[0]?.id : selectedClient });
                      setModalOpen(true);
                    }}
                    className={`min-h-[220px] rounded-xl border p-2.5 cursor-pointer hover:bg-slate-50/70 space-y-2 ${isTodayCell ? "border-violet-500 ring-1 ring-violet-400 bg-violet-50/20" : "border-slate-200 bg-white"}`}
                  >
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                      <span className="text-xs font-semibold text-slate-500">{wd.label}</span>
                      <span className={`text-xs font-bold h-6 w-6 rounded-full flex items-center justify-center ${isTodayCell ? "bg-violet-600 text-white" : "text-slate-800"}`}>{wd.dayNum}</span>
                    </div>
                    <div className="space-y-1.5">
                      {dayPosts.map((p) => (
                        <button
                          key={p.id}
                          draggable
                          onDragStart={(e) => e.dataTransfer.setData("text/plain", p.id)}
                          onClick={(e) => { e.stopPropagation(); setEditingPost(p); setModalOpen(true); }}
                          className="w-full text-left p-2 rounded-lg border border-slate-200 bg-white hover:border-violet-300 shadow-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <PlatformIcon platform={p.platform} size={11} />
                            <span className="text-[10px] text-slate-400">{p.scheduledTime || "10:00"}</span>
                          </div>
                          <div className="text-[11px] font-semibold text-slate-800 line-clamp-2">{p.topic}</div>
                          <div className="text-[10px] text-slate-500">{p.status}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-7 gap-px bg-slate-200 rounded-t-lg overflow-hidden">
                {DAYS.map((d) => (
                  <div key={d} className="bg-slate-50 px-2 py-2 text-[11px] font-semibold text-slate-600 uppercase tracking-wide text-center">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-px bg-slate-200 rounded-b-lg overflow-hidden">
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <div key={"bl" + i} className="bg-white min-h-[110px]" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const day = idx + 1;
                  const dayPosts = postsByDay[day] || [];
                  const isToday = day === todayDay;
                  const dayDate = `${monthPrefix}-${String(day).padStart(2, "0")}`;
                  return (
                    <div
                      key={day}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnDate(e, dayDate)}
                      onClick={() => {
                        setEditingPost({ scheduledDate: dayDate, scheduledTime: "10:00", clientId: selectedClient === "all" ? clients[0]?.id : selectedClient });
                        setModalOpen(true);
                      }}
                      className={
                        "bg-white min-h-[110px] p-1.5 relative flex flex-col gap-1 cursor-pointer hover:bg-slate-50/70 " +
                        (isToday ? "ring-2 ring-inset ring-violet-400" : "")
                      }
                    >
                      <div className="flex items-center justify-between">
                        <span className={
                          "text-xs font-semibold h-6 w-6 flex items-center justify-center rounded-full " +
                          (isToday ? "bg-violet-600 text-white" : "text-slate-700")
                        }>
                          {day}
                        </span>
                        {dayPosts.length > 0 && (
                          <span className="text-[9px] text-slate-400 font-medium">{dayPosts.length}</span>
                        )}
                      </div>
                      <div className="space-y-0.5 overflow-hidden">
                        {dayPosts.slice(0, 3).map((p) => (
                          <button
                            key={p.id}
                            draggable
                            onDragStart={(e) => e.dataTransfer.setData("text/plain", p.id)}
                            onClick={(e) => { e.stopPropagation(); setEditingPost(p); setModalOpen(true); }}
                            className="w-full text-left text-[10px] px-1.5 py-0.5 rounded truncate font-medium text-white flex items-center gap-1 hover:opacity-90"
                            style={{
                              backgroundColor:
                                p.status === "published" ? "#10b981" :
                                p.status === "scheduled" ? "#3b82f6" :
                                p.status === "failed" ? "#ef4444" :
                                p.status.includes("approval") ? "#f59e0b" : "#94a3b8",
                            }}
                            title={`${p.topic} (${p.scheduledTime}) — ${p.assignee}`}
                          >
                            <PlatformIcon platform={p.platform} size={8} />
                            <span className="truncate">{p.topic.slice(0, 20)}</span>
                          </button>
                        ))}
                        {dayPosts.length > 3 && (
                          <div className="text-[9px] text-slate-500 font-medium px-1">+{dayPosts.length - 3} more</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Upcoming & Recent Content" subtitle="Includes AI-generated visuals & assigned team users" />
        <div className="divide-y divide-slate-100">
          {displayListPosts
            .slice()
            .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
            .map((p) => (
              <div key={p.id} className="p-4 flex items-center gap-3 hover:bg-slate-50/50">
                {p.mediaUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      openImageLightbox({
                        url: withAuthToken(p.mediaUrl),
                        title: p.topic,
                        subtitle: `${p.clientName} • ${p.platform} (${p.scheduledDate})`,
                      })
                    }
                    className="relative h-12 w-12 rounded-lg overflow-hidden border border-slate-200 shrink-0 group"
                    title="View Full Image"
                  >
                    <img src={withAuthToken(p.mediaUrl)} alt={p.topic} className="h-full w-full object-cover" />
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                      <Eye className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ) : (
                  <PlatformIcon platform={p.platform} size={18} />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono text-slate-400">{p.id}</span>
                    <span className="text-xs text-slate-500">{p.clientName}</span>
                    {p.contentType && <Badge color="violet">{p.contentType}</Badge>}
                    {p.postFormat && <Badge color="blue">{p.postFormat}</Badge>}
                    <span className="text-[11px] text-violet-600 font-medium">• Task: {p.assignee}</span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 truncate">{p.topic}</div>
                  {p.cta && <div className="text-[11px] text-slate-500 truncate">CTA: {p.cta}</div>}
                </div>
                <Badge color={
                  p.status === "published" ? "green" :
                  p.status === "scheduled" ? "blue" :
                  p.status === "failed" ? "red" :
                  p.status.includes("approval") ? "amber" : "slate"
                }>
                  {p.status.replace("-", " ")}
                </Badge>
                <div className="text-xs text-slate-500 tabular-nums w-32 text-right">
                  {p.scheduledDate} {p.scheduledTime}
                </div>
                <button
                  type="button"
                  onClick={() => setImagePromptPost(p)}
                  className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold text-violet-700 hover:bg-violet-50 shrink-0"
                  title="Edit prompt & generate/regenerate image"
                >
                  {p.mediaUrl ? "Regen Image" : "Prompt & Image"}
                </button>
                <button
                  onClick={() => { setEditingPost(p); setModalOpen(true); }}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                  title="Edit"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(p.id)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
        </div>
      </Card>

      {/* AI Calendar Pipeline Modal */}
      {pipelineOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-violet-600" />
                  Claude Calendar → ChatGPT Images → Approval Mail → Grok Auto-Post
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Due posts publish immediately after Grok approval; future posts schedule automatically for the assigned user.
                </p>
              </div>
              <button onClick={() => setPipelineOpen(false)}><X className="h-5 w-5 text-slate-400" /></button>
            </div>

            <form onSubmit={handleRunPipeline} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Project / Client</label>
                  <select
                    value={pipeForm.clientId}
                    onChange={(e) => {
                      const cl = clients.find((c) => c.id === e.target.value);
                      setPipeForm({ ...pipeForm, clientId: e.target.value, approvalEmail: cl?.contactEmail || pipeForm.approvalEmail });
                    }}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Assign Task to User</label>
                  <select
                    value={pipeForm.assignedUserId}
                    onChange={(e) => setPipeForm({ ...pipeForm, assignedUserId: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {assignees.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role === "user" ? u.jobTitle : u.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Platforms</label>
                <div className="flex flex-wrap gap-2">
                  {allPlatforms.map((p) => {
                    const active = pipeForm.platforms.includes(p.name);
                    return (
                      <button
                        type="button"
                        key={p.name}
                        onClick={() => togglePipePlatform(p.name)}
                        className={
                          "px-2.5 py-1 rounded-lg text-xs border transition-colors " +
                          (active ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200")
                        }
                      >
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Number of Posts</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={pipeForm.count}
                    onChange={(e) => setPipeForm({ ...pipeForm, count: Number(e.target.value) })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Start Date</label>
                  <input
                    type="date"
                    required
                    value={pipeForm.startDate}
                    onChange={(e) => setPipeForm({ ...pipeForm, startDate: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Default Time (IST)</label>
                  <input
                    type="time"
                    required
                    value={pipeForm.defaultTime}
                    onChange={(e) => setPipeForm({ ...pipeForm, defaultTime: e.target.value })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Topic / Campaign Focus</label>
                  <input
                    value={pipeForm.topicFocus}
                    onChange={(e) => setPipeForm({ ...pipeForm, topicFocus: e.target.value })}
                    placeholder="e.g. Festive launch & product benefits"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Approval Email Recipient</label>
                  <input
                    type="email"
                    value={pipeForm.approvalEmail}
                    onChange={(e) => setPipeForm({ ...pipeForm, approvalEmail: e.target.value })}
                    placeholder="client@company.com"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Title Max Words</label>
                  <input
                    type="number"
                    min={3}
                    max={40}
                    value={pipeForm.titleMaxWords}
                    onChange={(e) => setPipeForm({ ...pipeForm, titleMaxWords: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Caption Max Words</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={pipeForm.captionMaxWords}
                    onChange={(e) => setPipeForm({ ...pipeForm, captionMaxWords: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Hashtags (# Count)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={pipeForm.hashtagCount}
                    onChange={(e) => setPipeForm({ ...pipeForm, hashtagCount: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1 text-xs">
                <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pipeForm.generateImages}
                    onChange={(e) => setPipeForm({ ...pipeForm, generateImages: e.target.checked })}
                  />
                  <Sparkles className="h-3.5 w-3.5 text-violet-600" />
                  Generate Images Immediately (uncheck to approve Calendar Plan first)
                </label>
                <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pipeForm.sendApprovalMail}
                    onChange={(e) => setPipeForm({ ...pipeForm, sendApprovalMail: e.target.checked })}
                  />
                  <Mail className="h-3.5 w-3.5 text-blue-600" />
                  Send Approval Email with 1-Click Links
                </label>
                <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pipeForm.autoGrokApprove}
                    onChange={(e) => setPipeForm({ ...pipeForm, autoGrokApprove: e.target.checked })}
                  />
                  <Bot className="h-3.5 w-3.5 text-teal-600" />
                  Auto-Run Grok Approval (Immediate Post if due / Schedule if future)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="secondary" onClick={() => setPipelineOpen(false)}>Close</Button>
                <button
                  type="submit"
                  disabled={pipelineBusy}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-semibold"
                >
                  {pipelineBusy ? "Running Pipeline..." : "Run Claude → ChatGPT → Mail → Grok"}
                </button>
              </div>
            </form>

            {pipelineResult && (
              <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="font-bold text-slate-900 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Pipeline Execution Summary
                  </span>
                  {pipelineResult.progress?.totalDurationMs > 0 && (
                    <span className="font-mono text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                      Completed in {(pipelineResult.progress.totalDurationMs / 1000).toFixed(1)}s
                    </span>
                  )}
                </div>
                <div>• Calendar Copy: {pipelineResult.claudeCalendar?.count} posts created ({pipelineResult.claudeCalendar?.live ? "Live AI API" : "AI Engine"})</div>
                <div>• Visual Creatives: {pipelineResult.chatgptImages?.count} visuals generated ({pipelineResult.chatgptImages?.live ? "Live OpenAI Image API" : "Skipped"})</div>
                {pipelineResult.approvalEmail && (
                  <div>
                    • Approval Email ({pipelineResult.approvalEmail.recipient}): {pipelineResult.approvalEmail.sentLive ? "Sent via SMTP" : "Logged (Add SMTP in Settings to deliver to inbox)"}
                  </div>
                )}
                {(pipelineResult.posts || []).some((p: any) => !p.mediaUrl || !p.calendarApproved) && (
                  <div className="pt-1 flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    <span className="text-amber-900 font-medium">
                      Step 1 complete: Calendar plan ready for approval. Approve karein phir images with text & final captions banayein:
                    </span>
                    <button
                      type="button"
                      disabled={pipelineBusy}
                      onClick={async () => {
                        setPipelineBusy(true);
                        try {
                          const targetIds = (pipelineResult.posts || []).map((p: any) => p.id);
                          const res = await api.approveCalendarAndGenerate({
                            clientId: pipelineResult.clientId || pipeForm.clientId,
                            postIds: targetIds,
                            polishCaptions: true,
                            generateImages: true,
                          });
                          setPipelineResult((prev: any) => ({
                            ...prev,
                            posts: res.posts,
                            chatgptImages: { count: (res.posts || []).filter((x: any) => x.mediaUrl).length, live: true },
                          }));
                          setMsg(`Approved calendar & generated ${res.count} branded image(s) with logo + final captions!`);
                          await loadData();
                        } catch (err: any) {
                          setMsg(`Error: ${err.message}`);
                        } finally {
                          setPipelineBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-700 shrink-0"
                    >
                      {pipelineBusy ? "Generating..." : "Approve Calendar & Gen Images + Captions"}
                    </button>
                  </div>
                )}
                {(pipelineResult.posts || []).some((p: any) => p.mediaUrl) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(pipelineResult.posts || []).filter((p: any) => p.mediaUrl).map((p: any) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => openImageLightbox({ url: withAuthToken(p.mediaUrl), title: p.topic, subtitle: `${p.clientName} • ${p.platform}` })}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-violet-400 text-[11px] font-semibold text-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5 text-violet-600" /> View Image: {p.platform}
                      </button>
                    ))}
                  </div>
                )}
                {(pipelineResult.grokApprovals || []).map((g: any) => (
                  <div key={g.postId} className="flex items-center justify-between bg-white p-2 rounded border border-slate-200">
                    <span className="font-mono">{g.postId}</span>
                    <span>{g.scheduledDate} {g.scheduledTime}</span>
                    <Badge color={g.status === "published" ? "green" : g.status === "scheduled" ? "blue" : "amber"}>
                      {g.actionTaken} ({g.status})
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {sheetOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Upload Content Sheet to Calendar</h3>
                <p className="text-xs text-slate-500">Upload Excel (.xlsx/.xls) or CSV — rows immediately appear in your Calendar</p>
              </div>
              <button onClick={() => setSheetOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Apply Posts to Brand / Project</label>
                <select
                  value={selectedClient !== "all" ? selectedClient : sheetClientId}
                  disabled={selectedClient !== "all"}
                  onChange={(e) => setSheetClientId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="p-4 rounded-xl border border-dashed border-violet-300 bg-violet-50/40 text-center space-y-2">
                <input
                  ref={sheetInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.ods"
                  className="hidden"
                  onChange={(e) => handleApplySheet(e.target.files)}
                />
                <div className="text-xs text-slate-600">
                  Columns supported: <strong>Date, Day, Content Type, Format, Platform, Topic / Hook, Dummy Caption, CTA, Status</strong>
                </div>
                <Button size="sm" icon={Upload} onClick={() => sheetInputRef.current?.click()}>
                  {sheetBusy ? "Applying to Calendar..." : "Choose Sheet (.xlsx / .csv)"}
                </Button>
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={downloadSampleSheet}
                  className="text-xs font-semibold text-violet-600 hover:underline inline-flex items-center gap-1"
                >
                  <Download className="h-3.5 w-3.5" /> Download Sample CSV Template
                </button>
                <Button variant="secondary" size="sm" onClick={() => setSheetOpen(false)}>Close</Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      <PostModal
        open={modalOpen}
        initialPost={editingPost}
        clients={clients}
        onClose={() => setModalOpen(false)}
        onSaved={async (m) => {
          if (m) setMsg(m);
          await loadData();
        }}
      />

      <ImagePromptModal
        open={Boolean(imagePromptPost)}
        post={imagePromptPost}
        client={clients.find((c) => c.id === imagePromptPost?.clientId)}
        onClose={() => setImagePromptPost(null)}
        onGenerated={async (m) => {
          if (m) setMsg(m);
          await loadData();
        }}
      />
    </div>
  );
}
