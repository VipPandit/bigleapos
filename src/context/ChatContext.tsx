import { createContext, ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, apiUrl, getAuthToken } from "../lib/api";
import {
  ChromeNotifState,
  getChromeNotifStatus,
  isSoundMuted,
  playNotificationSound,
  registerNotificationWorker,
  requestChromeNotifPermission,
  setSoundMuted,
  triggerChromeOsNotification,
  unlockNotificationAudio,
} from "../lib/chromeNotifications";

export type WidgetMode = "minimized" | "dock" | "expanded";

const SEEN_KEY = "bigleap_seen_notif_ids_v1";

function loadSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.slice(-200) : []);
  } catch {
    return new Set();
  }
}

function saveSeenIds(set: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(set).slice(-200)));
  } catch { }
}

interface ChatContextValue {
  user: any;
  mode: WidgetMode;
  setMode: (m: WidgetMode) => void;
  embeddedOpen: boolean;
  setEmbeddedOpen: (open: boolean) => void;
  channels: any[];
  projects: any[];
  teamUsers: any[];
  activeChannelId: string;
  setActiveChannelId: (id: string) => void;
  openDirectChat: (targetUser: { id: string; name: string; role?: string; jobTitle?: string }) => Promise<void>;
  messages: any[];
  loadingMsgs: boolean;
  sseConnected: boolean;
  chromeStatus: { state: ChromeNotifState; isSecure: boolean; localhostUrl: string };
  soundMuted: boolean;
  toggleSoundMuted: () => void;
  requestChromePermission: () => Promise<void>;
  testChromeNotification: () => void;
  openNotificationTarget: (notif: any) => void;
  refreshBootstrap: () => Promise<void>;
  appendMessage: (msg: any) => void;
  unreadNotifications: any[];
  livePopups: any[];
  dismissPopup: (id: string) => void;
  totalBadge: number;
  initialCreateProject: { clientId: string; clientName: string } | null;
  clearInitialCreateProject: () => void;
  onOpenPmTasks?: (clientId?: string) => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({
  user,
  onOpenPmTasks,
  children,
}: {
  user: any;
  onOpenPmTasks?: (clientId?: string) => void;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<WidgetMode>("minimized");
  const [embeddedOpen, setEmbeddedOpen] = useState(false);
  const [channels, setChannels] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [teamUsers, setTeamUsers] = useState<any[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string>("ch-general");
  const [messagesByChannel, setMessagesByChannel] = useState<Record<string, any[]>>({});
  const [loadingChannelId, setLoadingChannelId] = useState<string>("");
  const [sseConnected, setSseConnected] = useState(false);
  const [chromeStatus, setChromeStatus] = useState(() => getChromeNotifStatus());
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [unreadNotifications, setUnreadNotifications] = useState<any[]>([]);
  const [livePopups, setLivePopups] = useState<any[]>([]);
  const [initialCreateProject, setInitialCreateProject] = useState<{
    clientId: string;
    clientName: string;
  } | null>(null);

  const seenNotifIdsRef = useRef<Set<string>>(loadSeenIds());
  const bootstrappedNotifsRef = useRef(false);
  const activeChannelRef = useRef(activeChannelId);
  const chatVisibleRef = useRef(false);
  const sseConnectedRef = useRef(false);
  const skipLoadForChannelRef = useRef<string>("");
  const messagesCacheRef = useRef<Record<string, any[]>>({});

  useEffect(() => {
    messagesCacheRef.current = messagesByChannel;
  }, [messagesByChannel]);

  useEffect(() => {
    sseConnectedRef.current = sseConnected;
  }, [sseConnected]);

  const messages = useMemo(
    () => messagesByChannel[activeChannelId] || [],
    [messagesByChannel, activeChannelId]
  );

  const loadingMsgs = loadingChannelId === activeChannelId && !messagesByChannel[activeChannelId];

  useEffect(() => {
    activeChannelRef.current = activeChannelId;
  }, [activeChannelId]);

  useEffect(() => {
    chatVisibleRef.current = mode !== "minimized" || embeddedOpen;
  }, [mode, embeddedOpen]);

  const totalUnreadMessages = useMemo(
    () => channels.reduce((sum, c) => sum + (Number(c.unreadCount) || 0), 0),
    [channels]
  );
  const taskUnreadCount = useMemo(
    () =>
      unreadNotifications.filter((n) =>
        ["task_assigned", "task_updated", "project_added"].includes(n.type)
      ).length,
    [unreadNotifications]
  );
  const totalBadge = totalUnreadMessages + taskUnreadCount;

  function openNotificationTarget(notif: any) {
    if (!notif) return;
    unlockNotificationAudio();
    if (notif.channelId) {
      setActiveChannelId(notif.channelId);
      if (!embeddedOpen) setMode("dock");
      setChannels((prev) => prev.map((c) => (c.id === notif.channelId ? { ...c, unreadCount: 0 } : c)));
      setUnreadNotifications((prev) => prev.filter((n) => n.channelId !== notif.channelId));
      setLivePopups((prev) => prev.filter((p) => p.channelId !== notif.channelId && p.id !== notif.id));
      api.markNotificationsRead({ channelId: notif.channelId }).catch(() => {});
      if (!channels.some((c) => c.id === notif.channelId)) {
        refreshBootstrap();
      }
      return;
    }
    if (notif.taskId && onOpenPmTasks) {
      onOpenPmTasks(notif.clientId);
      setUnreadNotifications((prev) => prev.filter((n) => n.id !== notif.id));
      setLivePopups((prev) => prev.filter((p) => p.id !== notif.id));
      api.markNotificationsRead({ notificationId: notif.id }).catch(() => {});
    }
  }

  function fireChromeAndToastNotification(notif: any) {
    if (!notif || !notif.id) return;
    if (seenNotifIdsRef.current.has(notif.id)) return;
    seenNotifIdsRef.current.add(notif.id);
    saveSeenIds(seenNotifIdsRef.current);

    playNotificationSound();

    setLivePopups((prev) => [notif, ...prev.filter((x) => x.id !== notif.id)].slice(0, 4));
    setTimeout(() => {
      setLivePopups((prev) => prev.filter((x) => x.id !== notif.id));
    }, 10000);

    triggerChromeOsNotification({
      title: notif.title || "Big Leap OS Notification",
      body: notif.message || "",
      tag: notif.id,
      data: {
        channelId: notif.channelId || "",
        taskId: notif.taskId || "",
        clientId: notif.clientId || "",
      },
      onClick: () => openNotificationTarget(notif),
    });
  }

  function toggleSoundMuted() {
    const next = !soundMuted;
    setSoundMuted(next);
    setSoundMutedState(next);
    if (!next) {
      unlockNotificationAudio();
      playNotificationSound();
    }
  }

  async function requestChromePermission() {
    unlockNotificationAudio();
    await requestChromeNotifPermission();
    setChromeStatus(getChromeNotifStatus());
    window.dispatchEvent(new CustomEvent("bigleap:chrome-status"));
  }

  function testChromeNotification() {
    unlockNotificationAudio();
    playNotificationSound();
    const testNotif = {
      id: `test-${Date.now()}`,
      type: "chat_message",
      actorName: user?.name || "Big Leap Alert",
      projectName: "Team Alert Test",
      title: "Big Leap Test Notification",
      message: "Notification sound aur WhatsApp-style alert popup bilkul sahi kaam kar raha hai!",
      channelId: activeChannelRef.current || "ch-general",
      createdAt: new Date().toISOString(),
    };
    setLivePopups((prev) => [testNotif, ...prev].slice(0, 4));
    setTimeout(() => {
      setLivePopups((prev) => prev.filter((x) => x.id !== testNotif.id));
    }, 8000);
    triggerChromeOsNotification({
      title: testNotif.title,
      body: testNotif.message,
      tag: testNotif.id,
    });
  }

  function appendMessage(msg: any) {
    if (!msg?.id) return;
    const cid = msg.channelId || activeChannelRef.current;
    if (!cid) return;
    setMessagesByChannel((prev) => {
      const existing = prev[cid] || [];
      if (existing.some((m) => m.id === msg.id)) return prev;
      return { ...prev, [cid]: [...existing, msg] };
    });
  }

  async function refreshBootstrap() {
    if (!user?.id) return;
    try {
      const res = await api.getChatBootstrap();
      setChannels(res.channels || []);
      setProjects(res.projects || []);
      setTeamUsers(res.users || []);
      const serverNotifs = res.notifications || [];
      setUnreadNotifications(serverNotifs);

      if (!bootstrappedNotifsRef.current) {
        const now = Date.now();
        for (const n of serverNotifs) {
          const ageMs = n.createdAt ? now - new Date(n.createdAt).getTime() : 999999;
          if (ageMs <= 30000 && !seenNotifIdsRef.current.has(n.id)) {
            fireChromeAndToastNotification(n);
          } else {
            seenNotifIdsRef.current.add(n.id);
          }
        }
        saveSeenIds(seenNotifIdsRef.current);
        bootstrappedNotifsRef.current = true;
      } else {
        for (const n of serverNotifs) {
          if (!seenNotifIdsRef.current.has(n.id)) {
            fireChromeAndToastNotification(n);
          }
        }
      }
    } catch { }
  }

  async function loadMessages(channelId: string) {
    if (!channelId || !user?.id) return;
    if (!messagesCacheRef.current[channelId]) {
      setLoadingChannelId(channelId);
    }
    try {
      const res = await api.getChannelMessages(channelId, true);
      setMessagesByChannel((prev) => ({ ...prev, [channelId]: res.messages || [] }));
      setChannels((prev) => prev.map((c) => (c.id === channelId ? { ...c, unreadCount: 0 } : c)));
    } catch {
      // handled in UI if needed
    } finally {
      setLoadingChannelId((prev) => (prev === channelId ? "" : prev));
    }
  }

  async function openDirectChat(targetUser: { id: string; name: string; role?: string; jobTitle?: string }) {
    if (!targetUser?.id || !user?.id || targetUser.id === String(user.id)) return;
    const pair = [String(user.id), String(targetUser.id)].sort();
    const dmId = `dm-${pair[0]}-${pair[1]}`;

    // Instant 0ms UI switch with optimistic DM entry
    setChannels((prev) => {
      const idx = prev.findIndex((c) => c.id === dmId);
      if (idx !== -1) {
        return prev.map((c) => (c.id === dmId ? { ...c, unreadCount: 0 } : c));
      }
      const optimisticChannel = {
        id: dmId,
        name: targetUser.name,
        rawName: `${user.name} & ${targetUser.name}`,
        slug: `dm-${pair[0].slice(-4)}-${pair[1].slice(-4)}`,
        type: "dm",
        clientId: "",
        clientName: "Direct Message",
        color: "#0ea5e9",
        unreadCount: 0,
        memberCount: 2,
        members: [
          { id: String(user.id), name: user.name, role: user.role, jobTitle: user.jobTitle || "Team Member" },
          { id: String(targetUser.id), name: targetUser.name, role: targetUser.role || "user", jobTitle: targetUser.jobTitle || "Team Member" },
        ],
      };
      return [...prev, optimisticChannel];
    });

    skipLoadForChannelRef.current = dmId;
    if (!messagesCacheRef.current[dmId]) {
      setLoadingChannelId(dmId);
    }
    setActiveChannelId(dmId);

    // Single fast background round-trip returning channel + messages
    try {
      const res = await api.openDirectMessage(targetUser.id);
      const realId = res.channel?.id || dmId;
      if (res.channel) {
        setChannels((prev) => {
          const exists = prev.some((c) => c.id === realId);
          return exists
            ? prev.map((c) => (c.id === realId ? { ...res.channel, unreadCount: 0 } : c))
            : [...prev, { ...res.channel, unreadCount: 0 }];
        });
      }
      if (Array.isArray(res.messages)) {
        setMessagesByChannel((prev) => ({ ...prev, [realId]: res.messages || [] }));
      }
    } catch {
      // retryable via next poll or click
    } finally {
      setLoadingChannelId((prev) => (prev === dmId ? "" : prev));
    }
  }

  useEffect(() => {
    if (!user?.id) return;
    registerNotificationWorker();
    refreshBootstrap();

    const unlockOnGesture = () => unlockNotificationAudio();
    window.addEventListener("pointerdown", unlockOnGesture, { passive: true });
    window.addEventListener("keydown", unlockOnGesture, { passive: true });

    const syncChromeStatus = () => setChromeStatus(getChromeNotifStatus());
    window.addEventListener("bigleap:chrome-status", syncChromeStatus);

    const onSwMsg = (event: MessageEvent) => {
      if (event.data?.type === "bigleap:notif-click") {
        const d = event.data.data || {};
        if (d.channelId) {
          setActiveChannelId(d.channelId);
          setMode("dock");
        } else if (d.taskId && onOpenPmTasks) {
          onOpenPmTasks(d.clientId);
        }
      }
    };
    navigator.serviceWorker?.addEventListener?.("message", onSwMsg);

    const token = getAuthToken();
    let es: EventSource | null = null;
    if (token && typeof EventSource !== "undefined") {
      es = new EventSource(apiUrl(`/api/chat/stream?token=${encodeURIComponent(token)}`));
      es.addEventListener("connected", () => setSseConnected(true));
      es.addEventListener("chat_message", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const msg = payload?.message;
          if (!msg) return;

          if (payload.channelId === activeChannelRef.current && chatVisibleRef.current) {
            appendMessage(msg);
            api.markNotificationsRead({ channelId: payload.channelId }).catch(() => { });
          }
          setChannels((prev) => {
            const hasChannel = prev.some((c) => c.id === payload.channelId);
            if (!hasChannel) {
              refreshBootstrap();
              return prev;
            }
            return prev.map((c) => {
              if (c.id !== payload.channelId) return c;
              const viewing = payload.channelId === activeChannelRef.current && chatVisibleRef.current;
              const isSelf = String(msg.senderUserId) === String(user.id);
              return {
                ...c,
                lastMessageAt: msg.createdAt,
                lastMessageText: msg.text || (msg.attachments?.length ? "📎 Attachment" : ""),
                lastSenderName: msg.senderName,
                unreadCount: viewing || isSelf ? c.unreadCount : (Number(c.unreadCount) || 0) + 1,
              };
            });
          });
        } catch { }
      });
      es.addEventListener("channel_created", () => {
        refreshBootstrap();
      });
      es.addEventListener("notification", (ev: MessageEvent) => {
        try {
          const notif = JSON.parse(ev.data);
          if (!notif?.id) return;
          setUnreadNotifications((prev) => (prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]));
          const viewingSameChannel =
            notif.channelId &&
            notif.channelId === activeChannelRef.current &&
            chatVisibleRef.current &&
            document.visibilityState === "visible";
          if (!viewingSameChannel) {
            fireChromeAndToastNotification(notif);
          } else {
            seenNotifIdsRef.current.add(notif.id);
            saveSeenIds(seenNotifIdsRef.current);
          }
          window.dispatchEvent(new CustomEvent("bigleap:notification", { detail: notif }));
        } catch { }
      });
      es.onerror = () => setSseConnected(false);
    }

    const fallbackInterval = setInterval(() => {
      if (sseConnectedRef.current && !chatVisibleRef.current) return;
      refreshBootstrap();
      if (chatVisibleRef.current && activeChannelRef.current && !sseConnectedRef.current) {
        api
          .getChannelMessages(activeChannelRef.current, true)
          .then((res) =>
            setMessagesByChannel((prev) => ({
              ...prev,
              [activeChannelRef.current]: res.messages || [],
            }))
          )
          .catch(() => { });
      }
    }, 8000);

    return () => {
      es?.close();
      clearInterval(fallbackInterval);
      window.removeEventListener("pointerdown", unlockOnGesture);
      window.removeEventListener("keydown", unlockOnGesture);
      window.removeEventListener("bigleap:chrome-status", syncChromeStatus);
      navigator.serviceWorker?.removeEventListener?.("message", onSwMsg);
    };
  }, [user?.id]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail || {};
      const targetClientId = detail.clientId || "";
      const targetClientName = detail.clientName || "";
      const targetChannelId = detail.channelId || "";

      if (targetChannelId) {
        setActiveChannelId(targetChannelId);
        if (!embeddedOpen) setMode((m) => (m === "minimized" ? "dock" : m));
        return;
      }

      if (targetClientId) {
        const existing = channels.find((c) => c.type === "project" && c.clientId === targetClientId);
        if (existing) {
          setActiveChannelId(existing.id);
          if (!embeddedOpen) setMode((m) => (m === "minimized" ? "dock" : m));
        } else {
          if (!embeddedOpen) setMode("expanded");
          setInitialCreateProject({ clientId: targetClientId, clientName: targetClientName || targetClientId });
        }
      } else if (!embeddedOpen) {
        setMode((m) => (m === "minimized" ? "dock" : m));
      }
    };
    window.addEventListener("bigleap:open-channel", handler);
    return () => window.removeEventListener("bigleap:open-channel", handler);
  }, [channels, embeddedOpen]);

  useEffect(() => {
    if ((mode !== "minimized" || embeddedOpen) && activeChannelId && user?.id) {
      if (skipLoadForChannelRef.current === activeChannelId) {
        skipLoadForChannelRef.current = "";
        return;
      }
      loadMessages(activeChannelId);
    }
  }, [mode, embeddedOpen, activeChannelId, user?.id]);

  return (
    <ChatContext.Provider
      value={{
        user,
        mode,
        setMode,
        embeddedOpen,
        setEmbeddedOpen,
        channels,
        projects,
        teamUsers,
        activeChannelId,
        setActiveChannelId,
        openDirectChat,
        messages,
        loadingMsgs,
        sseConnected,
        chromeStatus,
        soundMuted,
        toggleSoundMuted,
        requestChromePermission,
        testChromeNotification,
        openNotificationTarget,
        refreshBootstrap,
        appendMessage,
        unreadNotifications,
        livePopups,
        dismissPopup: (id: string) => setLivePopups((prev) => prev.filter((x) => x.id !== id)),
        totalBadge,
        initialCreateProject,
        clearInitialCreateProject: () => setInitialCreateProject(null),
        onOpenPmTasks,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useTeamChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useTeamChat must be used inside ChatProvider");
  return ctx;
}

export function useOptionalTeamChat() {
  return useContext(ChatContext);
}
