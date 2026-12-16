import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardHeader, Badge, Button, PlatformIcon, ProgressBar } from "../components/ui";
import { clientBrainFolders, platforms as allPlatforms } from "../data/mockData";
import { api, withAuthToken } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { openImageLightbox } from "../components/ImageLightbox";
import { PostModal } from "../components/PostModal";
import { ImagePromptModal } from "../components/ImagePromptModal";
import { ImportFromAiModal } from "../components/ImportFromAiModal";
import { LogoDropzone, variantLabel, type PendingLogoItem } from "../components/LogoDropzone";
import { ReelVideoStudio } from "../components/ReelVideoStudio";
import { CarouselSlideStudio } from "../components/CarouselSlideStudio";
import { getPostKind } from "../lib/postKinds";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Calendar as CalendarIcon,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  Image as ImageIcon,
  Layers,
  Link2,
  Mail,
  Maximize2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Video,
  Wand2,
  X,
  XCircle,
} from "lucide-react";

type WorkspaceStage = "create" | "calendar" | "posts" | "images" | "review" | "publish" | "tasks" | "strategy";

const STATUS_BADGE: Record<string, { label: string; color: string }> = {
  draft: { label: "Draft", color: "slate" },
  "ai-review": { label: "AI Review", color: "violet" },
  "in-production": { label: "In Production", color: "blue" },
  "internal-approval": { label: "Internal Review", color: "amber" },
  revision: { label: "Revision Needed", color: "red" },
  "client-approval": { label: "Client Approval", color: "amber" },
  scheduled: { label: "Scheduled", color: "blue" },
  published: { label: "Published", color: "green" },
  failed: { label: "Failed", color: "red" },
};

const PLATFORM_TABS = ["All", "Facebook", "Instagram", "LinkedIn", "LinkedIn Personal", "X", "YouTube", "Threads", "Google Business"];

const COLOR_PRESETS = ["#2563eb", "#7c3aed", "#0d9488", "#dc2626", "#d97706", "#0891b2", "#c13584", "#16a34a"];

function makeInitials(name: string): string {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PR";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getFileIcon(mimeType: string, filename: string) {
  const name = (filename || "").toLowerCase();
  if (mimeType?.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg)$/.test(name)) return ImageIcon;
  if (mimeType?.startsWith("video/") || /\.(mp4|mov|webm|avi)$/.test(name)) return Video;
  if (/\.(xlsx|xls|csv)$/.test(name)) return FileSpreadsheet;
  return FileText;
}

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMonthTitle(year: number, month: number) {
  return new Date(year, month, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function splitDescriptionAndHashtags(rawCaption: string) {
  const text = String(rawCaption || "").trim();
  const hashtags = text.match(/#[A-Za-z0-9_]+/g) || [];
  const description = text.replace(/#[A-Za-z0-9_]+/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const descWords = description ? description.split(/\s+/).filter(Boolean).length : 0;
  return { description, hashtags, descWords };
}

export function Clients({
  user,
  initialProjectId = null,
  onProjectChange,
}: {
  user?: any;
  initialProjectId?: string | null;
  onProjectChange?: (id: string | null) => void;
}) {
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";

  const [clients, setClients] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [assignees, setAssignees] = useState<any[]>([]);
  const [publishing, setPublishing] = useState<any>({ scheduled: [], published: [], failed: [], logs: [], accounts: [], scheduler: {} });
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Project navigation state
  const [openedProjectId, setOpenedProjectId] = useState<string | null>(initialProjectId);
  const [stage, setStage] = useState<WorkspaceStage>("create");
  const [searchQuery, setSearchQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("All");

  // Brand brain state inside opened project
  const [brainDocs, setBrainDocs] = useState<any[]>([]);
  const [brainFiles, setBrainFiles] = useState<any[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>(clientBrainFolders[0]);
  const [uploadingFolder, setUploadingFolder] = useState<string>(clientBrainFolders[0]);
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);
  const [previewFile, setPreviewFile] = useState<any | null>(null);
  const [uploading, setUploading] = useState(false);
  const [kbQuestion, setKbQuestion] = useState("");
  const [kbResult, setKbResult] = useState<any | null>(null);
  const [kbLoading, setKbLoading] = useState(false);

  // ContentOS v1.1: Research, Strategy & Learning Loop
  const [researchReports, setResearchReports] = useState<any[]>([]);
  const [strategies, setStrategies] = useState<any[]>([]);
  const [learnings, setLearnings] = useState<any[]>([]);
  const [researchTopic, setResearchTopic] = useState("");
  const [strategyMonth, setStrategyMonth] = useState(new Date().toISOString().slice(0, 7));

  // Calendar grid state
  const today = new Date();
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState<string>(today.toISOString().slice(0, 10));

  // Publish tab state
  const [channelTab, setChannelTab] = useState<string>("All");

  // Action busy flags
  const [busyPostId, setBusyPostId] = useState<string | null>(null);
  const [pipelineBusy, setPipelineBusy] = useState(false);

  // File input refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);

  // Modals: Project (Client), Post, Brain Doc, AI Pipeline, Task, Social Account
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<any | null>(null);
  const [clientForm, setClientForm] = useState<any>({
    name: "",
    industry: "B2B SaaS",
    logo: "",
    logoUrl: "",
    logos: [] as any[],
    website: "",
    guidelines: "",
    markets: "Global",
    language: "English",
    usps: "",
    restrictedWords: "",
    competitors: "",
    clientApprovalEnabled: true,
    monthlyBudgetInr: 2500,
    color: "#2563eb",
    secondaryColor: "#0f172a",
    platforms: ["Facebook", "Instagram", "LinkedIn"],
    postsThisMonth: 20,
    pilot: false,
    status: "on-track",
  });

  const [postModalOpen, setPostModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<any | null>(null);

  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<any | null>(null);
  const [docForm, setDocForm] = useState({ folder: clientBrainFolders[0], title: "", summary: "", content: "" });

  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [imagePromptPost, setImagePromptPost] = useState<any | null>(null);
  const [importAiOpen, setImportAiOpen] = useState(false);
  const [pendingCreateLogos, setPendingCreateLogos] = useState<PendingLogoItem[]>([]);
  const [projectLogoError, setProjectLogoError] = useState<string | null>(null);
  const [batchImageModalOpen, setBatchImageModalOpen] = useState(false);
  const [batchImageGuidance, setBatchImageGuidance] = useState({
    imageStyle: "",
    imageDos: "",
    imageDonts: "",
    logoVariant: "auto",
  });
  const [inlineEdits, setInlineEdits] = useState<Record<string, any>>({});
  const [extraImagePrompts, setExtraImagePrompts] = useState<Record<string, { base: string; extra: string }>>({});
  const [postImageGuidance, setPostImageGuidance] = useState<
    Record<string, { imageStyle: string; imageDos: string; imageDonts: string; logoVariant: string; editPrompt: string }>
  >({});
  const [showCalendarGrid, setShowCalendarGrid] = useState(false);
  const [showBrandQa, setShowBrandQa] = useState(false);
  const [showExtraTools, setShowExtraTools] = useState(false);
  const [showAdvancedAi, setShowAdvancedAi] = useState(false);
  const [aiForm, setAiForm] = useState({
    topic: "",
    platform: "Instagram",
    count: 3,
    startDate: today.toISOString().slice(0, 10),
    scheduledTime: "10:00",
    assignee: user?.name || "",
    approverEmail: "",
    titleMaxWords: 10,
    captionMaxWords: 60,
    hashtagCount: 5,
    planOnly: true,
    generateImages: false,
    sendApprovalEmail: false,
    autoGrokApprove: false,
  });

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<any | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    assignee: user?.name || "",
    priority: "medium",
    due: "Tomorrow",
    status: "pending",
  });

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountForm, setAccountForm] = useState({
    platform: "Facebook",
    accountName: "",
    accountId: "",
    accessToken: "",
    pageId: "",
  });

  function showNotice(msg: string) {
    setErrorMsg(null);
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  }

  function showError(err: any) {
    setErrorMsg(err?.message || "Something went wrong");
  }

  function openProject(id: string | null) {
    setOpenedProjectId(id);
    onProjectChange?.(id);
    if (id) {
      setStage("create");
    }
  }

  useEffect(() => {
    if (initialProjectId !== undefined && initialProjectId !== openedProjectId) {
      setOpenedProjectId(initialProjectId);
    }
  }, [initialProjectId]);

  async function loadWorkspace(targetProjectId?: string | null, silent = false) {
    if (!silent) setLoading(true);
    try {
      const [cRes, pRes, pubRes, tRes, aRes] = await Promise.all([
        api.getClients(),
        api.getPosts(),
        api.getPublishingOverview().catch(() => ({ scheduled: [], published: [], failed: [], logs: [], accounts: [], scheduler: {} })),
        api.getTasks().catch(() => ({ tasks: [] })),
        api.getAssignees().catch(() => ({ assignees: [] })),
      ]);
      const clientList = cRes.clients || [];
      setClients(clientList);
      setPosts(pRes.posts || []);
      setPublishing(pubRes);
      setTasks(tRes.tasks || []);
      setAssignees(aRes.assignees || []);

      const activeId = targetProjectId !== undefined ? targetProjectId : openedProjectId;
      if (activeId && clientList.some((c: any) => c.id === activeId)) {
        const brain = await api.getClientBrain(activeId);
        setBrainDocs(brain.docs || []);
        setBrainFiles(brain.files || []);
      } else if (activeId && clientList.length > 0 && !clientList.some((c: any) => c.id === activeId)) {
        setOpenedProjectId(null);
        onProjectChange?.(null);
      }
    } catch (err) {
      if (!silent) showError(err);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadWorkspace();
  }, []);

  useWorkspaceSync(["clients", "posts", "tasks", "pm", "users", "publishing", "ai"], () => {
    void loadWorkspace(undefined, true);
  });

  useEffect(() => {
    if (!openedProjectId) return;
    setKbResult(null);
    Promise.all([
      api.getClientBrain(openedProjectId),
      api.getClientResearch(openedProjectId).catch(() => ({ reports: [] })),
      api.getClientStrategy(openedProjectId).catch(() => ({ strategies: [] })),
      api.getClientLearning(openedProjectId).catch(() => ({ suggestions: [] })),
    ])
      .then(([brain, rRes, sRes, lRes]) => {
        setBrainDocs(brain.docs || []);
        setBrainFiles(brain.files || []);
        setResearchReports(rRes.reports || []);
        setStrategies(sRes.strategies || []);
        setLearnings(lRes.suggestions || []);
      })
      .catch(showError);
  }, [openedProjectId]);

  const activeProject = useMemo(
    () => clients.find((c) => c.id === openedProjectId) || null,
    [clients, openedProjectId]
  );

  const projectPosts = useMemo(
    () => (openedProjectId ? posts.filter((p) => p.clientId === openedProjectId) : []),
    [posts, openedProjectId]
  );

  const projectTasks = useMemo(
    () => (openedProjectId ? tasks.filter((t) => t.clientId === openedProjectId) : []),
    [tasks, openedProjectId]
  );

  const projectLogs = useMemo(
    () =>
      openedProjectId
        ? (publishing.logs || []).filter((l: any) => l.clientId === openedProjectId || projectPosts.some((p) => p.id === l.postId))
        : [],
    [publishing.logs, openedProjectId, projectPosts]
  );

  const projectAccounts = useMemo(
    () => (openedProjectId ? (publishing.accounts || []).filter((a: any) => a.clientId === openedProjectId) : []),
    [publishing.accounts, openedProjectId]
  );

  const filteredDirectory = useMemo(() => {
    return clients.filter((c) => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch = !q || c.name.toLowerCase().includes(q) || c.industry.toLowerCase().includes(q);
      const matchesPlatform = platformFilter === "All" || (c.platforms || []).includes(platformFilter);
      return matchesSearch && matchesPlatform;
    });
  }, [clients, searchQuery, platformFilter]);

  // Project CRUD handlers
  function startCreateProject() {
    setEditingClient(null);
    setPendingCreateLogos([]);
    setProjectLogoError(null);
    setClientForm({
      name: "",
      industry: "B2B SaaS",
      logo: "",
      logoUrl: "",
      logos: [] as any[],
      website: "",
      guidelines: "",
      markets: "Global",
      language: "English",
      usps: "",
      restrictedWords: "",
      competitors: "",
      clientApprovalEnabled: true,
      monthlyBudgetInr: 2500,
      color: "#2563eb",
      secondaryColor: "#0f172a",
      platforms: ["Facebook", "Instagram", "LinkedIn"],
      postsThisMonth: 20,
      pilot: false,
      status: "on-track",
    });
    setClientModalOpen(true);
  }

  function startEditProject(client: any) {
    setEditingClient(client);
    setPendingCreateLogos([]);
    setProjectLogoError(null);
    setClientForm({
      ...client,
      name: client.name || "",
      industry: client.industry || "B2B SaaS",
      logo: client.logo || "",
      logoUrl: client.logoUrl || "",
      website: client.website || "",
      guidelines: client.guidelines || "",
      markets: client.markets || "Global",
      language: client.language || "English",
      usps: client.usps || "",
      restrictedWords: client.restrictedWords || "",
      competitors: Array.isArray(client.competitors) ? client.competitors.join(", ") : client.competitors || "",
      clientApprovalEnabled: client.clientApprovalEnabled !== false,
      monthlyBudgetInr: client.monthlyBudgetInr || 2500,
      color: client.color || "#2563eb",
      secondaryColor: client.secondaryColor || "#0f172a",
      platforms: Array.isArray(client.platforms) ? client.platforms : ["Facebook", "Instagram", "LinkedIn"],
      postsThisMonth: client.postsThisMonth || 20,
      pilot: Boolean(client.pilot),
      status: client.status || "on-track",
    });
    setClientModalOpen(true);
  }

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    setProjectLogoError(null);
    if (!editingClient && pendingCreateLogos.length === 0) {
      setProjectLogoError("Bina Brand Logo upload kiye naya project create nahi ho sakta — Drag & Drop se kam se kam 1 logo add karein (max 5).");
      return;
    }
    let createdClientId = "";
    try {
      const payload = {
        ...clientForm,
        competitors: typeof clientForm.competitors === "string"
          ? clientForm.competitors.split(",").map((s: string) => s.trim()).filter(Boolean)
          : clientForm.competitors || [],
        logo: clientForm.logo.trim() || makeInitials(clientForm.name),
      };
      if (editingClient) {
        await api.updateClient(editingClient.id, payload);
        showNotice(`Updated project "${payload.name}"`);
      } else {
        const res = await api.createClient(payload);
        if (res.client?.id) {
          createdClientId = res.client.id;
          await api.uploadClientLogos(res.client.id, pendingCreateLogos);
          setPendingCreateLogos([]);
          showNotice(`Created project "${payload.name}" with ${pendingCreateLogos.length} brand logo(s)`);
          openProject(res.client.id);
        }
      }
      setClientModalOpen(false);
      await loadWorkspace();
    } catch (err) {
      if (createdClientId) {
        await api.deleteClient(createdClientId).catch(() => {});
      }
      showError(err);
    }
  }

  async function handleDeleteProject(client: any) {
    if (!window.confirm(`Delete project "${client.name}" and all its posts, files, and accounts?`)) return;
    try {
      await api.deleteClient(client.id);
      if (openedProjectId === client.id) openProject(null);
      showNotice(`Deleted project "${client.name}"`);
      await loadWorkspace(null);
    } catch (err) {
      showError(err);
    }
  }

  async function handleTogglePause(client: any) {
    try {
      await api.toggleClientPause(client.id);
      showNotice(client.publishingPaused ? `Resumed publishing for ${client.name}` : `Paused publishing for ${client.name}`);
      await loadWorkspace();
    } catch (err) {
      showError(err);
    }
  }

  // Post actions inside project
  function openNewPostModal(dateStr?: string, defaultPlatform?: string) {
    setEditingPost({
      clientId: openedProjectId,
      platform: defaultPlatform || activeProject?.platforms?.[0] || "LinkedIn",
      scheduledDate: dateStr || selectedDate,
      scheduledTime: "10:00",
      timezone: "Asia/Kolkata",
      status: "draft",
      assignee: user?.name || assignees[0]?.name || "Team",
    });
    setPostModalOpen(true);
  }

  async function handleFileUpload(files: FileList | null) {
    if (!files || files.length === 0 || !openedProjectId) return;
    setUploading(true);
    try {
      const res: any = await api.uploadClientFiles(openedProjectId, uploadingFolder, Array.from(files));
      setActiveFolder(uploadingFolder);
      if (res.importedCount > 0) {
        if (res.firstDate && /^\d{4}-\d{2}-\d{2}$/.test(res.firstDate)) {
          const [yy, mm] = res.firstDate.split("-").map(Number);
          setCalYear(yy);
          setCalMonth(mm - 1);
          setSelectedDate(res.firstDate);
        }
        showNotice(`Uploaded ${(res.files || []).length} file(s) & applied ${res.importedCount} post(s) directly to Calendar!`);
        await loadWorkspace();
      } else {
        showNotice(`Uploaded ${(res.files || []).length} file(s) to ${uploadingFolder}`);
        const brain = await api.getClientBrain(openedProjectId);
        setBrainDocs(brain.docs || []);
        setBrainFiles(brain.files || []);
      }
    } catch (err) {
      showError(err);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSheetImport(files: FileList | null) {
    if (!files || files.length === 0 || !openedProjectId) return;
    setUploading(true);
    try {
      const res: any = await api.importClientSheet(openedProjectId, files[0]);
      if (res.firstDate && /^\d{4}-\d{2}-\d{2}$/.test(res.firstDate)) {
        const [yy, mm] = res.firstDate.split("-").map(Number);
        setCalYear(yy);
        setCalMonth(mm - 1);
        setSelectedDate(res.firstDate);
      }
      showNotice(`Applied ${res.importedCount ?? (res.posts || []).length} post(s) from sheet directly into Calendar`);
      await loadWorkspace();
    } catch (err) {
      showError(err);
    } finally {
      setUploading(false);
      if (sheetInputRef.current) sheetInputRef.current.value = "";
    }
  }

  async function handleDeleteBrainFile(fileId: string) {
    if (!openedProjectId || !window.confirm("Remove this file from project storage?")) return;
    try {
      await api.deleteClientFile(openedProjectId, fileId);
      showNotice("Removed file");
      const brain = await api.getClientBrain(openedProjectId);
      setBrainDocs(brain.docs || []);
      setBrainFiles(brain.files || []);
    } catch (err) {
      showError(err);
    }
  }

  async function handleSaveBrainDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!openedProjectId) return;
    try {
      if (editingDoc) {
        await api.updateBrainDoc(openedProjectId, editingDoc.id, docForm);
        showNotice(`Updated note "${docForm.title}"`);
      } else {
        await api.createBrainDoc(openedProjectId, docForm);
        showNotice(`Saved note "${docForm.title}"`);
      }
      setDocModalOpen(false);
      const brain = await api.getClientBrain(openedProjectId);
      setBrainDocs(brain.docs || []);
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteBrainDoc(docId: string) {
    if (!openedProjectId || !window.confirm("Delete this Brand Brain note?")) return;
    try {
      await api.deleteBrainDoc(openedProjectId, docId);
      showNotice("Deleted note");
      const brain = await api.getClientBrain(openedProjectId);
      setBrainDocs(brain.docs || []);
    } catch (err) {
      showError(err);
    }
  }

  async function handleRunPipeline(e: React.FormEvent) {
    e.preventDefault();
    if (!openedProjectId) return;
    setPipelineBusy(true);
    try {
      const res: any = await api.runCalendarPipeline({
        clientId: openedProjectId,
        topicFocus: aiForm.topic,
        platforms: activeProject?.platforms?.length ? activeProject.platforms : [aiForm.platform],
        count: aiForm.count,
        startDate: aiForm.startDate,
        defaultTime: aiForm.scheduledTime,
        approvalEmail: aiForm.approverEmail,
        titleMaxWords: aiForm.titleMaxWords,
        captionMaxWords: aiForm.captionMaxWords,
        hashtagCount: aiForm.hashtagCount,
        planOnly: aiForm.planOnly,
        generateImages: aiForm.generateImages,
        sendApprovalMail: aiForm.sendApprovalEmail,
        autoGrokApprove: aiForm.autoGrokApprove,
      });
      setAiModalOpen(false);
      if (res.posts?.[0]?.scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(res.posts[0].scheduledDate)) {
        const [yy, mm] = res.posts[0].scheduledDate.split("-").map(Number);
        setCalYear(yy);
        setCalMonth(mm - 1);
        setSelectedDate(res.posts[0].scheduledDate);
      }
      setStage("calendar");
      const sec = res.progress?.totalDurationMs ? ` in ${(res.progress.totalDurationMs / 1000).toFixed(1)}s` : "";
      showNotice(
        `Step 2 Ready: ${res.claudeCalendar?.count || res.posts?.length || aiForm.count} Calendar slots planned${sec}. Customize & Approve to generate Posts!`
      );
      await loadWorkspace();
    } catch (err) {
      showError(err);
    } finally {
      setPipelineBusy(false);
    }
  }

  async function withPostAction(postId: string, fn: () => Promise<any>, okMessage: string) {
    setBusyPostId(postId);
    try {
      await fn();
      showNotice(okMessage);
      await loadWorkspace();
    } catch (err) {
      showError(err);
    } finally {
      setBusyPostId(null);
    }
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProject) return;
    try {
      const payload = {
        ...taskForm,
        clientId: activeProject.id,
        client: activeProject.name,
      };
      if (editingTask) {
        await api.updateTask(editingTask.id, payload);
        showNotice("Updated project task");
      } else {
        await api.createTask(payload);
        showNotice("Added project task");
      }
      setTaskModalOpen(false);
      await loadWorkspace();
    } catch (err) {
      showError(err);
    }
  }

  async function handleToggleTaskStatus(task: any) {
    try {
      const next = task.status === "completed" ? "pending" : "completed";
      await api.updateTask(task.id, { status: next });
      await loadWorkspace();
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!window.confirm("Delete this task?")) return;
    try {
      await api.deleteTask(taskId);
      showNotice("Deleted task");
      await loadWorkspace();
    } catch (err) {
      showError(err);
    }
  }

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!openedProjectId) return;
    try {
      await api.saveSocialAccount({
        clientId: openedProjectId,
        ...accountForm,
      });
      setAccountModalOpen(false);
      showNotice(`Saved ${accountForm.platform} connection`);
      await loadWorkspace();
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteAccount(accountId: string) {
    if (!window.confirm("Disconnect this social media account?")) return;
    try {
      await api.deleteSocialAccount(accountId);
      showNotice("Disconnected account");
      await loadWorkspace();
    } catch (err) {
      showError(err);
    }
  }

  // Monthly calendar grid computation
  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: { day: number | null; dateStr: string }[] = [];
    for (let i = 0; i < firstDay; i += 1) cells.push({ day: null, dateStr: "" });
    for (let d = 1; d <= totalDays; d += 1) {
      const mm = String(calMonth + 1).padStart(2, "0");
      const dd = String(d).padStart(2, "0");
      cells.push({ day: d, dateStr: `${calYear}-${mm}-${dd}` });
    }
    return cells;
  }, [calYear, calMonth]);

  const folderFilteredFiles = useMemo(
    () => brainFiles.filter((f) => f.folder === activeFolder),
    [brainFiles, activeFolder]
  );

  const folderFilteredDocs = useMemo(
    () => brainDocs.filter((d) => d.folder === activeFolder),
    [brainDocs, activeFolder]
  );

  const reviewQueuePosts = useMemo(
    () =>
      projectPosts.filter((p) =>
        ["draft", "ai-review", "in-production", "internal-approval", "client-approval", "revision"].includes(p.status)
      ),
    [projectPosts]
  );

  const publishQueuePosts = useMemo(() => {
    const relevant = projectPosts.filter((p) => ["scheduled", "published", "failed"].includes(p.status));
    if (channelTab === "All") return relevant;
    return relevant.filter((p) => p.platform === channelTab);
  }, [projectPosts, channelTab]);

  // ------------------------------------------------------------------
  // RENDER: PROJECTS DIRECTORY (No project opened yet)
  // ------------------------------------------------------------------
  if (!activeProject) {
    return (
      <div className="p-6 space-y-6">
        {notice && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)}><X className="h-4 w-4" /></button>
          </div>
        )}
        {errorMsg && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-800 flex items-center justify-between">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)}><X className="h-4 w-4" /></button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Your Social Media Projects</h2>
            <p className="text-xs text-slate-500">
              Select a project to open its Content Calendar, Creative Creation, Approvals, Publishing Channels, and Tasks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search projects..."
                className="pl-9 pr-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {PLATFORM_TABS.map((p) => (
                <option key={p} value={p}>{p === "All" ? "All Platforms" : p}</option>
              ))}
            </select>
            {isAdmin && (
              <>
                <Button variant="secondary" icon={Sparkles} onClick={() => setImportAiOpen(true)}>
                  Import from AI (Optional)
                </Button>
                <Button icon={Plus} onClick={startCreateProject}>
                  New Project
                </Button>
              </>
            )}
          </div>
        </div>

        {loading && clients.length === 0 ? (
          <div className="text-sm text-slate-500 py-10 text-center">Loading projects from MongoDB...</div>
        ) : filteredDirectory.length === 0 ? (
          <Card className="p-10 text-center space-y-3">
            <Layers className="h-8 w-8 text-slate-300 mx-auto" />
            <div className="text-sm font-semibold text-slate-800">No projects found</div>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? "Create your first project to start setting up Content Calendars, Brand Brain files, and Social Publishing."
                : "No projects are assigned to your account yet. Ask an Admin to assign a project."}
            </p>
            {isAdmin && <Button icon={Plus} onClick={startCreateProject}>Create Project</Button>}
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredDirectory.map((c) => {
              const cPosts = posts.filter((p) => p.clientId === c.id);
              const plannedCount = cPosts.filter((p) => ["draft", "in-production"].includes(p.status)).length;
              const reviewCount = cPosts.filter((p) => ["ai-review", "internal-approval", "client-approval", "revision"].includes(p.status)).length;
              const scheduledCount = cPosts.filter((p) => p.status === "scheduled").length;
              const publishedCount = cPosts.filter((p) => p.status === "published").length;
              const openTaskCount = tasks.filter((t) => t.clientId === c.id && t.status !== "completed").length;

              return (
                <Card key={c.id} className="overflow-hidden hover:border-violet-300 hover:shadow-md transition-all flex flex-col">
                  <div className="p-5 flex-1 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {c.logoUrl ? (
                          <img src={c.logoUrl} alt={c.name} className="h-11 w-11 rounded-xl object-cover border border-slate-200 shrink-0" />
                        ) : (
                          <div
                            className="h-11 w-11 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0 shadow-sm"
                            style={{ backgroundColor: c.color || "#2563eb" }}
                          >
                            {c.logo}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-slate-900 truncate">{c.name}</h3>
                            {c.pilot && <Badge color="violet">Pilot</Badge>}
                            {c.publishingPaused && <Badge color="red">Paused</Badge>}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {c.industry} • Target {c.postsThisMonth || 20}/mo{c.website ? ` • ${c.website}` : ""}
                          </div>
                        </div>
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleTogglePause(c)}
                            title={c.publishingPaused ? "Resume publishing" : "Pause publishing"}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50"
                          >
                            {c.publishingPaused ? <PlayCircle className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
                          </button>
                          <button
                            onClick={() => startEditProject(c)}
                            title="Edit project"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteProject(c)}
                            title="Delete project"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(c.platforms || []).map((pl: string) => (
                        <div key={pl} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                          <PlatformIcon platform={pl} size={12} />
                          <span>{pl}</span>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-center bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      <div>
                        <div className="text-sm font-bold text-slate-800">{plannedCount}</div>
                        <div className="text-[10px] text-slate-500">Drafts</div>
                      </div>
                      <div>
                        <div className="text-sm font-bold text-amber-600">{reviewCount}</div>
                        <div className="text-[10px] text-slate-500">Review</div>
                      </div>
                      <div>
                        <div className="text-sm font-bold text-blue-600">{scheduledCount}</div>
                        <div className="text-[10px] text-slate-500">Scheduled</div>
                      </div>
                      <div>
                        <div className="text-sm font-bold text-emerald-600">{publishedCount}</div>
                        <div className="text-[10px] text-slate-500">Published</div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">Monthly Goal Progress</span>
                        <span className="font-semibold text-slate-800">{c.progress || 0}%</span>
                      </div>
                      <ProgressBar value={c.progress || 0} color={c.color || "#6366f1"} height={6} />
                    </div>
                  </div>

                  <div className="px-5 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500">{openTaskCount} open task(s)</span>
                    <Button size="sm" icon={ArrowRight} onClick={() => openProject(c.id)}>
                      Open Project
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* Create/Edit Project Modal */}
        {clientModalOpen && (
          <ProjectModal
            editing={Boolean(editingClient)}
            form={{
              ...clientForm,
              logos: (editingClient && clients.find((c) => c.id === editingClient.id)?.logos) || clientForm.logos,
              logoUrl: (editingClient && clients.find((c) => c.id === editingClient.id)?.logoUrl) || clientForm.logoUrl,
            }}
            setForm={setClientForm}
            pendingLogos={pendingCreateLogos}
            setPendingLogos={setPendingCreateLogos}
            logoError={projectLogoError}
            onRefresh={loadWorkspace}
            onClose={() => setClientModalOpen(false)}
            onSubmit={handleSaveProject}
          />
        )}

        <ImportFromAiModal
          open={importAiOpen}
          clientId={null}
          onClose={() => setImportAiOpen(false)}
          onApplied={async (res) => {
            showNotice(`Imported project "${res.client?.name}" from ${res.sourceAi} (${(res.docsCreated || []).length} rules saved)!`);
            await loadWorkspace(res.client?.id || null);
            if (res.client?.id) openProject(res.client.id);
          }}
        />
      </div>
    );
  }

  // ------------------------------------------------------------------
  // RENDER: OPENED PROJECT WORKSPACE (Step-by-step Publishing Platform)
  // ------------------------------------------------------------------
  const stageTabs: { key: WorkspaceStage; step: string; label: string; count: number; icon: any }[] = [
    { key: "create", step: "1", label: "Project Data", count: brainFiles.length + brainDocs.length, icon: Wand2 },
    { key: "calendar", step: "2", label: "Content Calendar", count: projectPosts.length, icon: CalendarIcon },
    { key: "posts", step: "3", label: "Posts (Title, Desc, #Tags)", count: projectPosts.length, icon: FileText },
    { key: "images", step: "4", label: "Media (Img / Reel / Carousel)", count: projectPosts.filter((p) => Boolean(p.mediaUrl) || (p.carouselSlideItems || []).some((s: any) => Boolean(s.mediaUrl))).length, icon: ImageIcon },
    { key: "review", step: "5", label: "Review & Publish", count: reviewQueuePosts.length, icon: CheckCircle2 },
  ];
  const utilityTabs: { key: WorkspaceStage; label: string; count: number; icon: any }[] = [
    { key: "strategy", label: "Research & Strategy", count: researchReports.length + strategies.length, icon: Sparkles },
    { key: "publish", label: "Channels & Publish", count: projectPosts.filter((p) => ["scheduled", "published", "failed"].includes(p.status)).length, icon: Send },
    { key: "tasks", label: "Tasks", count: projectTasks.filter((t) => t.status !== "completed").length, icon: CheckSquare },
  ];

  return (
    <div className="p-6 space-y-5">
      {notice && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)}><X className="h-4 w-4" /></button>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-800 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Top Project Header Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={() => openProject(null)}>
              All Projects
            </Button>
            <div className="h-6 w-px bg-slate-200" />
            <div className="flex items-center gap-2.5">
              {activeProject.logoUrl ? (
                <img src={withAuthToken(activeProject.logoUrl)} alt={activeProject.name} className="h-10 w-10 rounded-xl object-cover border border-slate-200 shrink-0" />
              ) : (
                <div
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-white text-xs font-bold shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${activeProject.secondaryColor || "#0f172a"}, ${activeProject.color || "#2563eb"})`,
                  }}
                >
                  {activeProject.logo}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2">
                  <select
                    value={activeProject.id}
                    onChange={(e) => openProject(e.target.value)}
                    className="text-base font-bold text-slate-900 bg-transparent border-b border-dashed border-slate-300 focus:outline-none pr-2"
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  {activeProject.publishingPaused ? <Badge color="red">Paused</Badge> : <Badge color="green">Active</Badge>}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                  <span>{activeProject.industry}</span>
                  <span>•</span>
                  <div className="inline-flex items-center gap-1">
                    {(activeProject.platforms || []).map((pl: string) => (
                      <PlatformIcon key={pl} platform={pl} size={11} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" icon={Sparkles} onClick={() => setAiModalOpen(true)}>
              Plan AI Calendar
            </Button>
            <Button variant="secondary" size="sm" icon={Plus} onClick={() => openNewPostModal()}>
              + New Post
            </Button>
            {isAdmin && (
              <>
                <Button variant="secondary" size="sm" icon={Pencil} onClick={() => startEditProject(activeProject)}>
                  Edit Brand Info
                </Button>
                <Button variant="secondary" size="sm" icon={activeProject.publishingPaused ? PlayCircle : PauseCircle} onClick={() => handleTogglePause(activeProject)}>
                  {activeProject.publishingPaused ? "Resume" : "Pause"}
                </Button>
              </>
            )}
          </div>
        </div>

        {/* 5-Step Sequential Project Workflow Stepper */}
        <div className="space-y-2 mt-4 pt-4 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {stageTabs.map((t) => {
              const Icon = t.icon;
              const active = stage === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setStage(t.key)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-all ${
                    active
                      ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white border-transparent shadow-sm"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-5 w-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                        active ? "bg-white/20 text-white" : "bg-white text-slate-600 border border-slate-200"
                      }`}
                    >
                      {t.step}
                    </span>
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{t.label}</div>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                      active ? "bg-white/20 text-white" : "bg-white text-slate-700 border border-slate-200"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowExtraTools((v) => !v)}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
            >
              {showExtraTools ? "▾ Hide Extra Tools (Research, Channels, Tasks)" : "▸ Show Extra Tools (Research, Channels, Tasks)"}
            </button>
            {(showExtraTools || utilityTabs.some((u) => u.key === stage)) && (
              <div className="flex flex-wrap items-center gap-2">
                {utilityTabs.map((t) => {
                  const Icon = t.icon;
                  const active = stage === t.key;
                  return (
                    <button
                      key={t.key}
                      onClick={() => setStage(t.key)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all ${
                        active
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white hover:bg-slate-50 text-slate-600 border-slate-200"
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                      <span>{t.label}</span>
                      <span className={`px-1 rounded ${active ? "bg-white/20" : "bg-slate-100 text-slate-700"}`}>
                        {t.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* STAGE 1: CONTENT CALENDAR */}
      {stage === "calendar" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={ChevronLeft}
                onClick={() => {
                  if (calMonth === 0) {
                    setCalMonth(11);
                    setCalYear((y) => y - 1);
                  } else {
                    setCalMonth((m) => m - 1);
                  }
                }}
              />
              <span className="text-sm font-bold text-slate-900 min-w-[140px] text-center">
                {formatMonthTitle(calYear, calMonth)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                icon={ChevronRight}
                onClick={() => {
                  if (calMonth === 11) {
                    setCalMonth(0);
                    setCalYear((y) => y + 1);
                  } else {
                    setCalMonth((m) => m + 1);
                  }
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" icon={CalendarIcon} onClick={() => setShowCalendarGrid((v) => !v)}>
                {showCalendarGrid ? "Hide Month Grid" : "Show Month Grid"}
              </Button>
              <input
                ref={sheetInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => handleSheetImport(e.target.files)}
              />
              <Button variant="secondary" size="sm" icon={FileSpreadsheet} onClick={() => sheetInputRef.current?.click()}>
                Upload Sheet (.xlsx/.csv)
              </Button>
              <Button size="sm" icon={Sparkles} onClick={() => setAiModalOpen(true)}>
                Plan AI Calendar
              </Button>
            </div>
          </div>

          {showCalendarGrid && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Monthly Calendar Grid */}
            <Card className="lg:col-span-8 p-4">
              <div className="grid grid-cols-7 gap-1 mb-2 text-center text-[11px] font-semibold text-slate-400 uppercase">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                  <div key={d} className="py-1">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {calendarCells.map((cell, idx) => {
                  if (!cell.day) return <div key={`e-${idx}`} className="min-h-[86px] rounded-lg bg-slate-50/50" />;
                  const dayPosts = projectPosts.filter((p) => p.scheduledDate === cell.dateStr);
                  const isSel = selectedDate === cell.dateStr;
                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateStr)}
                      className={`min-h-[86px] p-1.5 rounded-lg border text-left transition-all flex flex-col gap-1 ${
                        isSel
                          ? "border-violet-500 bg-violet-50/40 ring-1 ring-violet-400"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-[11px] font-bold ${isSel ? "text-violet-700" : "text-slate-700"}`}>
                          {cell.day}
                        </span>
                        {dayPosts.length > 0 && (
                          <span className="text-[10px] font-semibold text-slate-400">{dayPosts.length}</span>
                        )}
                      </div>
                      <div className="space-y-1 overflow-hidden">
                        {dayPosts.slice(0, 2).map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center gap-1 px-1 py-0.5 rounded bg-slate-100 text-[10px] text-slate-700 truncate"
                          >
                            <PlatformIcon platform={p.platform} size={10} />
                            <span className="truncate">{p.topic}</span>
                          </div>
                        ))}
                        {dayPosts.length > 2 && (
                          <div className="text-[10px] text-violet-600 font-medium pl-1">+{dayPosts.length - 2} more</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* Selected Day Details */}
            <Card className="lg:col-span-4 flex flex-col">
              <CardHeader
                title={`Schedule • ${selectedDate}`}
                subtitle="Posts planned for this date"
                action={
                  <Button size="sm" icon={Plus} onClick={() => openNewPostModal(selectedDate)}>
                    Add Post
                  </Button>
                }
              />
              <div className="p-4 space-y-3 flex-1 overflow-y-auto max-h-[540px]">
                {projectPosts.filter((p) => p.scheduledDate === selectedDate).length === 0 ? (
                  <div className="text-center py-8 space-y-2">
                    <CalendarIcon className="h-7 w-7 text-slate-300 mx-auto" />
                    <div className="text-xs text-slate-500">No posts set on {selectedDate}.</div>
                    <Button variant="secondary" size="sm" icon={Plus} onClick={() => openNewPostModal(selectedDate)}>
                      Schedule Post on {selectedDate}
                    </Button>
                  </div>
                ) : (
                  projectPosts
                    .filter((p) => p.scheduledDate === selectedDate)
                    .map((p) => {
                      const st = STATUS_BADGE[p.status] || STATUS_BADGE.draft;
                      return (
                        <div key={p.id} className="p-3 rounded-lg border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <PlatformIcon platform={p.platform} size={14} />
                              <span className="text-xs font-bold text-slate-800">{p.platform}</span>
                              <span className="text-[11px] text-slate-400">{p.scheduledTime || "10:00"}</span>
                            </div>
                            <Badge color={st.color}>{st.label}</Badge>
                          </div>
                          {(p.contentType || p.postFormat) && (
                            <div className="flex flex-wrap gap-1">
                              {p.contentType && <Badge color="violet">{p.contentType}</Badge>}
                              {p.postFormat && <Badge color="blue">{p.postFormat}</Badge>}
                            </div>
                          )}
                          <div className="text-xs font-semibold text-slate-900">{p.topic}</div>
                          <p className="text-[11px] text-slate-600 line-clamp-2">{p.caption}</p>
                          {p.cta && <div className="text-[11px] font-medium text-violet-700">CTA: {p.cta}</div>}
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[10px] text-slate-400">Assignee: {p.assignee}</span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => {
                                  setEditingPost(p);
                                  setPostModalOpen(true);
                                }}
                                className="p-1 text-slate-400 hover:text-slate-700"
                                title="Edit post"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  window.confirm(`Delete post "${p.topic}"?`) &&
                                  withPostAction(p.id, () => api.deletePost(p.id), "Deleted post")
                                }
                                className="p-1 text-slate-400 hover:text-red-600"
                                title="Delete post"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
              <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs">
                <span className="text-slate-500">Calendar slots customized? Move to Step 3!</span>
                <Button variant="secondary" size="sm" icon={ArrowRight} onClick={() => setStage("posts")}>
                  Go to Step 3: Posts (Title, Desc, #Tags)
                </Button>
              </div>
            </Card>
          </div>
          )}

          {/* STEP 2 CUSTOMIZATION TABLE: Edit Dates, Platforms, Content Types, Formats & Topics before Generating Posts */}
          <Card>
            <CardHeader
              title={`Step 2: Content Calendar Plan — Customize Before Generating Posts (${projectPosts.length} Slots)`}
              subtitle="Pehle calendar ki dates, platform, format, topic aur Title/Caption/#Hashtag word limits customize karein, phir Approve karke Posts (Title, Description & #Hashtags) banayein"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" icon={Plus} onClick={() => openNewPostModal()}>
                    + Add Slot
                  </Button>
                  <Button size="sm" icon={Sparkles} onClick={() => setAiModalOpen(true)}>
                    Plan AI Calendar
                  </Button>
                  {projectPosts.length > 0 && (
                    <Button
                      size="sm"
                      variant="success"
                      icon={CheckCircle2}
                      disabled={pipelineBusy}
                      onClick={async () => {
                        if (!openedProjectId) return;
                        setPipelineBusy(true);
                        try {
                          const targetIds = projectPosts
                            .filter((p) => !p.calendarApproved)
                            .map((p) => p.id);
                          const idsToRun = targetIds.length > 0 ? targetIds : projectPosts.map((p) => p.id);
                          const res: any = await api.approveCalendarAndGenerate({
                            clientId: openedProjectId,
                            postIds: idsToRun,
                            polishCaptions: true,
                            generateImages: false,
                            titleMaxWords: aiForm.titleMaxWords,
                            captionMaxWords: aiForm.captionMaxWords,
                            hashtagCount: aiForm.hashtagCount,
                          });
                          showNotice(
                            `Calendar Approved! Generated Title, Description & #Hashtags for ${res.count} post(s). Now review & customize posts, then proceed to Step 4 (Images).`
                          );
                          await loadWorkspace();
                          setStage("posts");
                        } catch (err) {
                          showError(err);
                        } finally {
                          setPipelineBusy(false);
                        }
                      }}
                    >
                      {pipelineBusy ? "Generating Posts..." : "Approve Calendar & Generate Posts (Title, Desc, #Tags) →"}
                    </Button>
                  )}
                </div>
              }
            />

            {/* Quick Word & Hashtag Limit Strip before Step 3 */}
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center gap-4 text-xs">
              <span className="font-semibold text-slate-700">Post Copy Limits for Step 3:</span>
              <label className="flex items-center gap-1.5">
                <span className="text-slate-600">Title Max Words:</span>
                <input
                  type="number"
                  min={3}
                  max={40}
                  value={aiForm.titleMaxWords}
                  onChange={(e) => setAiForm({ ...aiForm, titleMaxWords: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-16 px-2 py-1 border border-slate-200 rounded bg-white text-slate-900 font-semibold"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span className="text-slate-600">Description Max Words:</span>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={aiForm.captionMaxWords}
                  onChange={(e) => setAiForm({ ...aiForm, captionMaxWords: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-16 px-2 py-1 border border-slate-200 rounded bg-white text-slate-900 font-semibold"
                />
              </label>
              <label className="flex items-center gap-1.5">
                <span className="text-slate-600">#Hashtags Count:</span>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={aiForm.hashtagCount}
                  onChange={(e) => setAiForm({ ...aiForm, hashtagCount: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-16 px-2 py-1 border border-slate-200 rounded bg-white text-slate-900 font-semibold"
                />
              </label>
            </div>

            <div className="p-5 overflow-x-auto">
              {projectPosts.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  Abhi koi calendar plan nahi bana hai. Upar <strong>Plan AI Calendar</strong> ya <strong>Import Calendar Sheet</strong> par click karein.
                </div>
              ) : (
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-2 pr-3">Date & Time</th>
                      <th className="py-2 pr-3">Platform</th>
                      <th className="py-2 pr-3">Content Type / Format</th>
                      <th className="py-2 pr-3 min-w-[260px]">Calendar Topic / Idea (Editable)</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {projectPosts
                      .slice()
                      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
                      .map((p) => {
                        const ed = inlineEdits[p.id] || {
                          scheduledDate: p.scheduledDate,
                          scheduledTime: p.scheduledTime || "10:00",
                          platform: p.platform,
                          contentType: p.contentType || "",
                          postFormat: p.postFormat || "",
                          carouselSlideCount: p.carouselSlideCount || 5,
                          topic: p.topic,
                        };
                        const dirty = Boolean(inlineEdits[p.id]);
                        const rowKind = getPostKind({ ...p, contentType: ed.contentType, postFormat: ed.postFormat, topic: ed.topic });
                        return (
                          <tr key={p.id} className="hover:bg-slate-50/60 align-top">
                            <td className="py-2.5 pr-3 space-y-1">
                              <input
                                type="date"
                                value={ed.scheduledDate}
                                onChange={(e) => setInlineEdits({ ...inlineEdits, [p.id]: { ...ed, scheduledDate: e.target.value } })}
                                className="px-2 py-1 border border-slate-200 rounded bg-white text-xs w-32"
                              />
                              <input
                                type="time"
                                value={ed.scheduledTime}
                                onChange={(e) => setInlineEdits({ ...inlineEdits, [p.id]: { ...ed, scheduledTime: e.target.value } })}
                                className="px-2 py-1 border border-slate-200 rounded bg-white text-xs w-32 block"
                              />
                            </td>
                            <td className="py-2.5 pr-3">
                              <select
                                value={ed.platform}
                                onChange={(e) => setInlineEdits({ ...inlineEdits, [p.id]: { ...ed, platform: e.target.value } })}
                                className="px-2 py-1.5 border border-slate-200 rounded bg-white text-xs"
                              >
                                {allPlatforms.map((pl) => (
                                  <option key={pl.name} value={pl.name}>{pl.name}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 pr-3 space-y-1">
                              <input
                                value={ed.contentType}
                                placeholder="Educational / Offer"
                                onChange={(e) => setInlineEdits({ ...inlineEdits, [p.id]: { ...ed, contentType: e.target.value } })}
                                className="px-2 py-1 border border-slate-200 rounded bg-white text-xs w-32"
                              />
                              <input
                                value={ed.postFormat}
                                placeholder="Reel / Carousel"
                                onChange={(e) => setInlineEdits({ ...inlineEdits, [p.id]: { ...ed, postFormat: e.target.value } })}
                                className="px-2 py-1 border border-slate-200 rounded bg-white text-xs w-32 block"
                              />
                              {rowKind === "carousel" && (
                                <label className="flex items-center gap-1 text-[10px] font-semibold text-sky-700 pt-0.5">
                                  <span>Slides:</span>
                                  <select
                                    value={ed.carouselSlideCount || 5}
                                    onChange={(e) =>
                                      setInlineEdits({
                                        ...inlineEdits,
                                        [p.id]: { ...ed, carouselSlideCount: Number(e.target.value) || 5 },
                                      })
                                    }
                                    className="px-1 py-0.5 border border-sky-200 rounded bg-sky-50 text-[10px] font-bold"
                                  >
                                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                      <option key={n} value={n}>{n}</option>
                                    ))}
                                  </select>
                                </label>
                              )}
                              {rowKind === "reel" && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-fuchsia-100 text-fuchsia-800 text-[10px] font-bold">
                                  <Video className="h-2.5 w-2.5" /> Video Reel
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3">
                              <textarea
                                rows={2}
                                value={ed.topic}
                                onChange={(e) => setInlineEdits({ ...inlineEdits, [p.id]: { ...ed, topic: e.target.value } })}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white text-xs font-medium text-slate-900"
                              />
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {p.calendarApproved ? (
                                <Badge color="green">Calendar Approved</Badge>
                              ) : (
                                <Badge color="amber">Plan Pending</Badge>
                              )}
                            </td>
                            <td className="py-2.5 text-right whitespace-nowrap space-x-1.5">
                              {dirty && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await withPostAction(
                                      p.id,
                                      () => api.updatePost(p.id, ed),
                                      `Saved calendar changes for ${ed.topic}`
                                    );
                                    setInlineEdits((prev) => {
                                      const copy = { ...prev };
                                      delete copy[p.id];
                                      return copy;
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded bg-violet-600 text-white font-semibold hover:bg-violet-700"
                                >
                                  Save
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  withPostAction(
                                    p.id,
                                    () =>
                                      api.approveCalendarAndGenerate({
                                        clientId: activeProject.id,
                                        postIds: [p.id],
                                        polishCaptions: true,
                                        generateImages: false,
                                        titleMaxWords: aiForm.titleMaxWords,
                                        captionMaxWords: aiForm.captionMaxWords,
                                        hashtagCount: aiForm.hashtagCount,
                                      }),
                                    `Generated Post Title, Description & #Hashtags for ${ed.topic}`
                                  )
                                }
                                className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100"
                              >
                                {busyPostId === p.id ? "..." : "Approve → Gen Post"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  window.confirm(`Delete calendar slot "${p.topic}"?`) &&
                                  withPostAction(p.id, () => api.deletePost(p.id), "Deleted calendar slot")
                                }
                                className="p-1 text-slate-400 hover:text-red-600"
                                title="Delete slot"
                              >
                                <Trash2 className="h-3.5 w-3.5 inline" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* STEP 3: POSTS (TITLE, DESCRIPTION & #HASHTAGS) */}
      {stage === "posts" && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title={`Step 3: Posts Copy — Title, Description & #Hashtags (${projectPosts.length})`}
              subtitle="Yahan har calendar item ka Title, Description aur #Hashtags alag-alag clearly dikhta hai. Edit ya regenerate karne ke baad Step 4 me Images banayein."
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {projectPosts.length > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Sparkles}
                      disabled={pipelineBusy}
                      onClick={async () => {
                        if (!openedProjectId) return;
                        setPipelineBusy(true);
                        try {
                          const ids = projectPosts.map((p) => p.id);
                          const res: any = await api.approveCalendarAndGenerate({
                            clientId: openedProjectId,
                            postIds: ids,
                            polishCaptions: true,
                            generateImages: false,
                            titleMaxWords: aiForm.titleMaxWords,
                            captionMaxWords: aiForm.captionMaxWords,
                            hashtagCount: aiForm.hashtagCount,
                          });
                          showNotice(`Generated/Updated Title, Description & #Hashtags for ${res.count} post(s)!`);
                          await loadWorkspace();
                        } catch (err) {
                          showError(err);
                        } finally {
                          setPipelineBusy(false);
                        }
                      }}
                    >
                      {pipelineBusy ? "Generating..." : "Regenerate All Posts Copy"}
                    </Button>
                  )}
                  <Button size="sm" icon={ArrowRight} onClick={() => setStage("images")}>
                    Next: Step 4 — Generate & Customize Images →
                  </Button>
                </div>
              }
            />
            <div className="p-5">
              {projectPosts.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  Pehle Step 2 me Content Calendar plan banayein ya approve karein.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {projectPosts.map((p) => {
                    const { description, hashtags, descWords } = splitDescriptionAndHashtags(p.caption);
                    const titleWords = String(p.topic || "").trim().split(/\s+/).filter(Boolean).length;
                    const st = STATUS_BADGE[p.status] || STATUS_BADGE.draft;
                    const postKind = getPostKind(p);
                    const slideItems: any[] = Array.isArray(p.carouselSlideItems) ? p.carouselSlideItems : [];
                    return (
                      <div key={p.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col shadow-xs">
                        <div
                          className="h-1.5"
                          style={{ background: `linear-gradient(90deg, ${activeProject.color || "#2563eb"}, ${activeProject.secondaryColor || "#0f172a"})` }}
                        />
                        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlatformIcon platform={p.platform} size={14} />
                            <span className="text-xs font-bold text-slate-900">{p.platform}</span>
                            {postKind === "reel" && <Badge color="red">Reel Video</Badge>}
                            {postKind === "carousel" && <Badge color="blue">Carousel ({p.carouselSlideCount || 5} Slides)</Badge>}
                            <span className="text-[11px] text-slate-400">• {p.scheduledDate} {p.scheduledTime}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {p.calendarApproved ? <Badge color="green">Calendar Approved</Badge> : <Badge color="amber">Plan Pending</Badge>}
                            <Badge color={st.color}>{st.label}</Badge>
                          </div>
                        </div>

                        <div className="p-4 space-y-3 flex-1 text-xs">
                          {/* TITLE */}
                          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Post Title</span>
                              <span className="text-[10px] font-mono text-slate-500">{titleWords} words</span>
                            </div>
                            <div className="text-sm font-bold text-slate-900">{p.topic}</div>
                          </div>

                          {/* CAROUSEL SLIDE COUNT + SLIDE BREAKDOWN */}
                          {postKind === "carousel" && (
                            <div className="rounded-lg bg-sky-50/70 border border-sky-200 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-800">
                                  Carousel Slides ({slideItems.length || p.carouselSlideCount || 5})
                                </span>
                                <label className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-900">
                                  <span>Kitne Slides?</span>
                                  <select
                                    value={p.carouselSlideCount || 5}
                                    onChange={(e) => {
                                      const count = Number(e.target.value) || 5;
                                      withPostAction(p.id, () => api.updatePost(p.id, { carouselSlideCount: count }), `Set ${count} slides for Carousel`);
                                    }}
                                    className="px-1.5 py-0.5 border border-sky-300 rounded bg-white text-sky-800 font-bold"
                                  >
                                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                      <option key={n} value={n}>{n} Slides</option>
                                    ))}
                                  </select>
                                </label>
                              </div>
                              {slideItems.length > 0 ? (
                                <div className="space-y-1 max-h-40 overflow-y-auto">
                                  {slideItems.map((sl: any) => (
                                    <div key={sl.slideNumber} className="rounded bg-white border border-sky-100 px-2 py-1 text-[11px]">
                                      <strong className="text-sky-700">Slide {sl.slideNumber}:</strong> {sl.headline}{" "}
                                      {sl.body && <span className="text-slate-600">— {sl.body}</span>}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-[11px] text-sky-700">
                                  Slide count select karke <strong>Regenerate All Posts Copy</strong> ya <strong>Regen Desc/#Tags</strong> click karein — exact {p.carouselSlideCount || 5} slides banengi.
                                </div>
                              )}
                            </div>
                          )}

                          {/* REEL SPOKEN SCRIPT PREVIEW */}
                          {postKind === "reel" && p.script && (
                            <div className="rounded-lg bg-fuchsia-50/60 border border-fuchsia-200 p-2.5 space-y-1">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-800">
                                Reel Video Script & Hook (Step 4 me Create Video)
                              </div>
                              <div className="text-[11px] text-slate-700 whitespace-pre-line max-h-28 overflow-y-auto">{p.script}</div>
                            </div>
                          )}

                          {/* DESCRIPTION */}
                          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Description</span>
                              <span className="text-[10px] font-mono text-slate-500">{descWords} words</span>
                            </div>
                            <div className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                              {description || "No description yet — click Regenerate Post Copy."}
                            </div>
                          </div>

                          {/* #HASHTAGS */}
                          <div className="rounded-lg bg-violet-50/50 border border-violet-200 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-violet-700">#Hashtags</span>
                              <span className="text-[10px] font-mono text-violet-700">{hashtags.length} tags</span>
                            </div>
                            {hashtags.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {hashtags.map((tag, i) => (
                                  <span key={`${tag}-${i}`} className="px-2 py-0.5 rounded-full bg-white border border-violet-200 text-[11px] font-medium text-violet-700">
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-400">No hashtags yet</div>
                            )}
                          </div>

                          {p.cta && (
                            <div className="text-[11px] font-semibold" style={{ color: activeProject.color || "#2563eb" }}>
                              CTA: {p.cta}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => withPostAction(p.id, () => api.regeneratePost(p.id, "hook"), `Regenerated title for ${p.topic}`)}
                                className="text-[11px] font-semibold text-violet-600 hover:underline"
                              >
                                Regen Title
                              </button>
                              <button
                                type="button"
                                onClick={() => withPostAction(p.id, () => api.regeneratePost(p.id, "caption"), `Regenerated description & hashtags`)}
                                className="text-[11px] font-semibold text-violet-600 hover:underline"
                              >
                                Regen Desc/#Tags
                              </button>
                              <button
                                type="button"
                                onClick={() => { setEditingPost(p); setPostModalOpen(true); }}
                                className="text-[11px] font-semibold text-slate-600 hover:underline"
                              >
                                Edit Manually
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setStage("images")}
                              className="text-[11px] font-bold text-indigo-700 hover:underline inline-flex items-center gap-1"
                            >
                              Step 4: Create Image <ArrowRight className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* STEP 4: MEDIA STUDIO (SINGLE IMAGES, MULTI-SLIDE CAROUSELS & REEL VIDEO STUDIO) */}
      {stage === "images" && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              title={`Step 4: Media Studio — Images, Carousels & Reel Videos (${projectPosts.filter((p) => Boolean(p.mediaUrl) || (p.carouselSlideItems || []).some((s: any) => Boolean(s.mediaUrl))).length}/${projectPosts.length} Ready)`}
              subtitle={`Reel slots ke liye Video Studio khulta hai, Carousel slots me aap Slides count choose karke sabhi slides ke images banate hain, aur regular posts ke liye Do's/Don'ts + Same-Image Edit milta hai.`}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  {projectPosts.some((p) => getPostKind(p) !== "reel" && !p.mediaUrl) && (
                    <Button
                      size="sm"
                      variant="success"
                      icon={Sparkles}
                      disabled={pipelineBusy}
                      onClick={() => {
                        setBatchImageGuidance({
                          imageStyle: activeProject.imageStylePreference || "",
                          imageDos: activeProject.imageDos || "",
                          imageDonts: activeProject.imageDonts || "",
                          logoVariant: "auto",
                        });
                        setBatchImageModalOpen(true);
                      }}
                    >
                      {pipelineBusy ? "Generating..." : "Generate Missing Static & Carousel Images"}
                    </Button>
                  )}
                  <Button size="sm" icon={ArrowRight} onClick={() => setStage("review")}>
                    Next: Step 5 — Review & Publish →
                  </Button>
                </div>
              }
            />

            {/* Brand Logo Variants & Guidelines Preview Bar */}
            <div className="mx-5 mt-4 p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-3 min-w-0">
                {(activeProject.logos || []).length > 0 ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeProject.logos.map((lg: any) => (
                      <div
                        key={lg.id}
                        title={`${lg.label || variantLabel(lg.variant)}`}
                        className="h-9 w-9 rounded-lg border border-slate-200 bg-white p-0.5 flex items-center justify-center overflow-hidden"
                      >
                        <img src={withAuthToken(lg.url)} alt={lg.label} className="max-h-full max-w-full object-contain" />
                      </div>
                    ))}
                  </div>
                ) : activeProject.logoUrl ? (
                  <img
                    src={withAuthToken(activeProject.logoUrl)}
                    alt={activeProject.name}
                    className="h-10 w-10 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                  />
                ) : (
                  <div
                    className="h-10 w-10 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                    style={{ background: `linear-gradient(135deg, ${activeProject.secondaryColor || "#0f172a"}, ${activeProject.color || "#2563eb"})` }}
                  >
                    {activeProject.logo}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-bold text-slate-900">
                    {(activeProject.logos || []).length > 0
                      ? `✓ ${activeProject.logos.length} Brand Logo Variant(s) Ready (${activeProject.logos.map((l: any) => l.label || variantLabel(l.variant)).join(", ")})`
                      : activeProject.logoUrl
                        ? "✓ Uploaded Brand Logo automatically PNG images me embed hoga"
                        : "⚠ Step 1 me kam se kam 1 Logo upload karein taaki PNG images me logo automatically lag sake"}
                  </div>
                  <div className="text-[11px] text-slate-600 truncate max-w-2xl">
                    Guidelines: {activeProject.guidelines || "Add brand guidelines in Step 1 for stricter style alignment."}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="h-5 w-5 rounded border border-slate-300" style={{ backgroundColor: activeProject.color || "#2563eb" }} title="Primary Color" />
                <span className="h-5 w-5 rounded border border-slate-300" style={{ backgroundColor: activeProject.secondaryColor || "#0f172a" }} title="Secondary Color" />
              </div>
            </div>

            <div className="p-5 space-y-4">
              {projectPosts.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  Pehle Step 2 (Calendar) & Step 3 (Posts) complete karein.
                </div>
              ) : (
                projectPosts.map((p) => {
                  const postKind = getPostKind(p);
                  const isBusy = busyPostId === p.id;
                  if (postKind === "reel") {
                    return (
                      <ReelVideoStudio
                        key={p.id}
                        post={p}
                        project={activeProject}
                        isBusy={isBusy}
                        onRunAction={(fn, msg) => withPostAction(p.id, fn, msg)}
                        onError={showError}
                      />
                    );
                  }
                  if (postKind === "carousel") {
                    return (
                      <CarouselSlideStudio
                        key={p.id}
                        post={p}
                        project={activeProject}
                        isBusy={isBusy}
                        onRunAction={(fn, msg) => withPostAction(p.id, fn, msg)}
                        onOpenPopupModal={setImagePromptPost}
                      />
                    );
                  }
                  const { description, hashtags } = splitDescriptionAndHashtags(p.caption);
                  const pState = extraImagePrompts[p.id] || {
                    base: p.imagePrompt || `Branded ${p.platform} poster for ${activeProject.name}: ${p.topic}`,
                    extra: "",
                  };
                  const gState = postImageGuidance[p.id] || {
                    imageStyle: p.imageStyle || activeProject.imageStylePreference || "",
                    imageDos: p.imageDos || activeProject.imageDos || "",
                    imageDonts: p.imageDonts || activeProject.imageDonts || "",
                    logoVariant: p.logoVariantUsed || "auto",
                    editPrompt: "",
                  };
                  const updateG = (patch: Partial<typeof gState>) =>
                    setPostImageGuidance({ ...postImageGuidance, [p.id]: { ...gState, ...patch } });
                  const logosList: any[] = activeProject.logos || [];
                  return (
                    <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start shadow-xs">
                      {/* Left: Image Preview + View Full Size */}
                      <div className="md:col-span-4 space-y-2">
                        {p.mediaUrl ? (
                          <div
                            onClick={() =>
                              openImageLightbox({
                                url: withAuthToken(p.mediaUrl),
                                title: p.topic,
                                subtitle: `${activeProject.name} • ${p.platform} (${p.scheduledDate})`,
                              })
                            }
                            className="aspect-square rounded-xl bg-slate-100 relative overflow-hidden border border-slate-200 group cursor-pointer"
                          >
                            <img src={withAuthToken(p.mediaUrl)} alt={p.topic} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                            <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/45 flex items-center justify-center">
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-slate-900 text-xs font-bold shadow">
                                <Maximize2 className="h-3.5 w-3.5" /> View Full Size
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div
                            className="aspect-square rounded-xl flex flex-col items-center justify-center p-4 text-center text-white border border-slate-200"
                            style={{ background: `linear-gradient(135deg, ${activeProject.secondaryColor || "#0f172a"}, ${activeProject.color || "#2563eb"})` }}
                          >
                            <ImageIcon className="h-8 w-8 opacity-75 mb-2" />
                            <div className="text-xs font-bold uppercase opacity-75">{p.platform} Creative</div>
                            <div className="text-sm font-bold mt-1 line-clamp-3">{p.topic}</div>
                            <div className="text-[11px] opacity-80 mt-2">Right side par Style, Do's/Don'ts set karke Generate karein</div>
                          </div>
                        )}
                        {p.mediaUrl && (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={Eye}
                            className="w-full justify-center"
                            onClick={() =>
                              openImageLightbox({
                                url: withAuthToken(p.mediaUrl),
                                title: p.topic,
                                subtitle: `${activeProject.name} • ${p.platform} (${p.scheduledDate})`,
                              })
                            }
                          >
                            Open Full Size Image
                          </Button>
                        )}
                        {p.logoVariantUsed && (
                          <div className="text-[11px] text-center font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded-lg px-2 py-1">
                            Logo Used: {variantLabel(p.logoVariantUsed)}
                          </div>
                        )}
                      </div>

                      {/* Right: Pre-Generation Style, Do's/Don'ts + Prompt + Same Image Edit */}
                      <div className="md:col-span-8 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <PlatformIcon platform={p.platform} size={14} />
                            <span className="text-sm font-bold text-slate-900">{p.topic}</span>
                          </div>
                          <span className="text-[11px] text-slate-400">{p.scheduledDate} {p.scheduledTime}</span>
                        </div>

                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1">
                          <div className="text-slate-700 line-clamp-2">{description}</div>
                          {hashtags.length > 0 && (
                            <div className="text-[11px] text-violet-700 font-medium">{hashtags.join(" ")}</div>
                          )}
                        </div>

                        {/* Same Image Edit Box (after image exists) */}
                        {p.mediaUrl && (
                          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
                            <div className="font-bold text-indigo-900 flex items-center gap-1.5">
                              <Pencil className="h-3.5 w-3.5 text-indigo-600" />
                              Edit This Same Image (Prompt dalke isi image me change karein)
                            </div>
                            <textarea
                              rows={2}
                              value={gState.editPrompt}
                              onChange={(e) => updateG({ editPrompt: e.target.value })}
                              placeholder="e.g. Background ko deep navy blue kar do, text bold orange me dikhao, right side soft spotlight add karo..."
                              className="w-full px-3 py-2 border border-indigo-200 bg-white rounded-lg text-xs"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                size="sm"
                                icon={Pencil}
                                disabled={isBusy || gState.editPrompt.trim().length < 3}
                                onClick={() =>
                                  withPostAction(
                                    p.id,
                                    () =>
                                      api.editPostImage(p.id, {
                                        editPrompt: gState.editPrompt.trim(),
                                        imageDos: gState.imageDos,
                                        imageDonts: gState.imageDonts,
                                        logoVariant: gState.logoVariant,
                                      }),
                                    `Edited same image with prompt for ${p.topic}`
                                  )
                                }
                              >
                                {isBusy ? "Editing Image..." : "Apply Edit on Same Image"}
                              </Button>
                              <span className="text-[11px] text-indigo-700">
                                Existing design same rahega, sirf aapka prompt change apply hoga.
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Pre-Generation Controls: Type, Do's, Don'ts, Logo Choice */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Kis Tarah Ki Image Banani Hai? (Style)
                            </label>
                            <input
                              value={gState.imageStyle}
                              onChange={(e) => updateG({ imageStyle: e.target.value })}
                              placeholder="e.g. Product showcase, Minimal typography, 3D tech..."
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Logo Variant Selection
                            </label>
                            <select
                              value={gState.logoVariant}
                              onChange={(e) => updateG({ logoVariant: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                            >
                              <option value="auto">Auto (Post ke hisab se best logo set kare)</option>
                              {logosList.map((l: any) => (
                                <option key={l.id} value={l.variant}>
                                  {l.label || variantLabel(l.variant)} ({l.fileName})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-emerald-700 mb-1">
                              Do's (Kaise Banaye / Kya Include Karein)
                            </label>
                            <input
                              value={gState.imageDos}
                              onChange={(e) => updateG({ imageDos: e.target.value })}
                              placeholder="e.g. Clean focus, readable headline, brand colors"
                              className="w-full px-2.5 py-1.5 border border-emerald-200 bg-emerald-50/30 rounded-lg text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-rose-700 mb-1">
                              Don'ts (Kaise NAHI Banaye / Avoid)
                            </label>
                            <input
                              value={gState.imageDonts}
                              onChange={(e) => updateG({ imageDonts: e.target.value })}
                              placeholder="e.g. No cluttered text, no watermark, no tiny fonts"
                              className="w-full px-2.5 py-1.5 border border-rose-200 bg-rose-50/30 rounded-lg text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Image Prompt (Visual Scene + Text Layout)
                          </label>
                          <textarea
                            rows={2}
                            value={pState.base}
                            onChange={(e) =>
                              setExtraImagePrompts({
                                ...extraImagePrompts,
                                [p.id]: { ...pState, base: e.target.value },
                              })
                            }
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-violet-700 mb-1">
                            Extra Custom Prompt (Alag se koi object, background ya styling instruction add karein)
                          </label>
                          <textarea
                            rows={2}
                            value={pState.extra}
                            onChange={(e) =>
                              setExtraImagePrompts({
                                ...extraImagePrompts,
                                [p.id]: { ...pState, extra: e.target.value },
                              })
                            }
                            placeholder="e.g. Dark industrial steel aesthetic, subtle orange spark light, clean product close-up on right..."
                            className="w-full px-3 py-2 border border-violet-200 bg-violet-50/30 rounded-lg text-xs"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            size="sm"
                            icon={Sparkles}
                            disabled={isBusy}
                            onClick={() =>
                              withPostAction(
                                p.id,
                                () =>
                                  api.generateChatGPTImage(p.id, pState.base, pState.extra, {
                                    imageStyle: gState.imageStyle,
                                    imageDos: gState.imageDos,
                                    imageDonts: gState.imageDonts,
                                    logoVariant: gState.logoVariant,
                                  }),
                                p.mediaUrl ? `Regenerated new image with logo for ${p.topic}` : `Generated image with logo for ${p.topic}`
                              )
                            }
                          >
                            {isBusy ? "Generating Image..." : p.mediaUrl ? "Regenerate New Image" : "Generate Branded Image"}
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setImagePromptPost(p)}
                          >
                            Full Edit / Studio Modal
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          {/* Batch Pre-Generation Modal: Ask Style, Do's & Don'ts before creating images */}
          {batchImageModalOpen && (
            <div className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
              <Card className="w-full max-w-lg p-5 space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Before Creating Images: Style, Do's & Don'ts
                    </h3>
                    <p className="text-xs text-slate-500">
                      Batayein kis tarah ki image banani hai, kya include karein (Do's) aur kya avoid karein (Don'ts).
                    </p>
                  </div>
                  <button type="button" onClick={() => setBatchImageModalOpen(false)}>
                    <X className="h-4 w-4 text-slate-400" />
                  </button>
                </div>
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kis Tarah Ki Image Banani Hai? (Visual Style / Format)
                    </label>
                    <div className="flex flex-wrap gap-1.5 mb-1.5">
                      {["Product Showcase", "Minimal Typography", "Realistic Lifestyle", "Modern 3D Graphic", "Offer Banner"].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setBatchImageGuidance({ ...batchImageGuidance, imageStyle: chip })}
                          className={`px-2 py-0.5 rounded-full border text-[11px] ${
                            batchImageGuidance.imageStyle === chip
                              ? "bg-violet-600 text-white border-violet-600"
                              : "bg-white text-slate-600 border-slate-200"
                          }`}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                    <input
                      value={batchImageGuidance.imageStyle}
                      onChange={(e) => setBatchImageGuidance({ ...batchImageGuidance, imageStyle: e.target.value })}
                      placeholder="e.g. Clean luxury product showcase with modern studio lighting..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-emerald-700 mb-1">
                      Do's — Kaise Banaye (Kya zaroor dikhe)
                    </label>
                    <textarea
                      rows={2}
                      value={batchImageGuidance.imageDos}
                      onChange={(e) => setBatchImageGuidance({ ...batchImageGuidance, imageDos: e.target.value })}
                      placeholder="e.g. High-contrast readable headline, clean center composition, brand color accents..."
                      className="w-full px-3 py-2 border border-emerald-200 bg-emerald-50/30 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-rose-700 mb-1">
                      Don'ts — Kaise NAHI Banaye (Strictly avoid)
                    </label>
                    <textarea
                      rows={2}
                      value={batchImageGuidance.imageDonts}
                      onChange={(e) => setBatchImageGuidance({ ...batchImageGuidance, imageDonts: e.target.value })}
                      placeholder="e.g. No cluttered text, no weird faces/hands, no off-brand neon colors, no watermarks..."
                      className="w-full px-3 py-2 border border-rose-200 bg-rose-50/30 rounded-lg"
                    />
                  </div>
                  {(activeProject.logos || []).length > 0 && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Brand Logo Rule
                      </label>
                      <select
                        value={batchImageGuidance.logoVariant}
                        onChange={(e) => setBatchImageGuidance({ ...batchImageGuidance, logoVariant: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="auto">Auto — Har post ke backdrop ke hisab se best logo set kare</option>
                        {activeProject.logos.map((l: any) => (
                          <option key={l.id} value={l.variant}>
                            {l.label || variantLabel(l.variant)} ({l.fileName})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setBatchImageModalOpen(false)}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <Button
                    size="sm"
                    variant="success"
                    icon={Sparkles}
                    disabled={pipelineBusy}
                    onClick={async () => {
                      if (!openedProjectId) return;
                      setBatchImageModalOpen(false);
                      setPipelineBusy(true);
                      try {
                        const targetIds = projectPosts
                          .filter((p) => getPostKind(p) !== "reel" && !p.mediaUrl)
                          .map((p) => p.id);
                        if (targetIds.length === 0) {
                          showNotice("Saari Static / Carousel images pehle se ready hain (Reel posts ke liye Create Video Studio use karein).");
                          return;
                        }
                        const res: any = await api.approveCalendarAndGenerate({
                          clientId: openedProjectId,
                          postIds: targetIds,
                          polishCaptions: false,
                          generateImages: true,
                          imageStyle: batchImageGuidance.imageStyle,
                          imageDos: batchImageGuidance.imageDos,
                          imageDonts: batchImageGuidance.imageDonts,
                          logoVariant: batchImageGuidance.logoVariant,
                        });
                        const skippedNote =
                          Array.isArray(res.skippedReels) && res.skippedReels.length > 0
                            ? ` (${res.skippedReels.length} Reel post skipped — use Create Video below)`
                            : "";
                        showNotice(`Generated ${res.count} branded visual(s) with Style, Do's/Don'ts & Smart Logo!${skippedNote}`);
                        await loadWorkspace();
                      } catch (err) {
                        showError(err);
                      } finally {
                        setPipelineBusy(false);
                      }
                    }}
                  >
                    Generate Missing Images Now
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* STAGE 2: CREATE & BRAND BRAIN */}
      {stage === "create" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Folder Picker & Uploader */}
          <Card className="lg:col-span-4 p-4 space-y-4">
            <div>
              <div className="text-sm font-bold text-slate-900">Brand Brain & Client Docs</div>
              <div className="text-xs text-slate-500">Upload .docx, .xlsx, .csv, .pdf, .txt & creative images/videos</div>
            </div>

            <div className="p-3 rounded-xl border border-dashed border-violet-300 bg-violet-50/40 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-violet-700">
                Upload to {activeProject.name}
              </div>
              <select
                value={uploadingFolder}
                onChange={(e) => setUploadingFolder(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                {clientBrainFolders.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".docx,.xlsx,.xls,.csv,.txt,.md,.pdf,.png,.jpg,.jpeg,.webp,.gif,.mp4,.mov"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
              />
              <Button className="w-full justify-center" size="sm" icon={Upload} onClick={() => fileInputRef.current?.click()}>
                {uploading ? "Uploading..." : "Upload Files (.docx, .xlsx, Media)"}
              </Button>
            </div>

            <div className="space-y-1">
              {clientBrainFolders.map((folder) => {
                const fCount = brainFiles.filter((f) => f.folder === folder).length + brainDocs.filter((d) => d.folder === folder).length;
                const active = activeFolder === folder;
                return (
                  <button
                    key={folder}
                    onClick={() => {
                      setActiveFolder(folder);
                      setUploadingFolder(folder);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                      active ? "bg-violet-50 text-violet-700 border border-violet-200" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Folder className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{folder}</span>
                    </span>
                    <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200">
                      {fCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Right: Multi-Logo Dropzone + Uploaded Files & Post Creative Composer */}
          <div className="lg:col-span-8 space-y-5">
            <Card className="p-4">
              <LogoDropzone
                clientId={openedProjectId}
                existingLogos={activeProject.logos || []}
                onUpdated={loadWorkspace}
                maxLogos={5}
                title="Brand Logos (Drag & Drop — Max 5 Variants: Transparent, Color, White, Dark, Icon)"
              />
            </Card>
            <Card>
              <CardHeader
                title={`${activeFolder} — Brand Files & Notes`}
                subtitle="Saved brand files, guidelines & rules automatically shape every Calendar, Post, and Image"
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Sparkles}
                      onClick={() => setImportAiOpen(true)}
                    >
                      Import from AI (Optional)
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Plus}
                      onClick={() => {
                        setEditingDoc(null);
                        setDocForm({ folder: activeFolder, title: "", summary: "", content: "" });
                        setDocModalOpen(true);
                      }}
                    >
                      Add Note
                    </Button>
                  </div>
                }
              />
              <div className="p-4 space-y-3">
                {folderFilteredFiles.length === 0 && folderFilteredDocs.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-500">
                    No files uploaded in <strong>{activeFolder}</strong> yet. Upload on the left or add a note.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {folderFilteredFiles.map((file: any) => {
                      const Icon = getFileIcon(file.mimeType, file.originalName);
                      const isImage = file.mimeType?.startsWith("image/");
                      return (
                        <div key={file.id} className="p-3 rounded-lg border border-slate-200 flex items-start gap-3">
                          {isImage ? (
                            <img
                              src={withAuthToken(file.viewUrl || file.url)}
                              alt={file.originalName}
                              className="h-12 w-12 rounded-md object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                              <Icon className="h-5 w-5" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-semibold text-slate-800 truncate">{file.originalName}</div>
                            <div className="text-[10px] text-slate-500">
                              {formatBytes(file.sizeBytes ?? file.size)} • {file.extractedText ? "Text indexed" : "Stored"}
                            </div>
                            <div className="flex items-center gap-2 mt-2">
                              <button
                                onClick={() => setPreviewFile(file)}
                                className="text-[11px] font-medium text-violet-600 hover:underline inline-flex items-center gap-1"
                              >
                                <Eye className="h-3 w-3" /> View
                              </button>
                              <a
                                href={withAuthToken(file.downloadUrl || file.viewUrl || file.url)}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] font-medium text-slate-600 hover:underline inline-flex items-center gap-1"
                              >
                                <ExternalLink className="h-3 w-3" /> Open
                              </a>
                              {isImage && isAdmin && (
                                <button
                                  onClick={async () => {
                                    await api.updateClient(openedProjectId!, {
                                      ...activeProject,
                                      logoUrl: file.viewUrl || file.url,
                                    });
                                    showNotice(`Applied "${file.originalName}" as ${activeProject.name}'s Official Brand Logo!`);
                                    await loadWorkspace();
                                  }}
                                  className="text-[11px] font-semibold text-emerald-700 hover:underline"
                                >
                                  Set as Logo
                                </button>
                              )}
                              <button
                                onClick={() => handleDeleteBrainFile(file.id)}
                                className="text-[11px] font-medium text-red-600 hover:underline ml-auto"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {folderFilteredDocs.map((doc: any) => (
                      <div key={doc.id} className="p-3 rounded-lg border border-slate-200 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="text-xs font-semibold text-slate-900">{doc.title}</div>
                            <div className="flex items-center gap-1.5">
                              <Badge color={doc.status === "verified" || doc.status === "active" ? "green" : doc.status === "archived" ? "slate" : "amber"}>
                                {doc.status || "verified"} v{doc.version || 1}
                              </Badge>
                              {doc.status !== "verified" && doc.status !== "active" && (
                                <button
                                  onClick={async () => {
                                    await api.verifyBrainDoc(openedProjectId!, doc.id, "verified");
                                    const brain = await api.getClientBrain(openedProjectId!);
                                    setBrainDocs(brain.docs || []);
                                    showNotice(`Verified fact "${doc.title}"`);
                                  }}
                                  className="text-[10px] font-semibold text-emerald-700 hover:underline"
                                >
                                  Verify Fact
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setPreviewDoc(doc)}
                              className="p-1 text-slate-400 hover:text-violet-600"
                              title="Read note"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setEditingDoc(doc);
                                setDocForm({ folder: doc.folder, title: doc.title, summary: doc.summary || "", content: doc.content || "" });
                                setDocModalOpen(true);
                              }}
                              className="p-1 text-slate-400 hover:text-slate-700"
                              title="Edit note"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteBrainDoc(doc.id)}
                              className="p-1 text-slate-400 hover:text-red-600"
                              title="Delete note"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-600 line-clamp-2">{doc.summary || doc.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Optional AI Brand Q&A Toggle */}
                <div className="mt-4 pt-4 border-t border-slate-100 space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowBrandQa((v) => !v)}
                    className="text-xs font-semibold text-violet-700 hover:underline inline-flex items-center gap-1.5"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    {showBrandQa ? "▾ Hide Ask AI about Brand Data" : "▸ Ask AI about uploaded Brand Data (Optional)"}
                  </button>
                  {showBrandQa && (
                    <div className="space-y-2 pt-1">
                      <div className="flex gap-2">
                        <input
                          value={kbQuestion}
                          onChange={(e) => setKbQuestion(e.target.value)}
                          placeholder={`Ask anything about ${activeProject.name} brand, USPs, or files...`}
                          className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                        />
                        <Button
                          size="sm"
                          icon={Search}
                          onClick={async () => {
                            if (!kbQuestion.trim() || !openedProjectId) return;
                            setKbLoading(true);
                            try {
                              const res = await api.askKnowledge(openedProjectId, kbQuestion);
                              setKbResult(res);
                            } catch (e) {
                              showError(e);
                            } finally {
                              setKbLoading(false);
                            }
                          }}
                        >
                          {kbLoading ? "Asking..." : "Ask"}
                        </Button>
                      </div>
                      {kbResult && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                          <div className="whitespace-pre-wrap text-slate-800">{kbResult.answer}</div>
                          {(kbResult.gaps || []).length > 0 && (
                            <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                              <strong>Missing Info:</strong> {kbResult.gaps.join(" • ")}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 font-medium">
                  Step 1 ready? Upload Logo, Colors & Files ho gaye hon to Step 2 me Content Calendar banayein!
                </span>
                <Button size="sm" icon={ArrowRight} onClick={() => setStage("calendar")}>
                  Next: Step 2 — Content Calendar →
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* STAGE 3: REVIEW & APPROVALS */}
      {stage === "review" && (
        <Card>
          <CardHeader
            title={`Review & Approvals Queue (${reviewQueuePosts.length})`}
            subtitle="Run Claude QC, send approval emails, or let Grok approve & publish/schedule automatically"
            action={
              <Button variant="secondary" size="sm" icon={ArrowRight} onClick={() => setStage("publish")}>
                Go to Publish Queues
              </Button>
            }
          />
          <div className="p-5 space-y-4">
            {reviewQueuePosts.length === 0 ? (
              <div className="text-center py-10 space-y-2">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                <div className="text-sm font-semibold text-slate-800">No posts waiting in review</div>
                <p className="text-xs text-slate-500">Check Content Calendar or Publish Queues for scheduled/live posts.</p>
              </div>
            ) : (
              reviewQueuePosts.map((p) => {
                const st = STATUS_BADGE[p.status] || STATUS_BADGE.draft;
                const isBusy = busyPostId === p.id;
                return (
                  <div key={p.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3 flex-1 min-w-[260px]">
                        {p.mediaUrl && (
                          p.mediaType === "video" || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(p.mediaUrl) ? (
                            <video
                              src={withAuthToken(p.mediaUrl)}
                              controls
                              muted
                              playsInline
                              className="h-20 w-20 rounded-lg object-cover bg-black border border-slate-200 shrink-0"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                openImageLightbox({
                                  url: withAuthToken(p.mediaUrl),
                                  title: p.topic,
                                  subtitle: `${activeProject.name} • ${p.platform}`,
                                })
                              }
                              className="relative h-20 w-20 rounded-lg overflow-hidden border border-slate-200 shrink-0 group"
                              title="View Full Image"
                            >
                              <img src={withAuthToken(p.mediaUrl)} alt={p.topic} className="h-full w-full object-cover" />
                              <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                                <Maximize2 className="h-4 w-4" />
                              </span>
                            </button>
                          )
                        )}
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <PlatformIcon platform={p.platform} size={14} />
                            <span className="text-sm font-bold text-slate-900">{p.topic}</span>
                            {getPostKind(p) === "reel" && <Badge color="red">Reel Video</Badge>}
                            {getPostKind(p) === "carousel" && <Badge color="blue">Carousel ({p.carouselSlideCount || 5} slides)</Badge>}
                            <Badge color={st.color}>{st.label}</Badge>
                            {p.aiScore > 0 && <Badge color="violet">QC {p.aiScore}/100</Badge>}
                          </div>
                          <p className="text-xs text-slate-700 whitespace-pre-line">{p.caption}</p>
                          <div className="text-[11px] text-slate-400">
                            Target Schedule: {p.scheduledDate} {p.scheduledTime || "10:00"} ({p.timezone || "Asia/Kolkata"}) • Assignee: {p.assignee}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Bot}
                          onClick={() => withPostAction(p.id, () => api.runClaudeReview(p.id), "Claude QC review completed")}
                        >
                          {isBusy ? "..." : "Claude Review"}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={ImageIcon}
                          onClick={() => setImagePromptPost(p)}
                        >
                          {p.mediaUrl ? "Prompt / Regen Image" : "Prompt & Image"}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={Mail}
                          onClick={() =>
                            withPostAction(p.id, () => api.sendReminder(p.id), "Sent approval email reminder")
                          }
                        >
                          Email Approval
                        </Button>
                        <Button
                          variant="success"
                          size="sm"
                          icon={Sparkles}
                          onClick={() =>
                            withPostAction(
                              p.id,
                              () => api.grokApprovePost(p.id),
                              "Grok approved post — scheduled or published immediately"
                            )
                          }
                        >
                          Grok Approve & Schedule
                        </Button>
                        <Button
                          size="sm"
                          icon={CheckCircle2}
                          onClick={() =>
                            withPostAction(p.id, () => api.approvePost(p.id, { stage: "client" }), "Approved & scheduled")
                          }
                        >
                          Manual Approve
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          icon={XCircle}
                          onClick={() => {
                            const notes = window.prompt("Enter revision notes for this post:", "Please tighten hook & CTA");
                            if (notes !== null) {
                              withPostAction(
                                p.id,
                                () => api.requestChanges(p.id, { stage: "client", comment: notes }),
                                "Sent back for revision"
                              );
                            }
                          }}
                        >
                          Revise
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      )}

      {/* STAGE 4: PUBLISH & CHANNELS (Separate FB / IG / LI Queues + Logs) */}
      {stage === "publish" && (
        <div className="space-y-5">
          {/* Platform Channel Filter & Actions */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {PLATFORM_TABS.map((pl) => {
                  const count =
                    pl === "All"
                      ? projectPosts.filter((p) => ["scheduled", "published", "failed"].includes(p.status)).length
                      : projectPosts.filter((p) => p.platform === pl && ["scheduled", "published", "failed"].includes(p.status)).length;
                  const active = channelTab === pl;
                  return (
                    <button
                      key={pl}
                      onClick={() => setChannelTab(pl)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        active
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {pl !== "All" && <PlatformIcon platform={pl} size={11} />}
                      <span>{pl}</span>
                      <span className="opacity-75">({count})</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Link2}
                      onClick={() => {
                        setAccountForm({
                          platform: channelTab !== "All" ? channelTab : "Facebook",
                          accountName: `${activeProject.name} Official`,
                          accountId: "",
                          accessToken: "",
                          pageId: "",
                        });
                        setAccountModalOpen(true);
                      }}
                    >
                      Connect Platform API
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={RefreshCw}
                      onClick={async () => {
                        await api.runSchedulerTick();
                        showNotice("Ran scheduler tick");
                        await loadWorkspace();
                      }}
                    >
                      Run Scheduler Now
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Card>

          {/* Connected Accounts for this project */}
          <Card>
            <CardHeader
              title="Connected Social Channels"
              subtitle="Direct Meta (Facebook/Instagram), LinkedIn & platform REST credentials (uses Sandbox mode if no live token is added)"
            />
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(activeProject.platforms || ["Facebook", "Instagram", "LinkedIn"]).map((pl: string) => {
                const conn = projectAccounts.find((a: any) => a.platform === pl);
                return (
                  <div key={pl} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlatformIcon platform={pl} size={18} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">{pl}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {conn ? conn.accountName || conn.mode || "Connected" : "Sandbox API Ready"}
                        </div>
                      </div>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setAccountForm({
                              platform: pl,
                              accountName: conn?.accountName || `${activeProject.name} ${pl}`,
                              accountId: conn?.accountId || "",
                              accessToken: "",
                              pageId: conn?.pageId || "",
                            });
                            setAccountModalOpen(true);
                          }}
                          className="text-[11px] text-violet-600 font-semibold hover:underline"
                        >
                          {conn ? "Update" : "Connect"}
                        </button>
                        {conn && (
                          <button onClick={() => handleDeleteAccount(conn.id)} className="p-1 text-slate-400 hover:text-red-600">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Scheduled / Published / Failed Posts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {(["scheduled", "published", "failed"] as const).map((bucket) => {
              const items = publishQueuePosts.filter((p) => p.status === bucket);
              const heading = bucket === "scheduled" ? "Scheduled Queue" : bucket === "published" ? "Published Live" : "Failed Queue";
              const badgeColor = bucket === "scheduled" ? "blue" : bucket === "published" ? "green" : "red";
              return (
                <Card key={bucket} className="flex flex-col">
                  <CardHeader title={`${heading} (${items.length})`} />
                  <div className="p-4 space-y-3 flex-1">
                    {items.length === 0 ? (
                      <div className="text-xs text-slate-400 py-6 text-center">No {bucket} posts</div>
                    ) : (
                      items.map((p) => (
                        <div key={p.id} className="p-3 rounded-lg border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <PlatformIcon platform={p.platform} size={13} />
                              <span className="text-xs font-bold text-slate-900">{p.platform}</span>
                            </div>
                            <Badge color={badgeColor}>{bucket}</Badge>
                          </div>
                          <div className="text-xs font-semibold text-slate-800">{p.topic}</div>
                          <p className="text-[11px] text-slate-500 line-clamp-2">{p.caption}</p>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            <span>{p.scheduledDate} {p.scheduledTime || "10:00"}</span>
                          </div>
                          {p.publishError && (
                            <div className="text-[11px] text-red-600 bg-red-50 rounded p-1.5">{p.publishError}</div>
                          )}
                          <div className="flex items-center justify-between pt-1">
                            {bucket === "scheduled" && (
                              <Button
                                size="sm"
                                icon={Send}
                                onClick={() =>
                                  withPostAction(p.id, () => api.publishNow(p.id), `Published "${p.topic}" to ${p.platform}`)
                                }
                              >
                                {busyPostId === p.id ? "Posting..." : "Publish Now"}
                              </Button>
                            )}
                            {bucket === "failed" && (
                              <Button
                                variant="danger"
                                size="sm"
                                icon={RotateCcw}
                                onClick={() => withPostAction(p.id, () => api.retryPost(p.id), "Re-queued post")}
                              >
                                Retry
                              </Button>
                            )}
                            {bucket === "published" && (
                              <span className="text-[11px] text-emerald-700 font-medium inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {p.externalPostId ? `ID: ${p.externalPostId}` : "Published"}
                              </span>
                            )}
                            <button
                              onClick={() => {
                                setEditingPost(p);
                                setPostModalOpen(true);
                              }}
                              className="text-[11px] text-slate-500 hover:text-slate-800 ml-auto"
                            >
                              Edit
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Project Publishing Logs */}
          <Card>
            <CardHeader title="Project Publishing Logs" subtitle="Direct REST API responses and scheduler execution history" />
            <div className="p-4 space-y-2 max-h-[260px] overflow-y-auto">
              {projectLogs.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-4">No publishing logs recorded yet for this project.</div>
              ) : (
                projectLogs.slice(0, 15).map((log: any) => (
                  <div key={log.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <PlatformIcon platform={log.platform} size={12} />
                      <span className="font-semibold text-slate-800">{log.platform}</span>
                      <Badge color={log.status === "success" ? "green" : "red"}>{log.status}</Badge>
                      <span className="text-slate-600 truncate">{log.message || log.postId}</span>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">{log.createdAt?.slice(0, 19).replace("T", " ")}</span>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* STAGE 5: PROJECT TASKS */}
      {stage === "tasks" && (
        <Card>
          <CardHeader
            title={`Project Tasks (${projectTasks.length})`}
            subtitle={`Action items assigned inside ${activeProject.name}`}
            action={
              <Button
                size="sm"
                icon={Plus}
                onClick={() => {
                  setEditingTask(null);
                  setTaskForm({
                    title: "",
                    assignee: user?.name || assignees[0]?.name || "Team",
                    priority: "medium",
                    due: "Tomorrow",
                    status: "pending",
                  });
                  setTaskModalOpen(true);
                }}
              >
                Add Task
              </Button>
            }
          />
          <div className="p-4 space-y-2.5">
            {projectTasks.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">No tasks created for this project yet.</div>
            ) : (
              projectTasks.map((task: any) => (
                <div key={task.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={task.status === "completed"}
                      onChange={() => handleToggleTaskStatus(task)}
                      className="h-4 w-4 rounded border-slate-300 text-violet-600"
                    />
                    <div className="min-w-0">
                      <div className={`text-sm font-medium ${task.status === "completed" ? "line-through text-slate-400" : "text-slate-800"}`}>
                        {task.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Assignee: {task.assignee} • Due: {task.due}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge color={task.priority === "high" ? "red" : task.priority === "low" ? "slate" : "amber"}>
                      {task.priority}
                    </Badge>
                    <button
                      onClick={() => {
                        setEditingTask(task);
                        setTaskForm({
                          title: task.title,
                          assignee: task.assignee,
                          priority: task.priority,
                          due: task.due,
                          status: task.status,
                        });
                        setTaskModalOpen(true);
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => handleDeleteTask(task.id)} className="p-1.5 text-slate-400 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {/* STAGE 6: RESEARCH, MONTHLY STRATEGY & HUMAN-APPROVED LEARNING */}
      {stage === "strategy" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Research Engine */}
            <Card>
              <CardHeader
                title="Industry & Competitor Research"
                subtitle="Evidence-backed research reports with source confidence & gap detection"
                action={
                  <Button
                    size="sm"
                    icon={Sparkles}
                    onClick={async () => {
                      try {
                        const res = await api.runStructuredResearch(openedProjectId!, {
                          topic: researchTopic || `${activeProject.industry} monthly opportunities`,
                          geography: activeProject.markets || "Global",
                        });
                        setResearchReports((prev) => [res.report, ...prev]);
                        showNotice("Generated structured Research Report");
                      } catch (e) {
                        showError(e);
                      }
                    }}
                  >
                    Run Research
                  </Button>
                }
              />
              <div className="p-4 space-y-3">
                <input
                  value={researchTopic}
                  onChange={(e) => setResearchTopic(e.target.value)}
                  placeholder="Optional research focus (e.g. Q4 buyer pain points, competitor launches)"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                {researchReports.length === 0 ? (
                  <div className="text-xs text-slate-400 text-center py-6">No research reports generated yet for this brand.</div>
                ) : (
                  researchReports.map((r) => (
                    <div key={r.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">{r.title}</span>
                        <Badge color={r.isLiveData ? "green" : "amber"}>
                          {r.isLiveData ? `Live • ${r.provider}` : "Cold-Start / Estimate"}
                        </Badge>
                      </div>
                      <p className="text-slate-600">{r.industrySummary}</p>
                      <div className="text-slate-600"><strong>Competitors:</strong> {r.competitorInsights}</div>
                      {(r.opportunities || []).length > 0 && (
                        <div>
                          <strong>Opportunities:</strong>
                          <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-600">
                            {r.opportunities.map((o: string, idx: number) => <li key={idx}>{o}</li>)}
                          </ul>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1 pt-1">
                        {(r.hashtags || []).map((h: string) => <Badge key={h} color="violet">{h}</Badge>)}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Monthly Strategy */}
            <Card>
              <CardHeader
                title="Monthly Content Strategy"
                subtitle="Pillar mix, formats, frequency & posting windows"
                action={
                  <Button
                    size="sm"
                    icon={Wand2}
                    onClick={async () => {
                      try {
                        const res = await api.generateMonthlyStrategy(openedProjectId!, { month: strategyMonth });
                        setStrategies((prev) => [res.strategy, ...prev.filter((s) => s.id !== res.strategy.id)]);
                        showNotice(`Generated strategy for ${strategyMonth}`);
                      } catch (e) {
                        showError(e);
                      }
                    }}
                  >
                    Generate Strategy
                  </Button>
                }
              />
              <div className="p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600">Target Month:</label>
                  <input
                    type="month"
                    value={strategyMonth}
                    onChange={(e) => setStrategyMonth(e.target.value)}
                    className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                {strategies.length === 0 ? (
                  <div className="text-xs text-slate-400 text-center py-6">Click Generate Strategy to create pillar & format mix.</div>
                ) : (
                  strategies.map((st) => (
                    <div key={st.id} className="p-3.5 rounded-xl border border-slate-200 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">Strategy • {st.month}</span>
                          {st.isColdStart && <Badge color="amber">Cold-Start Estimate</Badge>}
                        </div>
                        <Badge color={st.status === "approved" ? "green" : "slate"}>{st.status}</Badge>
                      </div>
                      <div className="space-y-1.5">
                        {(st.pillars || []).map((p: any, idx: number) => (
                          <div key={idx} className="space-y-0.5">
                            <div className="flex justify-between">
                              <span className="font-medium text-slate-700">{p.name}</span>
                              <span className="font-bold text-slate-900">{p.pct}%</span>
                            </div>
                            <ProgressBar value={p.pct || 0} color={activeProject.color || "#6366f1"} height={5} />
                          </div>
                        ))}
                      </div>
                      {st.status !== "approved" && (
                        <Button
                          variant="success"
                          size="sm"
                          icon={CheckCircle2}
                          onClick={async () => {
                            const res = await api.updateStrategy(st.id, { status: "approved" });
                            setStrategies((prev) => prev.map((x) => (x.id === st.id ? res.strategy : x)));
                            showNotice(`Approved strategy for ${st.month}`);
                          }}
                        >
                          Approve Monthly Strategy
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {/* Human-Approved Learning Loop */}
          <Card>
            <CardHeader
              title="Human-Approved Learning Suggestions"
              subtitle="AI proposes evidence-based improvements; changes apply only after Account Manager approval"
              action={
                <Button
                  size="sm"
                  icon={Sparkles}
                  onClick={async () => {
                    try {
                      const res = await api.generateLearning(openedProjectId!);
                      setLearnings((prev) => [...(res.suggestions || []), ...prev]);
                      showNotice("Generated learning suggestions for review");
                    } catch (e) {
                      showError(e);
                    }
                  }}
                >
                  Analyze Performance & Suggest
                </Button>
              }
            />
            <div className="p-4 space-y-2.5">
              {learnings.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-4">No learning suggestions yet.</div>
              ) : (
                learnings.map((lrn) => (
                  <div key={lrn.id} className="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{lrn.title}</span>
                        <Badge color={lrn.status === "approved" ? "green" : lrn.status === "rejected" ? "red" : "amber"}>
                          {lrn.status}
                        </Badge>
                      </div>
                      <div className="text-slate-600"><strong>Evidence:</strong> {lrn.evidence}</div>
                      <div className="text-violet-700"><strong>Proposed Change:</strong> {lrn.proposedChange}</div>
                    </div>
                    {lrn.status === "pending" && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="success"
                          size="sm"
                          icon={CheckCircle2}
                          onClick={async () => {
                            const res = await api.decideLearning(lrn.id, "approved");
                            setLearnings((prev) => prev.map((x) => (x.id === lrn.id ? res.suggestion : x)));
                            showNotice("Approved learning suggestion");
                          }}
                        >
                          Approve
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          icon={XCircle}
                          onClick={async () => {
                            const res = await api.decideLearning(lrn.id, "rejected");
                            setLearnings((prev) => prev.map((x) => (x.id === lrn.id ? res.suggestion : x)));
                            showNotice("Rejected learning suggestion");
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* MODALS */}
      {postModalOpen && (
        <PostModal
          open={postModalOpen}
          initialPost={editingPost}
          clients={clients}
          onClose={() => setPostModalOpen(false)}
          onSaved={async (msg) => {
            setPostModalOpen(false);
            if (msg) showNotice(msg);
            await loadWorkspace();
          }}
        />
      )}

      <ImagePromptModal
        open={Boolean(imagePromptPost)}
        post={imagePromptPost}
        client={activeProject}
        onClose={() => setImagePromptPost(null)}
        onGenerated={async (msg) => {
          if (msg) showNotice(msg);
          await loadWorkspace();
        }}
      />

      <ImportFromAiModal
        open={importAiOpen}
        clientId={activeProject.id}
        clientName={activeProject.name}
        onClose={() => setImportAiOpen(false)}
        onApplied={async (res) => {
          showNotice(`Applied ${res.sourceAi} Summary, Colors & Style Rules (${(res.docsCreated || []).length} notes saved) to ${activeProject.name}!`);
          await loadWorkspace();
        }}
      />

      {clientModalOpen && (
        <ProjectModal
          editing={Boolean(editingClient)}
          form={{
            ...clientForm,
            logos: (editingClient && clients.find((c) => c.id === editingClient.id)?.logos) || clientForm.logos,
            logoUrl: (editingClient && clients.find((c) => c.id === editingClient.id)?.logoUrl) || clientForm.logoUrl,
          }}
          setForm={setClientForm}
          pendingLogos={pendingCreateLogos}
          setPendingLogos={setPendingCreateLogos}
          logoError={projectLogoError}
          onRefresh={loadWorkspace}
          onClose={() => setClientModalOpen(false)}
          onSubmit={handleSaveProject}
        />
      )}

      {/* Plan Content Calendar Modal (Simple Mode) */}
      {aiModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Step 2: Plan Content Calendar</h3>
                <p className="text-xs text-slate-500">
                  Pehle calendar dates aur post ideas banayein — aap unhe edit karne ke baad Posts aur Images banwa sakte hain.
                </p>
              </div>
              <button onClick={() => setAiModalOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleRunPipeline} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Campaign / Topic Kya Hai?</label>
                <input
                  required
                  value={aiForm.topic}
                  onChange={(e) => setAiForm({ ...aiForm, topic: e.target.value })}
                  placeholder={`e.g. Monthly product tips & updates for ${activeProject.name}`}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kitni Posts Chahiye?</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={aiForm.count}
                    onChange={(e) => setAiForm({ ...aiForm, count: Number(e.target.value) || 3 })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={aiForm.startDate}
                    onChange={(e) => setAiForm({ ...aiForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Title Max Words</label>
                  <input
                    type="number"
                    min={3}
                    max={40}
                    value={aiForm.titleMaxWords}
                    onChange={(e) => setAiForm({ ...aiForm, titleMaxWords: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Description Words</label>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={aiForm.captionMaxWords}
                    onChange={(e) => setAiForm({ ...aiForm, captionMaxWords: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">#Hashtags Count</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={aiForm.hashtagCount}
                    onChange={(e) => setAiForm({ ...aiForm, hashtagCount: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-sm"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedAi((v) => !v)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 inline-flex items-center gap-1"
              >
                {showAdvancedAi ? "▾ Hide Optional Settings" : "▸ Optional Settings (Platform, Time, Instant Images)"}
              </button>

              {showAdvancedAi && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Default Platform</label>
                      <select
                        value={aiForm.platform}
                        onChange={(e) => setAiForm({ ...aiForm, platform: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        {allPlatforms.map((pl) => (
                          <option key={pl.name} value={pl.name}>{pl.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Posting Time</label>
                      <input
                        type="time"
                        value={aiForm.scheduledTime}
                        onChange={(e) => setAiForm({ ...aiForm, scheduledTime: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Assign To</label>
                      <select
                        value={aiForm.assignee}
                        onChange={(e) => setAiForm({ ...aiForm, assignee: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value={user?.name || "Team"}>{user?.name || "Team"}</option>
                        {assignees.map((u: any) => (
                          <option key={u.id || u.name} value={u.name}>{u.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Approver Email</label>
                      <input
                        type="email"
                        value={aiForm.approverEmail}
                        onChange={(e) => setAiForm({ ...aiForm, approverEmail: e.target.value })}
                        placeholder="client@company.com"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 font-semibold text-violet-800">
                    <input
                      type="checkbox"
                      checked={aiForm.planOnly}
                      onChange={(e) => setAiForm({ ...aiForm, planOnly: e.target.checked, generateImages: e.target.checked ? false : aiForm.generateImages })}
                    />
                    Step 2 First: Sirf Calendar Plan banayein (recommended)
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={aiForm.generateImages}
                      onChange={(e) => setAiForm({ ...aiForm, generateImages: e.target.checked, planOnly: e.target.checked ? false : aiForm.planOnly })}
                    />
                    Images bhi turant banayein
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={aiForm.sendApprovalEmail}
                      onChange={(e) => setAiForm({ ...aiForm, sendApprovalEmail: e.target.checked })}
                    />
                    Approver ko Email bhejein
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={aiForm.autoGrokApprove}
                      onChange={(e) => setAiForm({ ...aiForm, autoGrokApprove: e.target.checked })}
                    />
                    AI se Auto-Approve & Schedule karein
                  </label>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
                  {errorMsg}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAiModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pipelineBusy}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 text-white disabled:opacity-60"
                >
                  {pipelineBusy ? "Running Pipeline..." : "Generate Content Calendar"}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Brand Brain Note Add/Edit Modal */}
      {docModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{editingDoc ? "Edit Brand Brain Note" : "Add Brand Brain Note"}</h3>
              <button onClick={() => setDocModalOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveBrainDoc} className="space-y-3 text-sm">
              <select
                value={docForm.folder}
                onChange={(e) => setDocForm({ ...docForm, folder: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                {clientBrainFolders.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
              <input
                required
                placeholder="Note title"
                value={docForm.title}
                onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                placeholder="Short summary"
                value={docForm.summary}
                onChange={(e) => setDocForm({ ...docForm, summary: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <textarea
                required
                rows={5}
                placeholder="Guidelines, brand voice, ICP details, offers..."
                value={docForm.content}
                onChange={(e) => setDocForm({ ...docForm, content: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDocModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <Button icon={Save}>Save Note</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Task Add/Edit Modal */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">{editingTask ? "Edit Task" : "Add Project Task"}</h3>
              <button onClick={() => setTaskModalOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveTask} className="space-y-3 text-sm">
              <input
                required
                placeholder="Task title"
                value={taskForm.title}
                onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={taskForm.assignee}
                  onChange={(e) => setTaskForm({ ...taskForm, assignee: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value={user?.name || "Team"}>{user?.name || "Team"}</option>
                  {assignees.map((u: any) => (
                    <option key={u.id || u.name} value={u.name}>{u.name}</option>
                  ))}
                </select>
                <select
                  value={taskForm.priority}
                  onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="high">High Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="low">Low Priority</option>
                </select>
              </div>
              <input
                placeholder="Due date (e.g. Tomorrow, Friday)"
                value={taskForm.due}
                onChange={(e) => setTaskForm({ ...taskForm, due: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <Button icon={Save}>Save Task</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Connect Platform Account Modal */}
      {accountModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Connect {accountForm.platform} API</h3>
              <button onClick={() => setAccountModalOpen(false)}><X className="h-4 w-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveAccount} className="space-y-3 text-sm">
              <input
                required
                placeholder="Account / Page Name"
                value={accountForm.accountName}
                onChange={(e) => setAccountForm({ ...accountForm, accountName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <input
                placeholder="Page ID / Account URN (optional for Sandbox)"
                value={accountForm.pageId}
                onChange={(e) => setAccountForm({ ...accountForm, pageId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <textarea
                rows={3}
                placeholder="OAuth Access Token (leave blank for Sandbox mode)"
                value={accountForm.accessToken}
                onChange={(e) => setAccountForm({ ...accountForm, accessToken: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <Button icon={Save}>Save Connection</Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* File / Note Preview Modal */}
      {(previewFile || previewDoc) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <Card className="w-full max-w-2xl p-5 space-y-3 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 truncate">
                {previewFile ? previewFile.originalName : previewDoc?.title}
              </h3>
              <button
                onClick={() => {
                  setPreviewFile(null);
                  setPreviewDoc(null);
                }}
              >
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto bg-slate-50 rounded-lg p-4 border border-slate-200">
              {previewFile?.mimeType?.startsWith("image/") && (
                <img src={withAuthToken(previewFile.viewUrl || previewFile.url)} alt={previewFile.originalName} className="max-h-72 mx-auto rounded-lg mb-3" />
              )}
              <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans">
                {previewFile
                  ? previewFile.extractedText || "Binary asset stored cleanly in workspace."
                  : previewDoc?.content}
              </pre>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function ProjectModal({
  editing,
  form,
  setForm,
  pendingLogos,
  setPendingLogos,
  logoError,
  onRefresh,
  onClose,
  onSubmit,
}: {
  editing: boolean;
  form: any;
  setForm: (next: any) => void;
  pendingLogos: PendingLogoItem[];
  setPendingLogos: (next: PendingLogoItem[]) => void;
  logoError?: string | null;
  onRefresh: () => Promise<void> | void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  function togglePlatform(pl: string) {
    const exists = (form.platforms || []).includes(pl);
    setForm({
      ...form,
      platforms: exists ? form.platforms.filter((p: string) => p !== pl) : [...form.platforms, pl],
    });
  }

  const previewLogoSrc = editing
    ? form.logoUrl
      ? withAuthToken(form.logoUrl)
      : ""
    : pendingLogos.find((l) => l.isDefault)?.previewUrl || pendingLogos[0]?.previewUrl || "";

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <Card className="w-full max-w-lg p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">{editing ? "Edit Project" : "Create New Project"}</h3>
          <button onClick={onClose}><X className="h-4 w-4 text-slate-400" /></button>
        </div>
        <form onSubmit={onSubmit} className="space-y-3 text-sm">
          <input
            required
            placeholder="Project / Client Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Industry"
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              type="number"
              min={1}
              max={100}
              placeholder="Monthly target posts"
              value={form.postsThisMonth}
              onChange={(e) => setForm({ ...form, postsThisMonth: Number(e.target.value) || 20 })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <input
            placeholder="Website URL (e.g. https://brand.com)"
            value={form.website || ""}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
          {/* Drag & Drop Brand Logo Upload (Mandatory for new projects, max 5 variants) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
            <LogoDropzone
              clientId={editing ? form.id : null}
              existingLogos={form.logos || []}
              pendingLogos={pendingLogos}
              onChangePending={setPendingLogos}
              onUpdated={onRefresh}
              required={!editing}
              maxLogos={5}
              title="Upload Brand Logo(s) via Drag & Drop (Max 5 Variants)"
            />
            {logoError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-xs text-red-700">
                {logoError}
              </div>
            )}
          </div>
          <textarea
            rows={2}
            placeholder="Social media brand voice & guidelines..."
            value={form.guidelines || ""}
            onChange={(e) => setForm({ ...form, guidelines: e.target.value })}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Markets / Geographies (e.g. India, US)"
              value={form.markets || ""}
              onChange={(e) => setForm({ ...form, markets: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              placeholder="Language (e.g. English)"
              value={form.language || ""}
              onChange={(e) => setForm({ ...form, language: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="USPs & Positioning"
              value={form.usps || ""}
              onChange={(e) => setForm({ ...form, usps: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              placeholder="Competitors (comma separated)"
              value={Array.isArray(form.competitors) ? form.competitors.join(", ") : form.competitors || ""}
              onChange={(e) => setForm({ ...form, competitors: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              placeholder="Restricted words / claims"
              value={form.restrictedWords || ""}
              onChange={(e) => setForm({ ...form, restrictedWords: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
            <input
              type="number"
              min={100}
              placeholder="Monthly AI Budget (INR)"
              value={form.monthlyBudgetInr ?? 2500}
              onChange={(e) => setForm({ ...form, monthlyBudgetInr: Number(e.target.value) || 2500 })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={form.clientApprovalEnabled !== false}
              onChange={(e) => setForm({ ...form, clientApprovalEnabled: e.target.checked })}
            />
            Require Client Approval after Internal Agency Review
          </label>
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-1.5">Social Platforms</div>
            <div className="flex flex-wrap gap-1.5">
              {allPlatforms.map((pl) => {
                const selected = (form.platforms || []).includes(pl.name);
                return (
                  <button
                    type="button"
                    key={pl.name}
                    onClick={() => togglePlatform(pl.name)}
                    className={`px-2.5 py-1 rounded-full text-xs border ${
                      selected ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    {pl.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-1.5">Brand Color Combination (Primary & Secondary)</div>
            <div className="grid grid-cols-2 gap-3 mb-2">
              <div>
                <div className="text-[11px] text-slate-500 mb-1">Primary Color</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => setForm({ ...form, color: c })}
                      className={`h-5 w-5 rounded-full ${form.color === c ? "ring-2 ring-offset-1 ring-slate-900" : ""}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    value={form.color || "#2563eb"}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                    className="h-6 w-8 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 mb-1">Secondary / Contrast Color</div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.secondaryColor || "#0f172a"}
                    onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                    className="h-7 w-10 rounded border border-slate-200 cursor-pointer"
                  />
                  <input
                    value={form.secondaryColor || "#0f172a"}
                    onChange={(e) => setForm({ ...form, secondaryColor: e.target.value })}
                    className="flex-1 px-2 py-1 text-xs border border-slate-200 rounded-md font-mono"
                  />
                </div>
              </div>
            </div>
            {/* Live Brand Color & Logo Preview Strip */}
            <div
              className="rounded-lg p-2.5 text-white flex items-center gap-2.5"
              style={{
                background: `linear-gradient(135deg, ${form.secondaryColor || "#0f172a"}, ${form.color || "#2563eb"})`,
              }}
            >
              {previewLogoSrc ? (
                <img src={previewLogoSrc} alt="Logo preview" className="h-8 w-8 rounded-md object-contain bg-white p-0.5" />
              ) : (
                <div className="h-8 w-8 rounded-md bg-white/20 flex items-center justify-center text-xs font-bold">
                  {makeInitials(form.name)}
                </div>
              )}
              <div className="text-xs">
                <div className="font-bold">{form.name || "Your Brand Name"}</div>
                <div className="opacity-80 text-[10px]">Logo & Color Combination Preview ({form.color} + {form.secondaryColor || "#0f172a"})</div>
              </div>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={form.pilot}
              onChange={(e) => setForm({ ...form, pilot: e.target.checked })}
            />
            Mark as Pilot Project
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-violet-600 text-white hover:bg-violet-700">
              {editing ? "Save Project" : "Create Project"}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
