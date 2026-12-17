const TOKEN_KEY = "bigleap_auth_token";
export const API_BASE = String((import.meta as any).env?.VITE_API_BASE || "").replace(/\/+$/, "");

let cachedTabId = "";
export function getTabId(): string {
  if (cachedTabId) return cachedTabId;
  try {
    const existing = sessionStorage.getItem("bigleap_tab_id");
    if (existing) {
      cachedTabId = existing;
      return cachedTabId;
    }
    const generated = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem("bigleap_tab_id", generated);
    cachedTabId = generated;
    return cachedTabId;
  } catch {
    cachedTabId = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return cachedTabId;
  }
}

function detectSyncEntity(path: string): string | null {
  const p = String(path || "");
  if (
    p.startsWith("/api/auth/admin/login") ||
    p.startsWith("/api/auth/user/login") ||
    p.startsWith("/api/auth/forgot-password") ||
    p.startsWith("/api/auth/logout") ||
    p.startsWith("/api/chat/typing") ||
    p.startsWith("/api/chat/presence") ||
    p.startsWith("/api/chat/seen") ||
    p.startsWith("/api/chat/call/signal") ||
    p.startsWith("/api/notifications/read")
  ) {
    return null;
  }
  if (p.startsWith("/api/clients")) return "clients";
  if (p.startsWith("/api/posts")) return "posts";
  if (p.startsWith("/api/pm")) return "pm";
  if (p.startsWith("/api/tasks")) return "tasks";
  if (p.startsWith("/api/users") || p.startsWith("/api/team") || p.startsWith("/api/auth/profile")) return "users";
  if (p.startsWith("/api/settings")) return "settings";
  if (p.startsWith("/api/ai")) return "ai";
  if (p.startsWith("/api/publishing") || p.startsWith("/api/approvals")) return "publishing";
  if (p.startsWith("/api/reels")) return "reels";
  if (p.startsWith("/api/reminders")) return "reminders";
  if (p.startsWith("/api/chat")) return "chat";
  return "workspace";
}

export function apiUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  if (!API_BASE) return path;
  return path.startsWith("/") ? `${API_BASE}${path}` : `${API_BASE}/${path}`;
}

export function getAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token: string) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function withAuthToken(url: string): string {
  const full = apiUrl(url);
  if (!full) return full;
  // Never append internal JWT token to external CDN URLs (e.g. Cloudinary)
  if (/^https?:\/\//i.test(url) && (!API_BASE || !full.startsWith(API_BASE))) {
    return full;
  }
  const token = getAuthToken();
  if (!token) return full;
  const sep = full.includes("?") ? "&" : "?";
  return `${full}${sep}token=${encodeURIComponent(token)}`;
}

export async function apiFetch<T = any>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(apiUrl(path), {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    setAuthToken("");
    window.dispatchEvent(new CustomEvent("bigleap:unauthorized"));
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  const method = String(init?.method || "GET").toUpperCase();
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const entity = detectSyncEntity(path);
    if (entity) {
      window.dispatchEvent(
        new CustomEvent("bigleap:workspace-updated", {
          detail: { entity, path, local: true, at: Date.now() },
        })
      );
    }
  }
  return data as T;
}

export async function aiApiFetch<T = any>(
  label: string,
  totalSteps: number,
  path: string,
  init?: RequestInit
): Promise<T> {
  const jobId = `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const startedAt = Date.now();
  window.dispatchEvent(new CustomEvent("bigleap:ai-start", { detail: { jobId, label, totalSteps } }));
  try {
    const res = await apiFetch<any>(path, {
      ...init,
      headers: {
        ...((init?.headers as Record<string, string>) || {}),
        "X-AI-Job-Id": jobId,
      },
    });
    const durationMs = res?.progress?.totalDurationMs || res?.latencyMs || Date.now() - startedAt;
    window.dispatchEvent(
      new CustomEvent("bigleap:ai-finish", {
        detail: { jobId, progress: res?.progress, durationMs },
      })
    );
    return res as T;
  } catch (err: any) {
    const durationMs = Date.now() - startedAt;
    let progress = null;
    try {
      const token = getAuthToken();
      const pRes = await fetch(apiUrl(`/api/ai/progress/${encodeURIComponent(jobId)}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (pRes.ok) progress = await pRes.json();
    } catch {
      // ignore fallback progress lookup error
    }
    window.dispatchEvent(
      new CustomEvent("bigleap:ai-error", {
        detail: { jobId, error: err?.message || "AI query failed", progress, durationMs },
      })
    );
    throw err;
  }
}

export const api = {
  // Auth
  adminLogin: (email: string, password: string) =>
    apiFetch<{ ok: boolean; token: string; user: any }>("/api/auth/admin/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  userLogin: (email: string, password: string) =>
    apiFetch<{ ok: boolean; token: string; user: any }>("/api/auth/user/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  getMe: () => apiFetch<{ ok: boolean; user: any }>("/api/auth/me"),
  updateMyProfile: (body: { name: string; email?: string; jobTitle?: string }) =>
    apiFetch<{ ok: boolean; user: any }>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  changeMyPassword: (body: { currentPassword: string; newPassword: string }) =>
    apiFetch<{ ok: boolean; message: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  forgotPassword: (email: string, portal?: "admin" | "user") =>
    apiFetch<{ ok: boolean; message: string }>("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email, portal }),
    }),
  logout: () => apiFetch("/api/auth/logout", { method: "POST" }),

  // User Management (Admin / Super Admin only)
  getUsers: () => apiFetch<{ users: any[] }>("/api/users"),
  createUser: (body: any) => apiFetch<{ user: any }>("/api/users", { method: "POST", body: JSON.stringify(body) }),
  updateUser: (id: string | number, body: any) =>
    apiFetch<{ user: any }>(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteUser: (id: string | number) => apiFetch(`/api/users/${id}`, { method: "DELETE" }),

  getDashboard: () => apiFetch("/api/dashboard"),
  getClients: () => apiFetch<{ clients: any[] }>("/api/clients"),
  createClient: (body: any) => apiFetch("/api/clients", { method: "POST", body: JSON.stringify(body) }),
  updateClient: (id: string, body: any) => apiFetch(`/api/clients/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteClient: (id: string) => apiFetch(`/api/clients/${id}`, { method: "DELETE" }),
  toggleClientPause: (id: string) => apiFetch(`/api/clients/${id}/pause`, { method: "POST" }),
  getClientBrain: (id: string) => apiFetch<{ docs: any[]; files: any[] }>(`/api/clients/${id}/brain`),
  createBrainDoc: (clientId: string, body: { folder: string; title?: string; content?: string }) =>
    apiFetch(`/api/clients/${clientId}/brain`, { method: "POST", body: JSON.stringify(body) }),
  updateBrainDoc: (clientId: string, docId: string | number, body: any) =>
    apiFetch(`/api/clients/${clientId}/brain/${docId}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteBrainDoc: (clientId: string, docId: string | number) =>
    apiFetch(`/api/clients/${clientId}/brain/${docId}`, { method: "DELETE" }),
  uploadClientFiles: async (clientId: string, folder: string, files: FileList | File[]) => {
    const fd = new FormData();
    fd.append("folder", folder);
    Array.from(files).forEach((f) => fd.append("files", f));
    const token = getAuthToken();
    const res = await fetch(apiUrl(`/api/clients/${clientId}/files`), {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) {
      throw new Error(data?.error || `File upload failed (${res.status}). Make sure the latest Node.js server is restarted.`);
    }
    return data;
  },
  uploadClientLogos: async (
    clientId: string,
    items: { file: File; variant: string; label?: string; isDefault?: boolean }[]
  ) => {
    const fd = new FormData();
    const variantsMeta = items.map((item) => ({
      variant: item.variant,
      label: item.label || "",
      isDefault: Boolean(item.isDefault),
    }));
    fd.append("variants", JSON.stringify(variantsMeta));
    items.forEach((item) => fd.append("files", item.file));
    const token = getAuthToken();
    const res = await fetch(apiUrl(`/api/clients/${clientId}/logos`), {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) {
      throw new Error(data?.error || `Logo upload failed (${res.status}).`);
    }
    return data as { ok: boolean; client: any; logos: any[] };
  },
  updateClientLogo: (clientId: string, logoId: string, body: { variant?: string; label?: string; isDefault?: boolean }) =>
    apiFetch<{ ok: boolean; client: any; logos: any[] }>(`/api/clients/${clientId}/logos/${logoId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteClientLogo: (clientId: string, logoId: string) =>
    apiFetch<{ ok: boolean; client: any; logos: any[] }>(`/api/clients/${clientId}/logos/${logoId}`, {
      method: "DELETE",
    }),
  importClientSheet: async (clientId: string, file: File, timezone = "Asia/Kolkata") => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("timezone", timezone);
    const token = getAuthToken();
    const res = await fetch(apiUrl(`/api/clients/${clientId}/import-sheet`), {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "Sheet import failed");
    return data;
  },
  deleteClientFile: (clientId: string, fileId: string | number) =>
    apiFetch(`/api/clients/${clientId}/files/${fileId}`, { method: "DELETE" }),

  getPosts: (params?: { clientId?: string; status?: string; platform?: string }) => {
    const q = new URLSearchParams();
    if (params?.clientId) q.set("clientId", params.clientId);
    if (params?.status) q.set("status", params.status);
    if (params?.platform) q.set("platform", params.platform);
    const qs = q.toString();
    return apiFetch<{ posts: any[] }>(`/api/posts${qs ? `?${qs}` : ""}`);
  },
  createPost: (body: any) => apiFetch<{ post: any }>("/api/posts", { method: "POST", body: JSON.stringify(body) }),
  updatePost: (id: string, body: any) =>
    apiFetch<{ post: any }>(`/api/posts/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deletePost: (id: string) => apiFetch(`/api/posts/${id}`, { method: "DELETE" }),
  publishNow: (id: string, force = false) =>
    apiFetch(`/api/posts/${id}/publish-now`, { method: "POST", body: JSON.stringify({ force }) }),
  retryPost: (id: string) => apiFetch(`/api/posts/${id}/retry`, { method: "POST" }),
  approvePost: (
    id: string,
    body: {
      stage: "internal" | "client";
      approver?: string;
      comment?: string;
      scheduledDate?: string;
      scheduledTime?: string;
      timezone?: string;
    }
  ) => apiFetch<{ post: any }>(`/api/posts/${id}/approve`, { method: "POST", body: JSON.stringify(body) }),
  requestChanges: (id: string, body: { stage: "internal" | "client"; approver?: string; comment: string }) =>
    apiFetch(`/api/posts/${id}/request-changes`, { method: "POST", body: JSON.stringify(body) }),
  sendReminder: (id: string) => apiFetch(`/api/posts/${id}/send-reminder`, { method: "POST" }),

  getPublishingOverview: () => apiFetch<any>("/api/publishing/overview"),
  getSocialAccounts: (clientId?: string) =>
    apiFetch<{ accounts: any[] }>(`/api/publishing/accounts${clientId ? `?clientId=${clientId}` : ""}`),
  saveSocialAccount: (body: any) =>
    apiFetch("/api/publishing/accounts", { method: "PUT", body: JSON.stringify(body) }),
  deleteSocialAccount: (id: string | number) => apiFetch(`/api/publishing/accounts/${id}`, { method: "DELETE" }),
  runSchedulerTick: () => apiFetch("/api/publishing/tick", { method: "POST" }),
  publishAllScheduled: () => apiFetch("/api/publishing/publish-all-scheduled", { method: "POST" }),

  getTasks: () => apiFetch<{ tasks: any[]; teamMembers: any[] }>("/api/tasks"),
  createTask: (body: any) => apiFetch("/api/tasks", { method: "POST", body: JSON.stringify(body) }),
  updateTask: (id: string, body: any) => apiFetch(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteTask: (id: string) => apiFetch(`/api/tasks/${id}`, { method: "DELETE" }),

  getTeam: () => apiFetch<{ teamMembers: any[] }>("/api/team"),
  createTeamMember: (body: any) => apiFetch("/api/team", { method: "POST", body: JSON.stringify(body) }),
  updateTeamMember: (id: string | number, body: any) => apiFetch(`/api/team/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteTeamMember: (id: string | number) => apiFetch(`/api/team/${id}`, { method: "DELETE" }),

  getWorkflows: () => apiFetch<{ workflows: any[] }>("/api/workflows"),
  createWorkflow: (body: any) => apiFetch("/api/workflows", { method: "POST", body: JSON.stringify(body) }),
  runWorkflow: (id: string) => apiFetch(`/api/workflows/${id}/run`, { method: "POST" }),
  updateWorkflow: (id: string, body: any) => apiFetch(`/api/workflows/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  toggleWorkflow: (id: string) => apiFetch(`/api/workflows/${id}`, { method: "PATCH" }),
  deleteWorkflow: (id: string) => apiFetch(`/api/workflows/${id}`, { method: "DELETE" }),

  getAiRuns: () => apiFetch<{ runs: any[] }>("/api/ai/runs"),
  getAssignees: () => apiFetch<{ assignees: any[] }>("/api/assignees"),
  runGrokResearch: (body: { clientId: string; topic?: string }) =>
    aiApiFetch("AI Trend Research", 2, "/api/ai/research", { method: "POST", body: JSON.stringify(body) }),
  runOpenAIGenerate: (body: { clientId: string; platform: string; topic: string; mode?: string }) =>
    aiApiFetch(`Generate ${body.platform} Copy`, 2, "/api/ai/generate", { method: "POST", body: JSON.stringify(body) }),
  runClaudeReview: (postId: string) =>
    aiApiFetch(`AI QC Review (${postId})`, 2, `/api/ai/review/${postId}`, { method: "POST" }),
  generateClaudeCalendar: (body: any) =>
    aiApiFetch(`Generate ${body?.count || 3} Calendar Posts`, 2, "/api/ai/calendar", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  generateChatGPTImage: (
    postId: string,
    promptOverride?: string,
    extraPrompt?: string,
    options?: { imageStyle?: string; imageDos?: string; imageDonts?: string; logoVariant?: string; slideNumber?: number }
  ) =>
    aiApiFetch(
      options?.slideNumber ? `Generate Slide ${options.slideNumber} (${postId})` : `Generate AI Image (${postId})`,
      3,
      `/api/ai/image/${postId}`,
      {
        method: "POST",
        body: JSON.stringify({
          promptOverride,
          extraPrompt,
          imageStyle: options?.imageStyle || "",
          imageDos: options?.imageDos || "",
          imageDonts: options?.imageDonts || "",
          logoVariant: options?.logoVariant || "auto",
          slideNumber: options?.slideNumber || null,
        }),
      }
    ),
  generateCarouselImages: (
    postId: string,
    body: { slideCount?: number; imageStyle?: string; imageDos?: string; imageDonts?: string; logoVariant?: string }
  ) =>
    aiApiFetch(
      `Generate ${body.slideCount || 5} Carousel Slide Images`,
      Math.max(2, body.slideCount || 5),
      `/api/ai/carousel-images/${postId}`,
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),
  createReelVideo: (
    postId: string,
    body: {
      duration?: string;
      tone?: string;
      sceneCount?: number;
      videoStyle?: string;
      imageDos?: string;
      imageDonts?: string;
      logoVariant?: string;
      extraPrompt?: string;
    }
  ) =>
    aiApiFetch(
      `Create Reel Video (${postId})`,
      Math.max(3, (body.sceneCount || 3) + 1),
      `/api/ai/video/${postId}`,
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),
  uploadPostMedia: async (postId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const token = getAuthToken();
    const res = await fetch(apiUrl(`/api/posts/${postId}/upload-media`), {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) {
      throw new Error(data?.error || `Media upload failed (${res.status}).`);
    }
    return data as { ok: boolean; mediaUrl: string; mediaType: string; post: any };
  },
  editPostImage: (
    postId: string,
    body: { editPrompt: string; imageDos?: string; imageDonts?: string; logoVariant?: string; slideNumber?: number }
  ) =>
    aiApiFetch(
      body.slideNumber ? `Edit Slide ${body.slideNumber} Image` : `Edit Same Image (${postId})`,
      3,
      `/api/ai/image/${postId}/edit`,
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),
  grokApprovePost: (postId: string) =>
    aiApiFetch(`AI Final Approval (${postId})`, 2, `/api/ai/grok-approve/${postId}`, { method: "POST" }),
  runCalendarPipeline: (body: any) => {
    const c = Number(body?.count) || 3;
    const steps = 1 + (body?.generateImages ? c : 0) + (body?.sendApprovalMail ? 1 : 0) + (body?.autoGrokApprove ? c : 0);
    return aiApiFetch(`AI Calendar Pipeline (${c} posts)`, steps, "/api/ai/calendar-pipeline", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  approveCalendarAndGenerate: (body: {
    clientId: string;
    postIds?: string[];
    polishCaptions?: boolean;
    generateImages?: boolean;
    autoSchedule?: boolean;
    titleMaxWords?: number;
    captionMaxWords?: number;
    hashtagCount?: number;
    imageStyle?: string;
    imageDos?: string;
    imageDonts?: string;
    logoVariant?: string;
  }) => {
    const est = Math.max(2, (body.postIds?.length || 2) * (body.generateImages === false ? 1 : 2));
    return aiApiFetch(
      body.generateImages === false ? "Approve Calendar & Generate Posts (Title, Desc & #Tags)" : "Approve Calendar & Generate Visuals + Captions",
      est,
      "/api/ai/calendar-approve-and-generate",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    );
  },

  runCliqCommand: (command: string) =>
    apiFetch("/api/cliq/command", { method: "POST", body: JSON.stringify({ command }) }),

  getSettings: () => apiFetch<any>("/api/settings"),
  saveAgencySettings: (body: any) => apiFetch("/api/settings/agency", { method: "PUT", body: JSON.stringify(body) }),
  saveApiKeys: (body: any) => apiFetch<any>("/api/settings/keys", { method: "PUT", body: JSON.stringify(body) }),
  testSmtpEmail: (body?: {
    toEmail?: string;
    brevoApiKey?: string;
    resendApiKey?: string;
    smtpHost?: string;
    smtpPort?: string;
    smtpUser?: string;
    smtpPass?: string;
    smtpFrom?: string;
  }) =>
    apiFetch<{ ok: boolean; provider?: string; recipient: string; saved?: boolean }>("/api/settings/test-smtp", {
      method: "POST",
      body: JSON.stringify(body || {}),
    }),
  getCloudinaryStatus: () => apiFetch<any>("/api/storage/cloudinary/status"),
  migrateToCloudinary: (cleanGridFsAfter = true) =>
    apiFetch<any>("/api/storage/cloudinary/migrate", {
      method: "POST",
      body: JSON.stringify({ cleanGridFsAfter }),
    }),

  generateStandaloneImage: (body: { clientId: string; prompt: string; platform?: string; title?: string }) =>
    aiApiFetch<{ mediaUrl: string; live: boolean; latencyMs?: number }>(
      `Generate ${body.platform || "Social"} Image`,
      3,
      "/api/ai/generate-image",
      { method: "POST", body: JSON.stringify(body) }
    ),

  getReels: (clientId?: string) =>
    apiFetch<{ reels: any[] }>(`/api/reels${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ""}`),
  generateReelPlan: (body: any) =>
    aiApiFetch<{ reel: any; live: boolean; latencyMs?: number }>(
      `Generate AI Reel Script (${body?.topic || "Reel"})`,
      2,
      "/api/reels/generate",
      { method: "POST", body: JSON.stringify(body) }
    ),
  createReel: (body: any) =>
    apiFetch<{ reel: any }>("/api/reels", { method: "POST", body: JSON.stringify(body) }),
  updateReel: (id: string, body: any) =>
    apiFetch<{ reel: any }>(`/api/reels/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteReel: (id: string) => apiFetch(`/api/reels/${id}`, { method: "DELETE" }),
  convertReelToPost: (id: string, body?: { scheduledDate?: string; scheduledTime?: string }) =>
    apiFetch<{ ok: boolean; post: any; reel: any }>(`/api/reels/${id}/to-post`, {
      method: "POST",
      body: JSON.stringify(body || {}),
    }),

  getMediaLibrary: (params?: { clientId?: string; category?: string }) => {
    const q = new URLSearchParams();
    if (params?.clientId) q.set("clientId", params.clientId);
    if (params?.category && params.category !== "all") q.set("category", params.category);
    const qs = q.toString();
    return apiFetch<{ items: any[] }>(`/api/media-library${qs ? `?${qs}` : ""}`);
  },

  getAnalytics: (clientId?: string) =>
    apiFetch<any>(`/api/analytics${clientId ? `?clientId=${encodeURIComponent(clientId)}` : ""}`),

  getMonthlyReport: (params?: { month?: string; clientId?: string }) => {
    const q = new URLSearchParams();
    if (params?.month) q.set("month", params.month);
    if (params?.clientId) q.set("clientId", params.clientId);
    const qs = q.toString();
    return apiFetch<any>(`/api/reports/monthly${qs ? `?${qs}` : ""}`);
  },

  // ContentOS v1.1: Knowledge Lifecycle & Q&A, Research, Strategy, Learning, Notifications, AI Usage & Post Controls
  verifyBrainDoc: (clientId: string, docId: string, status = "verified") =>
    apiFetch<{ doc: any }>(`/api/clients/${clientId}/brain/${docId}/verify`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),
  askKnowledge: (clientId: string, question: string) =>
    aiApiFetch<any>("Brand Knowledge Q&A", 2, `/api/clients/${clientId}/knowledge/ask`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }),
  getClientResearch: (clientId: string) => apiFetch<{ reports: any[] }>(`/api/clients/${clientId}/research`),
  runStructuredResearch: (clientId: string, body: { topic?: string; geography?: string }) =>
    aiApiFetch<{ report: any }>("Structured Market Research", 2, `/api/clients/${clientId}/research`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getClientStrategy: (clientId: string) => apiFetch<{ strategies: any[] }>(`/api/clients/${clientId}/strategy`),
  generateMonthlyStrategy: (clientId: string, body: { month?: string; objectives?: string[] }) =>
    aiApiFetch<{ strategy: any }>("Monthly AI Strategy", 2, `/api/clients/${clientId}/strategy/generate`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateStrategy: (stratId: string, body: any) =>
    apiFetch<{ strategy: any }>(`/api/strategy/${stratId}`, { method: "PUT", body: JSON.stringify(body) }),
  getClientLearning: (clientId: string) => apiFetch<{ suggestions: any[] }>(`/api/clients/${clientId}/learning`),
  generateLearning: (clientId: string) =>
    aiApiFetch<{ suggestions: any[] }>("AI Learning Analysis", 2, `/api/clients/${clientId}/learning/generate`, {
      method: "POST",
    }),
  decideLearning: (id: string, decision: "approved" | "rejected") =>
    apiFetch<{ suggestion: any }>(`/api/learning/${id}/decide`, { method: "POST", body: JSON.stringify({ decision }) }),
  getNotifications: () => apiFetch<{ notifications: any[]; unreadCount: number }>("/api/notifications"),
  getAiUsage: () => apiFetch<any>("/api/ai/usage"),

  duplicatePost: (id: string, body?: { scheduledDate?: string; platform?: string }) =>
    apiFetch<{ post: any }>(`/api/posts/${id}/duplicate`, { method: "POST", body: JSON.stringify(body || {}) }),
  lockPost: (id: string, locked?: boolean) =>
    apiFetch<{ post: any }>(`/api/posts/${id}/lock`, { method: "POST", body: JSON.stringify({ locked }) }),
  unlinkPost: (id: string) => apiFetch<{ post: any }>(`/api/posts/${id}/unlink`, { method: "POST" }),
  regeneratePost: (id: string, mode: "caption" | "hook" | "cta" | "all") =>
    aiApiFetch<{ post: any }>(`Regenerate Post ${mode}`, 2, `/api/posts/${id}/regenerate`, {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),
  getPostVersions: (id: string) => apiFetch<{ versions: any[] }>(`/api/posts/${id}/versions`),
  restorePostVersion: (id: string, version: number) =>
    apiFetch<{ post: any }>(`/api/posts/${id}/restore-version`, { method: "POST", body: JSON.stringify({ version }) }),
  manualPublishPost: (id: string, postUrl?: string) =>
    apiFetch<{ post: any }>(`/api/posts/${id}/manual-publish`, { method: "POST", body: JSON.stringify({ postUrl }) }),
  bulkApprovePosts: (postIds: string[], stage: "internal" | "client" = "internal") =>
    apiFetch<{ ok: boolean; count: number; posts: any[] }>("/api/posts/bulk-approve", {
      method: "POST",
      body: JSON.stringify({ postIds, stage }),
    }),
  extractFileFacts: (clientId: string, fileId: string) =>
    aiApiFetch<{ docs: any[]; count: number }>("Extract Document Facts", 2, `/api/clients/${clientId}/files/${fileId}/extract-facts`, {
      method: "POST",
    }),
  fillCalendarGaps: (clientId: string, body: { month?: string; maxNewPosts?: number; defaultTime?: string }) =>
    aiApiFetch<{ ok: boolean; createdCount: number; posts: any[] }>("Fill Empty Calendar Dates", 3, `/api/clients/${clientId}/calendar/fill-gaps`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  importAiProjectProfile: (
    body: { rawText: string; sourceAi?: string; applyToProject?: boolean },
    clientId?: string | null
  ) =>
    aiApiFetch<any>(
      `Import from ${body.sourceAi || "AI"}`,
      2,
      clientId ? `/api/clients/${clientId}/import-ai-profile` : "/api/clients/import-ai-profile",
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),

  // Dedicated Project Management OS (/projectmanagament)
  getPmOverview: () =>
    apiFetch<{
      ok: boolean;
      projects: any[];
      tasks: any[];
      milestones: any[];
      timeLogs: any[];
      users: any[];
      userWorkStats?: any[];
      teamMembers: any[];
    }>("/api/pm/overview"),
  createPmProject: (body: any) =>
    apiFetch<{ ok: boolean; project: any }>("/api/pm/projects", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePmProject: (id: string, body: any) =>
    apiFetch<{ ok: boolean; project: any }>(`/api/pm/projects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  createPmTask: (body: any) =>
    apiFetch<{ ok: boolean; task: any }>("/api/pm/tasks", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePmTask: (id: string, body: any) =>
    apiFetch<{ ok: boolean; task: any }>(`/api/pm/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  addPmTaskComment: (id: string, text: string) =>
    apiFetch<{ ok: boolean; task: any }>(`/api/pm/tasks/${id}/comments`, {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  deletePmTask: (id: string) => apiFetch(`/api/pm/tasks/${id}`, { method: "DELETE" }),
  createPmMilestone: (body: any) =>
    apiFetch<{ ok: boolean; milestone: any }>("/api/pm/milestones", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePmMilestone: (id: string, body: any) =>
    apiFetch<{ ok: boolean; milestone: any }>(`/api/pm/milestones/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePmMilestone: (id: string) => apiFetch(`/api/pm/milestones/${id}`, { method: "DELETE" }),
  createPmTimeLog: (body: any) =>
    apiFetch<{ ok: boolean; timeLog: any }>("/api/pm/timelogs", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deletePmTimeLog: (id: string) => apiFetch(`/api/pm/timelogs/${id}`, { method: "DELETE" }),

  // Real-time Team Chat, Project Channels & User Notifications
  getChatBootstrap: () =>
    apiFetch<{
      ok: boolean;
      channels: any[];
      projects: any[];
      users: any[];
      notifications: any[];
      unreadNotificationsCount: number;
    }>("/api/chat/bootstrap"),
  createChatChannel: (body: {
    name: string;
    type?: "project" | "custom" | "general";
    clientId?: string;
    customProjectName?: string;
    description?: string;
    memberUserIds?: string[];
    excludedUserIds?: string[];
  }) =>
    apiFetch<{ ok: boolean; channel: any }>("/api/chat/channels", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateChatChannel: (
    channelId: string,
    body: { name?: string; customProjectName?: string; description?: string }
  ) =>
    apiFetch<{ ok: boolean; channel: any }>(`/api/chat/channels/${channelId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateChannelMembers: (
    channelId: string,
    body: { addUserIds?: string[]; removeUserIds?: string[] }
  ) =>
    apiFetch<{ ok: boolean; channel: any }>(`/api/chat/channels/${channelId}/members`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  openDirectMessage: (targetUserId: string) =>
    apiFetch<{ ok: boolean; channel: any; messages?: any[] }>("/api/chat/dm", {
      method: "POST",
      body: JSON.stringify({ targetUserId }),
    }),
  deleteChatChannel: (channelId: string) =>
    apiFetch<{ ok: boolean; deleted: boolean; id: string }>(`/api/chat/channels/${channelId}`, {
      method: "DELETE",
    }),
  getChannelMessages: (channelId: string, messagesOnly = true) =>
    apiFetch<{ ok: boolean; channel?: any; messages: any[] }>(
      `/api/chat/channels/${channelId}/messages${messagesOnly ? "?messagesOnly=1" : ""}`
    ),
  sendChannelMessage: (channelId: string, body: { text: string; taskId?: string; replyTo?: any }) =>
    apiFetch<{ ok: boolean; message: any }>(`/api/chat/channels/${channelId}/messages`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  editChatMessage: (messageId: string, text: string) =>
    apiFetch<{ ok: boolean; message: any }>(`/api/chat/messages/${messageId}`, {
      method: "PATCH",
      body: JSON.stringify({ text }),
    }),
  deleteChatMessage: (messageId: string) =>
    apiFetch<{ ok: boolean; deleted: boolean; id: string; channelId: string }>(
      `/api/chat/messages/${messageId}`,
      { method: "DELETE" }
    ),
  reactToChatMessage: (messageId: string, emoji: string) =>
    apiFetch<{ ok: boolean; message: any }>(`/api/chat/messages/${messageId}/react`, {
      method: "POST",
      body: JSON.stringify({ emoji }),
    }),
  forwardChatMessage: (
    messageId: string,
    body: { targetChannelIds?: string[]; targetUserIds?: string[] }
  ) =>
    apiFetch<{ ok: boolean; forwardedCount: number; targetChannelIds: string[]; messages: any[] }>(
      `/api/chat/messages/${messageId}/forward`,
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    ),
  markChannelSeen: (channelId: string) =>
    apiFetch<{ ok: boolean }>(`/api/chat/channels/${channelId}/seen`, { method: "POST" }),
  sendCallSignal: (body: {
    callId: string;
    signalType: string;
    targetUserIds?: string[];
    channelId?: string;
    channelName?: string;
    mode?: string;
    payload?: any;
  }) =>
    apiFetch<{ ok: boolean; deliveredTo: number }>("/api/chat/call/signal", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  uploadChatFiles: async (channelId: string, files: File[], text = "", taskId = "", replyTo?: any) => {
    const fd = new FormData();
    for (const f of files) {
      fd.append("files", f);
    }
    if (text.trim()) fd.append("text", text.trim());
    if (taskId) fd.append("taskId", taskId);
    if (replyTo) fd.append("replyTo", JSON.stringify(replyTo));
    const token = getAuthToken();
    const res = await fetch(apiUrl(`/api/chat/channels/${channelId}/upload`), {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `File upload failed (${res.status})`);
    }
    return data as { ok: boolean; message: any; attachments: any[] };
  },
  sendPresence: (online: boolean) =>
    apiFetch<{ ok: boolean; online: boolean; onlineUserIds: string[] }>("/api/chat/presence", {
      method: "POST",
      body: JSON.stringify({ tabId: getTabId(), online }),
    }),
  sendTyping: (channelId: string, isTyping: boolean) =>
    apiFetch<{ ok: boolean }>("/api/chat/typing", {
      method: "POST",
      body: JSON.stringify({ channelId, isTyping }),
    }),
  getReminders: () => apiFetch<{ ok: boolean; reminders: any[] }>("/api/reminders"),
  createReminder: (body: {
    title: string;
    note?: string;
    taskId?: string;
    clientId?: string;
    dateStr: string;
    hour12: number;
    minute: number;
    ampm: "AM" | "PM";
    timezone?: string;
    repeat?: string;
  }) => apiFetch<{ ok: boolean; reminder: any }>("/api/reminders", { method: "POST", body: JSON.stringify(body) }),
  updateReminder: (id: string, body: Record<string, any>) =>
    apiFetch<{ ok: boolean; reminder: any }>(`/api/reminders/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteReminder: (id: string) =>
    apiFetch<{ ok: boolean; deleted: boolean }>(`/api/reminders/${id}`, { method: "DELETE" }),
  getNotificationFeed: () =>
    apiFetch<{ ok: boolean; notifications: any[]; unreadCount: number }>("/api/notifications/feed"),
  markNotificationsRead: (body: { all?: boolean; ids?: string[]; channelId?: string; notificationId?: string }) =>
    apiFetch<{ ok: boolean; unreadCount: number }>("/api/notifications/read", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
