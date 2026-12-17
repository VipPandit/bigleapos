import { createContext, ReactNode, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, apiUrl, getAuthToken, getTabId } from "../lib/api";
import {
  ChromeNotifState,
  getChromeNotifStatus,
  isSoundMuted,
  playNotificationSound,
  registerNotificationWorker,
  requestChromeNotifPermission,
  setSoundMuted,
  startCallRingtone,
  startTaskAlarmRingtone,
  stopCallRingtone,
  stopTaskAlarmRingtone,
  triggerChromeOsNotification,
  unlockNotificationAudio,
} from "../lib/chromeNotifications";

export type WidgetMode = "minimized" | "dock" | "expanded";
export type CallMode = "audio" | "video" | "screen";

export interface IncomingCallInfo {
  callId: string;
  fromUserId: string;
  fromUserName: string;
  channelId: string;
  channelName: string;
  mode: CallMode;
}

export interface ActiveCallSession {
  callId: string;
  title: string;
  channelId: string;
  isGroup: boolean;
  mode: CallMode;
  startedAt: number;
  connected: boolean;
  micMuted: boolean;
  camOff: boolean;
  screenSharing: boolean;
  targetUserIds: string[];
}

export interface RemoteCallPeer {
  userId: string;
  userName: string;
  stream: MediaStream;
  screenSharing?: boolean;
  micMuted?: boolean;
  videoOff?: boolean;
}

export interface TypingUserInfo {
  userId: string;
  userName: string;
  expiresAt: number;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  ],
};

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
  typingByChannel: Record<string, TypingUserInfo[]>;
  sendTypingStatus: (channelId: string, isTyping: boolean) => void;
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
  updateMessage: (msg: any) => void;
  removeMessage: (channelId: string, messageId: string) => void;
  unreadNotifications: any[];
  livePopups: any[];
  dismissPopup: (id: string) => void;
  totalBadge: number;
  initialCreateProject: { clientId: string; clientName: string } | null;
  clearInitialCreateProject: () => void;
  onOpenPmTasks?: (clientId?: string) => void;
  // Audio / Video / Screen-Share Calling
  incomingCall: IncomingCallInfo | null;
  activeCall: ActiveCallSession | null;
  localCallStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteCallPeers: RemoteCallPeer[];
  callNotice: string;
  clearCallNotice: () => void;
  startCall: (opts: {
    targetUserIds: string[];
    title: string;
    channelId?: string;
    isGroup?: boolean;
    mode: CallMode;
  }) => Promise<void>;
  acceptIncomingCall: (modeOverride?: CallMode) => Promise<void>;
  rejectIncomingCall: () => void;
  endCall: () => void;
  toggleCallAudio: () => void;
  toggleCallVideo: () => Promise<void>;
  toggleCallScreenShare: () => Promise<void>;
  // Personal Per-User Task Reminders & Alarms
  reminders: any[];
  ringingReminders: any[];
  reminderModalOpen: boolean;
  setReminderModalOpen: (open: boolean) => void;
  refreshReminders: () => Promise<void>;
  snoozeReminder: (id: string, minutes?: number) => Promise<void>;
  dismissReminder: (id: string, markDone?: boolean) => Promise<void>;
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
  const [typingByChannel, setTypingByChannel] = useState<Record<string, TypingUserInfo[]>>({});
  const [sseConnected, setSseConnected] = useState(false);
  const [chromeStatus, setChromeStatus] = useState(() => getChromeNotifStatus());
  const [soundMuted, setSoundMutedState] = useState(() => isSoundMuted());
  const [unreadNotifications, setUnreadNotifications] = useState<any[]>([]);
  const [livePopups, setLivePopups] = useState<any[]>([]);
  const [initialCreateProject, setInitialCreateProject] = useState<{
    clientId: string;
    clientName: string;
  } | null>(null);

  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [localCallStream, setLocalCallStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteCallPeers, setRemoteCallPeers] = useState<RemoteCallPeer[]>([]);
  const [callNotice, setCallNotice] = useState("");
  const [reminders, setReminders] = useState<any[]>([]);
  const [ringingReminders, setRingingReminders] = useState<any[]>([]);
  const [reminderModalOpen, setReminderModalOpen] = useState(false);

  const firedAlarmKeysRef = useRef<Set<string>>(new Set());
  const remindersRef = useRef<any[]>([]);
  remindersRef.current = reminders;

  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const localCallStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const incomingCallRef = useRef<IncomingCallInfo | null>(null);
  const handleCallSignalRef = useRef<(sig: any) => void>(() => {});

  const seenNotifIdsRef = useRef<Set<string>>(loadSeenIds());
  const bootstrappedNotifsRef = useRef(false);
  const activeChannelRef = useRef(activeChannelId);
  const chatVisibleRef = useRef(false);
  const sseConnectedRef = useRef(false);
  const skipLoadForChannelRef = useRef<string>("");
  const messagesCacheRef = useRef<Record<string, any[]>>({});
  const lastTypingSentRef = useRef<{ channelId: string; at: number; isTyping: boolean }>({
    channelId: "",
    at: 0,
    isTyping: false,
  });
  const typingIdleTimerRef = useRef<number | null>(null);

  function sendTypingStatus(channelId: string, isTyping: boolean) {
    if (!channelId || !user?.id) return;
    const now = Date.now();
    if (typingIdleTimerRef.current) {
      window.clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }

    if (isTyping) {
      const prev = lastTypingSentRef.current;
      if (!prev.isTyping || prev.channelId !== channelId || now - prev.at >= 1800) {
        lastTypingSentRef.current = { channelId, at: now, isTyping: true };
        api.sendTyping(channelId, true).catch(() => {});
      }
      typingIdleTimerRef.current = window.setTimeout(() => {
        lastTypingSentRef.current = { channelId, at: Date.now(), isTyping: false };
        api.sendTyping(channelId, false).catch(() => {});
      }, 3200);
    } else if (lastTypingSentRef.current.isTyping) {
      lastTypingSentRef.current = { channelId, at: now, isTyping: false };
      api.sendTyping(channelId, false).catch(() => {});
    }
  }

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

    const isTaskAlert = ["task_assigned", "task_updated", "project_added"].includes(notif.type);
    const isMention = typeof notif.title === "string" && notif.title.toLowerCase().includes("tagged you");
    playNotificationSound(isTaskAlert ? "task" : isMention ? "mention" : "message");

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
      playNotificationSound("message");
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
    playNotificationSound("task");
    const testNotif = {
      id: `test-${Date.now()}`,
      type: "chat_message",
      actorName: user?.name || "Big Leap Alert",
      projectName: "Team Alert Test",
      title: "Big Leap Test Notification",
      message: "Notification sound and WhatsApp-style alert popup are working properly!",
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

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  function showTransientCallNotice(msg: string) {
    setCallNotice(msg);
    window.setTimeout(() => {
      setCallNotice((prev) => (prev === msg ? "" : prev));
    }, 4500);
  }

  function stopStreamTracks(stream: MediaStream | null) {
    if (!stream) return;
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {}
    });
  }

  function cleanupCallResources() {
    stopCallRingtone();
    peersRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {}
    });
    peersRef.current.clear();
    pendingIceRef.current.clear();
    remoteStreamsRef.current.clear();
    stopStreamTracks(localCallStreamRef.current);
    stopStreamTracks(localScreenStreamRef.current);
    localCallStreamRef.current = null;
    localScreenStreamRef.current = null;
    activeCallRef.current = null;
    setLocalCallStream(null);
    setLocalScreenStream(null);
    setRemoteCallPeers([]);
    setActiveCall(null);
  }

  async function acquireMedia(wantAudio: boolean, wantVideo: boolean): Promise<MediaStream> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return new MediaStream();
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: wantAudio, video: wantVideo });
    } catch {
      if (wantVideo && wantAudio) {
        try {
          return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } catch {}
      }
      return new MediaStream();
    }
  }

  function removePeer(peerId: string) {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {}
      peersRef.current.delete(peerId);
    }
    pendingIceRef.current.delete(peerId);
    remoteStreamsRef.current.delete(peerId);
    setRemoteCallPeers((prev) => prev.filter((p) => p.userId !== peerId));
  }

  function ensurePeerConnection(peerId: string, peerName: string, callId: string): RTCPeerConnection {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioTrack = localCallStreamRef.current?.getAudioTracks()[0] || null;
    const screenTrack = localScreenStreamRef.current?.getVideoTracks()[0] || null;
    const camTrack = localCallStreamRef.current?.getVideoTracks()[0] || null;
    const activeVideoTrack = screenTrack || camTrack;

    if (audioTrack && localCallStreamRef.current) {
      pc.addTrack(audioTrack, localCallStreamRef.current);
    }
    if (activeVideoTrack) {
      const ownerStream =
        screenTrack && localScreenStreamRef.current
          ? localScreenStreamRef.current
          : localCallStreamRef.current || new MediaStream([activeVideoTrack]);
      pc.addTrack(activeVideoTrack, ownerStream);
    }

    pc.onicecandidate = (ev) => {
      if (!ev.candidate || !activeCallRef.current) return;
      api
        .sendCallSignal({
          callId,
          signalType: "rtc_ice",
          targetUserIds: [peerId],
          channelId: activeCallRef.current.channelId,
          payload: ev.candidate.toJSON(),
        })
        .catch(() => {});
    };

    pc.ontrack = (ev) => {
      let stream = remoteStreamsRef.current.get(peerId);
      if (!stream) {
        stream = ev.streams?.[0] || new MediaStream();
        remoteStreamsRef.current.set(peerId, stream);
      }
      if (!stream.getTracks().some((t) => t.id === ev.track.id)) {
        stream.addTrack(ev.track);
      }
      setActiveCall((prev) => (prev ? { ...prev, connected: true } : prev));
      setRemoteCallPeers((prev) => {
        const exists = prev.some((p) => p.userId === peerId);
        const clonedStream = new MediaStream(stream!.getTracks());
        if (exists) {
          return prev.map((p) =>
            p.userId === peerId ? { ...p, userName: peerName || p.userName, stream: clonedStream } : p
          );
        }
        return [...prev, { userId: peerId, userName: peerName || "Teammate", stream: clonedStream }];
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setActiveCall((prev) => (prev ? { ...prev, connected: true } : prev));
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        removePeer(peerId);
      }
    };

    peersRef.current.set(peerId, pc);
    return pc;
  }

  async function flushPendingIce(peerId: string, pc: RTCPeerConnection) {
    const queued = pendingIceRef.current.get(peerId) || [];
    pendingIceRef.current.delete(peerId);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {}
    }
  }

  async function createAndSendOffer(peerId: string, peerName: string, callId: string) {
    const pc = ensurePeerConnection(peerId, peerName, callId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await api.sendCallSignal({
      callId,
      signalType: "rtc_offer",
      targetUserIds: [peerId],
      channelId: activeCallRef.current?.channelId || "",
      mode: activeCallRef.current?.mode || "audio",
      payload: {
        sdp: pc.localDescription,
        screenSharing: Boolean(localScreenStreamRef.current),
        micMuted: Boolean(activeCallRef.current?.micMuted),
      },
    });
  }

  async function startCall({
    targetUserIds,
    title,
    channelId = "",
    isGroup = false,
    mode: callMode,
  }: {
    targetUserIds: string[];
    title: string;
    channelId?: string;
    isGroup?: boolean;
    mode: CallMode;
  }) {
    if (!user?.id) return;
    unlockNotificationAudio();
    if (activeCallRef.current) {
      showTransientCallNotice("Please end the current call first.");
      return;
    }

    const targets = targetUserIds.map(String).filter((id) => id && id !== String(user.id));
    if (targets.length === 0 && !channelId) {
      showTransientCallNotice("No recipients available for this call.");
      return;
    }

    let screenStream: MediaStream | null = null;
    if (callMode === "screen") {
      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      } catch {
        showTransientCallNotice("Screen sharing permission was cancelled.");
        return;
      }
    }

    const media = await acquireMedia(true, callMode === "video");
    const callId = `call-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    localCallStreamRef.current = media;
    setLocalCallStream(media);

    if (screenStream) {
      localScreenStreamRef.current = screenStream;
      setLocalScreenStream(screenStream);
      const track = screenStream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          void toggleCallScreenShare();
        };
      }
    }

    const session: ActiveCallSession = {
      callId,
      title: title || "Team Call",
      channelId,
      isGroup,
      mode: callMode,
      startedAt: Date.now(),
      connected: false,
      micMuted: media.getAudioTracks().length === 0,
      camOff: callMode !== "video" || media.getVideoTracks().length === 0,
      screenSharing: Boolean(screenStream),
      targetUserIds: targets,
    };
    activeCallRef.current = session;
    setActiveCall(session);

    try {
      await api.sendCallSignal({
        callId,
        signalType: "call_invite",
        targetUserIds: targets,
        channelId,
        channelName: title,
        mode: callMode,
        payload: { isGroup },
      });
    } catch (err: any) {
      cleanupCallResources();
      showTransientCallNotice(err?.message || "Could not start the call.");
    }
  }

  async function acceptIncomingCall(modeOverride?: CallMode) {
    const inc = incomingCallRef.current;
    if (!inc || !user?.id) return;
    unlockNotificationAudio();
    stopCallRingtone();
    setIncomingCall(null);

    const chosenMode: CallMode = modeOverride || inc.mode || "audio";
    const wantVideo = chosenMode === "video";
    let screenStream: MediaStream | null = null;
    if (chosenMode === "screen") {
      try {
        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      } catch {}
    }

    const media = await acquireMedia(true, wantVideo);
    localCallStreamRef.current = media;
    setLocalCallStream(media);
    if (screenStream) {
      localScreenStreamRef.current = screenStream;
      setLocalScreenStream(screenStream);
    }

    const isGroup = Boolean(inc.channelId && !inc.channelId.startsWith("dm-"));
    const session: ActiveCallSession = {
      callId: inc.callId,
      title: inc.channelName || inc.fromUserName || "Team Call",
      channelId: inc.channelId,
      isGroup,
      mode: chosenMode,
      startedAt: Date.now(),
      connected: false,
      micMuted: media.getAudioTracks().length === 0,
      camOff: !wantVideo || media.getVideoTracks().length === 0,
      screenSharing: Boolean(screenStream),
      targetUserIds: [inc.fromUserId],
    };
    activeCallRef.current = session;
    setActiveCall(session);

    await api
      .sendCallSignal({
        callId: inc.callId,
        signalType: "call_accept",
        targetUserIds: isGroup ? [] : [inc.fromUserId],
        channelId: isGroup ? inc.channelId : "",
        mode: chosenMode,
      })
      .catch(() => {});
  }

  function rejectIncomingCall() {
    const inc = incomingCallRef.current;
    stopCallRingtone();
    setIncomingCall(null);
    if (!inc) return;
    api
      .sendCallSignal({
        callId: inc.callId,
        signalType: "call_reject",
        targetUserIds: [inc.fromUserId],
        channelId: inc.channelId,
      })
      .catch(() => {});
  }

  function endCall() {
    const current = activeCallRef.current;
    if (current) {
      const peerIds = Array.from(peersRef.current.keys());
      const targets = Array.from(new Set([...peerIds, ...current.targetUserIds]));
      api
        .sendCallSignal({
          callId: current.callId,
          signalType: "call_end",
          targetUserIds: current.isGroup ? [] : targets,
          channelId: current.isGroup ? current.channelId : "",
        })
        .catch(() => {});
    }
    cleanupCallResources();
  }

  function toggleCallAudio() {
    const stream = localCallStreamRef.current;
    const current = activeCallRef.current;
    if (!current) return;
    const nextMuted = !current.micMuted;
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    const next = { ...current, micMuted: nextMuted };
    activeCallRef.current = next;
    setActiveCall(next);
  }

  async function toggleCallVideo() {
    const current = activeCallRef.current;
    if (!current) return;
    const stream = localCallStreamRef.current || new MediaStream();
    let videoTrack = stream.getVideoTracks()[0] || null;

    if (!videoTrack && current.camOff) {
      const cam = await acquireMedia(false, true);
      const newTrack = cam.getVideoTracks()[0];
      if (!newTrack) {
        showTransientCallNotice("Camera access denied.");
        return;
      }
      stream.addTrack(newTrack);
      localCallStreamRef.current = stream;
      setLocalCallStream(new MediaStream(stream.getTracks()));
      videoTrack = newTrack;

      for (const [peerId, pc] of peersRef.current.entries()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender && !current.screenSharing) {
          await sender.replaceTrack(videoTrack);
        } else if (!sender) {
          pc.addTrack(videoTrack, stream);
          await createAndSendOffer(peerId, "", current.callId);
        }
      }
      const next = { ...current, camOff: false, mode: current.screenSharing ? current.mode : ("video" as CallMode) };
      activeCallRef.current = next;
      setActiveCall(next);
      return;
    }

    const nextCamOff = !current.camOff;
    if (videoTrack) videoTrack.enabled = !nextCamOff;
    const next = { ...current, camOff: nextCamOff };
    activeCallRef.current = next;
    setActiveCall(next);
  }

  async function toggleCallScreenShare() {
    const current = activeCallRef.current;
    if (!current) return;

    if (current.screenSharing) {
      stopStreamTracks(localScreenStreamRef.current);
      localScreenStreamRef.current = null;
      setLocalScreenStream(null);

      const camTrack = !current.camOff ? localCallStreamRef.current?.getVideoTracks()[0] || null : null;
      for (const pc of peersRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(camTrack).catch(() => {});
        }
      }
      const next = { ...current, screenSharing: false };
      activeCallRef.current = next;
      setActiveCall(next);

      const peerIds = Array.from(peersRef.current.keys());
      if (peerIds.length > 0) {
        api
          .sendCallSignal({
            callId: current.callId,
            signalType: "call_participant_update",
            targetUserIds: peerIds,
            payload: { screenSharing: false },
          })
          .catch(() => {});
      }
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenTrack.onended = () => {
        if (activeCallRef.current?.screenSharing) {
          void toggleCallScreenShare();
        }
      };

      localScreenStreamRef.current = displayStream;
      setLocalScreenStream(displayStream);

      for (const [peerId, pc] of peersRef.current.entries()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
          await createAndSendOffer(peerId, "", current.callId);
        }
      }

      const next = { ...current, screenSharing: true };
      activeCallRef.current = next;
      setActiveCall(next);

      const peerIds = Array.from(peersRef.current.keys());
      if (peerIds.length > 0) {
        api
          .sendCallSignal({
            callId: current.callId,
            signalType: "call_participant_update",
            targetUserIds: peerIds,
            payload: { screenSharing: true },
          })
          .catch(() => {});
      }
    } catch {
      showTransientCallNotice("Screen sharing was cancelled or blocked.");
    }
  }

  handleCallSignalRef.current = async (sig: any) => {
    if (!sig?.callId || !sig?.signalType || !user?.id) return;
    if (String(sig.fromUserId) === String(user.id)) return;

    const currentCall = activeCallRef.current;

    if (sig.signalType === "call_invite") {
      if (currentCall || incomingCallRef.current) {
        api
          .sendCallSignal({
            callId: sig.callId,
            signalType: "call_reject",
            targetUserIds: [sig.fromUserId],
            payload: { reason: "busy" },
          })
          .catch(() => {});
        return;
      }
      const inc: IncomingCallInfo = {
        callId: sig.callId,
        fromUserId: String(sig.fromUserId),
        fromUserName: sig.fromUserName || "Teammate",
        channelId: sig.channelId || "",
        channelName: sig.channelName || sig.fromUserName || "Team Call",
        mode: (sig.mode as CallMode) || "audio",
      };
      setIncomingCall(inc);
      startCallRingtone();
      triggerChromeOsNotification({
        title: `Incoming ${inc.mode === "video" ? "Video" : inc.mode === "screen" ? "Screen Share" : "Voice"} Call`,
        body: `${inc.fromUserName} is calling${inc.channelName ? ` (${inc.channelName})` : ""}`,
        tag: `call-${inc.callId}`,
      });
      return;
    }

    if (sig.signalType === "call_reject") {
      if (currentCall && currentCall.callId === sig.callId && !currentCall.isGroup && !currentCall.connected) {
        cleanupCallResources();
        showTransientCallNotice(
          sig.payload?.reason === "busy"
            ? `${sig.fromUserName} is currently busy on another call.`
            : `${sig.fromUserName} declined the call.`
        );
      }
      return;
    }

    if (sig.signalType === "call_end") {
      if (incomingCallRef.current?.callId === sig.callId) {
        stopCallRingtone();
        setIncomingCall(null);
      }
      if (currentCall && currentCall.callId === sig.callId) {
        removePeer(String(sig.fromUserId));
        if (!currentCall.isGroup || peersRef.current.size === 0) {
          cleanupCallResources();
          showTransientCallNotice(`${sig.fromUserName || "Call"} ended.`);
        }
      }
      return;
    }

    if (!currentCall || currentCall.callId !== sig.callId) return;

    if (sig.signalType === "call_accept") {
      await createAndSendOffer(String(sig.fromUserId), sig.fromUserName || "Teammate", sig.callId);
      setActiveCall((prev) =>
        prev
          ? {
              ...prev,
              connected: true,
              targetUserIds: Array.from(new Set([...prev.targetUserIds, String(sig.fromUserId)])),
            }
          : prev
      );
      return;
    }

    if (sig.signalType === "rtc_offer" && sig.payload?.sdp) {
      const peerId = String(sig.fromUserId);
      const pc = ensurePeerConnection(peerId, sig.fromUserName || "Teammate", sig.callId);
      await pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
      await flushPendingIce(peerId, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await api.sendCallSignal({
        callId: sig.callId,
        signalType: "rtc_answer",
        targetUserIds: [peerId],
        channelId: currentCall.channelId,
        payload: { sdp: pc.localDescription },
      });
      if (sig.payload?.screenSharing !== undefined) {
        setRemoteCallPeers((prev) =>
          prev.map((p) => (p.userId === peerId ? { ...p, screenSharing: Boolean(sig.payload.screenSharing) } : p))
        );
      }
      setActiveCall((prev) => (prev ? { ...prev, connected: true } : prev));
      return;
    }

    if (sig.signalType === "rtc_answer" && sig.payload?.sdp) {
      const peerId = String(sig.fromUserId);
      const pc = peersRef.current.get(peerId);
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
        await flushPendingIce(peerId, pc);
      }
      return;
    }

    if (sig.signalType === "rtc_ice" && sig.payload) {
      const peerId = String(sig.fromUserId);
      const pc = peersRef.current.get(peerId);
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(sig.payload));
        } catch {}
      } else {
        const list = pendingIceRef.current.get(peerId) || [];
        list.push(sig.payload);
        pendingIceRef.current.set(peerId, list);
      }
      return;
    }

    if (sig.signalType === "call_participant_update") {
      const peerId = String(sig.fromUserId);
      setRemoteCallPeers((prev) =>
        prev.map((p) =>
          p.userId === peerId
            ? { ...p, screenSharing: Boolean(sig.payload?.screenSharing) }
            : p
        )
      );
    }
  };

  useEffect(() => {
    const onBeforeUnload = () => {
      if (activeCallRef.current) {
        endCall();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      cleanupCallResources();
    };
  }, []);

  function updateMessage(msg: any) {
    if (!msg?.id) return;
    const cid = msg.channelId || activeChannelRef.current;
    if (!cid) return;
    setMessagesByChannel((prev) => {
      const existing = prev[cid] || [];
      if (!existing.some((m) => m.id === msg.id)) return prev;
      return {
        ...prev,
        [cid]: existing.map((m) => (m.id === msg.id ? { ...m, ...msg } : m)),
      };
    });
  }

  function removeMessage(channelId: string, messageId: string) {
    if (!messageId) return;
    const cid = channelId || activeChannelRef.current;
    if (!cid) return;
    setMessagesByChannel((prev) => {
      const existing = prev[cid];
      if (!existing) return prev;
      return {
        ...prev,
        [cid]: existing.filter((m) => m.id !== messageId),
      };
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
      const nextChannels = res.channels || [];
      setChannels(nextChannels);
      if (
        activeChannelRef.current &&
        nextChannels.length > 0 &&
        !nextChannels.some((c: any) => c.id === activeChannelRef.current)
      ) {
        setActiveChannelId(nextChannels[0]?.id || "ch-general");
      }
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
      const selfOnline = teamUsers.find((u) => String(u.id) === String(user.id))?.online ?? true;
      const peerOnline = teamUsers.find((u) => String(u.id) === String(targetUser.id))?.online ?? false;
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
          { id: String(user.id), name: user.name, role: user.role, jobTitle: user.jobTitle || "Team Member", online: selfOnline },
          { id: String(targetUser.id), name: targetUser.name, role: targetUser.role || "user", jobTitle: targetUser.jobTitle || "Team Member", online: peerOnline },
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

  async function refreshReminders() {
    if (!user?.id) return;
    try {
      const res = await api.getReminders();
      const list = Array.isArray(res?.reminders) ? res.reminders : [];
      setReminders(list);
      const alreadyRinging = list.filter((r: any) => r.status === "ringing");
      if (alreadyRinging.length > 0) {
        for (const r of alreadyRinging) {
          triggerAlarmForReminder(r, false);
        }
      }
    } catch {}
  }

  function triggerAlarmForReminder(rem: any, showChrome = true) {
    if (!rem?.id) return;
    const key = `${rem.id}@${rem.remindAt || ""}`;
    const isNewFire = !firedAlarmKeysRef.current.has(key);
    if (isNewFire) {
      firedAlarmKeysRef.current.add(key);
    }

    setRingingReminders((prev) => (prev.some((x) => x.id === rem.id) ? prev : [...prev, rem]));
    startTaskAlarmRingtone();

    if (isNewFire && showChrome) {
      const timeLabel = `${rem.hour12}:${String(rem.minute || 0).padStart(2, "0")} ${rem.ampm}`;
      void triggerChromeOsNotification({
        title: `⏰ Task Reminder: ${rem.title}`,
        body: `${rem.dateStr} • ${timeLabel}${rem.note ? ` — ${rem.note}` : ""}`,
        tag: `reminder-${rem.id}`,
        requireInteraction: true,
        onClick: () => setReminderModalOpen(true),
      });
    }
  }

  async function snoozeReminder(id: string, minutes = 5) {
    setRingingReminders((prev) => {
      const next = prev.filter((x) => x.id !== id);
      if (next.length === 0) stopTaskAlarmRingtone();
      return next;
    });
    try {
      await api.updateReminder(id, { action: "snooze", minutes });
      await refreshReminders();
    } catch {}
  }

  async function dismissReminder(id: string, markDone = true) {
    setRingingReminders((prev) => {
      const next = prev.filter((x) => x.id !== id);
      if (next.length === 0) stopTaskAlarmRingtone();
      return next;
    });
    try {
      await api.updateReminder(id, { action: markDone ? "done" : "dismiss" });
      await refreshReminders();
    } catch {}
  }

  useEffect(() => {
    if (ringingReminders.length === 0) {
      stopTaskAlarmRingtone();
    }
  }, [ringingReminders.length]);

  useEffect(() => {
    if (!user?.id) return;
    registerNotificationWorker();
    refreshBootstrap();
    void refreshReminders();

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
    const tabId = getTabId();
    let es: EventSource | null = null;
    let bootstrapSyncTimer: number | null = null;

    const syncOnlineIdsSnapshot = (onlineIdsRaw: any[]) => {
      if (!Array.isArray(onlineIdsRaw)) return;
      const onlineSet = new Set(onlineIdsRaw.map(String));
      setTeamUsers((prev) =>
        prev.map((u) => ({
          ...u,
          online: onlineSet.has(String(u.id)) || String(u.id) === String(user.id),
        }))
      );
      setChannels((prev) =>
        prev.map((c) => {
          if (!Array.isArray(c.members)) return c;
          return {
            ...c,
            members: c.members.map((m: any) => ({
              ...m,
              online: onlineSet.has(String(m.id)) || String(m.id) === String(user.id),
            })),
          };
        })
      );
    };

    const connectSse = () => {
      if (!token || typeof EventSource === "undefined") return;
      if (es && es.readyState !== EventSource.CLOSED) return;
      if (es) es.close();
      es = new EventSource(
        apiUrl(`/api/chat/stream?token=${encodeURIComponent(token)}&tabId=${encodeURIComponent(tabId)}`)
      );
      es.addEventListener("connected", (ev: MessageEvent) => {
        setSseConnected(true);
        try {
          const payload = JSON.parse(ev.data || "{}");
          if (Array.isArray(payload?.onlineUserIds)) {
            syncOnlineIdsSnapshot(payload.onlineUserIds);
          }
        } catch {}
      });
      es.addEventListener("chat_typing", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data || "{}");
          const cid = String(payload?.channelId || "");
          const uid = String(payload?.userId || "");
          const uname = String(payload?.userName || "Team");
          const isTyping = Boolean(payload?.isTyping);
          if (!cid || !uid || uid === String(user.id)) return;
          setTypingByChannel((prev) => {
            const list = (prev[cid] || []).filter((t) => t.userId !== uid && t.expiresAt > Date.now());
            const nextList = isTyping ? [...list, { userId: uid, userName: uname, expiresAt: Date.now() + 4200 }] : list;
            return { ...prev, [cid]: nextList };
          });
        } catch {}
      });
      es.addEventListener("workspace_updated", (ev: MessageEvent) => {
        try {
          const detail = JSON.parse(ev.data || "{}");
          window.dispatchEvent(new CustomEvent("bigleap:workspace-updated", { detail }));
          const ent = String(detail?.entity || "");
          if (ent === "reminders") {
            void refreshReminders();
          }
          if (ent === "users" || ent === "clients" || ent === "chat") {
            if (bootstrapSyncTimer) window.clearTimeout(bootstrapSyncTimer);
            bootstrapSyncTimer = window.setTimeout(() => {
              bootstrapSyncTimer = null;
              void refreshBootstrap();
            }, 350);
          }
        } catch {}
      });
      es.addEventListener("task_reminder_alarm", (ev: MessageEvent) => {
        try {
          const rem = JSON.parse(ev.data || "{}");
          if (!rem?.id || String(rem.userId) !== String(user.id)) return;
          triggerAlarmForReminder(rem, true);
          void refreshReminders();
        } catch {}
      });
      es.addEventListener("chat_message", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const msg = payload?.message;
          if (!msg) return;
          const senderUid = String(msg.senderUserId || "");
          if (senderUid && payload.channelId) {
            setTypingByChannel((prev) => {
              const list = prev[payload.channelId];
              if (!list || list.length === 0) return prev;
              return { ...prev, [payload.channelId]: list.filter((t) => t.userId !== senderUid) };
            });
          }

          if (payload.channelId === activeChannelRef.current && chatVisibleRef.current) {
            appendMessage(msg);
            api.markNotificationsRead({ channelId: payload.channelId }).catch(() => { });
            if (String(msg.senderUserId) !== String(user.id)) {
              api.markChannelSeen(payload.channelId).catch(() => {});
            }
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
      es.addEventListener("chat_message_updated", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload?.message) {
            updateMessage(payload.message);
          }
        } catch {}
      });
      es.addEventListener("chat_message_deleted", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload?.messageId && payload?.channelId) {
            removeMessage(payload.channelId, payload.messageId);
            setChannels((prev) =>
              prev.map((c) =>
                c.id === payload.channelId
                  ? {
                      ...c,
                      lastMessageAt: payload.lastMessageAt ?? c.lastMessageAt,
                      lastMessageText: payload.lastMessageText ?? c.lastMessageText,
                      lastSenderName: payload.lastSenderName ?? c.lastSenderName,
                    }
                  : c
              )
            );
          }
        } catch {}
      });
      es.addEventListener("chat_seen", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const cid = payload?.channelId;
          const viewerId = String(payload?.viewerUserId || "");
          if (!cid || !viewerId) return;
          setMessagesByChannel((prev) => {
            const list = prev[cid];
            if (!list) return prev;
            return {
              ...prev,
              [cid]: list.map((m) => {
                const seen = Array.isArray(m.seenBy) ? m.seenBy.map(String) : [];
                if (seen.includes(viewerId)) return m;
                return { ...m, seenBy: [...seen, viewerId] };
              }),
            };
          });
        } catch {}
      });
      es.addEventListener("call_signal", (ev: MessageEvent) => {
        try {
          const sig = JSON.parse(ev.data);
          handleCallSignalRef.current(sig);
        } catch {}
      });
      es.addEventListener("user_presence", (ev: MessageEvent) => {
        try {
          const p = JSON.parse(ev.data);
          const uid = String(p?.userId || "");
          if (!uid) return;
          const online = Boolean(p.online);
          const lastSeenAt = p.lastSeenAt || new Date().toISOString();
          setTeamUsers((prev) =>
            prev.map((u) => (String(u.id) === uid ? { ...u, online, lastSeenAt } : u))
          );
          setChannels((prev) =>
            prev.map((c) => {
              if (!Array.isArray(c.members)) return c;
              let touched = false;
              const nextMembers = c.members.map((m: any) => {
                if (String(m.id) !== uid) return m;
                touched = true;
                return { ...m, online, lastSeenAt };
              });
              return touched ? { ...c, members: nextMembers } : c;
            })
          );
        } catch {}
      });
      es.addEventListener("channel_created", () => {
        refreshBootstrap();
      });
      es.addEventListener("channel_updated", (ev: MessageEvent) => {
        try {
          const updated = JSON.parse(ev.data || "{}");
          if (updated?.id) {
            setChannels((prev) => {
              const exists = prev.some((c) => c.id === updated.id);
              return exists
                ? prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
                : [...prev, updated];
            });
          } else {
            refreshBootstrap();
          }
        } catch {
          refreshBootstrap();
        }
      });
      es.addEventListener("channel_removed", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data || "{}");
          const removedId = String(payload?.channelId || "");
          if (removedId) {
            setChannels((prev) => prev.filter((c) => c.id !== removedId));
            if (activeChannelRef.current === removedId) {
              setActiveChannelId("ch-general");
            }
          }
        } catch {}
        refreshBootstrap();
      });
      es.addEventListener("notification", (ev: MessageEvent) => {
        try {
          const notif = JSON.parse(ev.data);
          if (!notif?.id) return;
          const viewingSameChannel =
            notif.channelId &&
            notif.channelId === activeChannelRef.current &&
            chatVisibleRef.current &&
            document.visibilityState === "visible";
          if (!viewingSameChannel) {
            setUnreadNotifications((prev) => (prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]));
          }
          // Always trigger sound, popup, and Chrome notification for incoming messages—even when the active chat window is open
          fireChromeAndToastNotification(notif);
          window.dispatchEvent(new CustomEvent("bigleap:notification", { detail: notif }));
        } catch { }
      });
      es.onerror = () => setSseConnected(false);
    };

    connectSse();
    api.sendPresence(true).then((r) => {
      if (Array.isArray(r?.onlineUserIds)) syncOnlineIdsSnapshot(r.onlineUserIds);
    }).catch(() => {});

    // Keep presence fresh every 18s & drop expired typing indicators every 1s
    const presenceInterval = setInterval(() => {
      api.sendPresence(true).then((r) => {
        if (Array.isArray(r?.onlineUserIds)) syncOnlineIdsSnapshot(r.onlineUserIds);
      }).catch(() => {});
      if (!es || es.readyState === EventSource.CLOSED) {
        connectSse();
      }
    }, 18000);

    const typingPruneInterval = setInterval(() => {
      const now = Date.now();
      setTypingByChannel((prev) => {
        let changed = false;
        const next: Record<string, TypingUserInfo[]> = {};
        for (const [cid, list] of Object.entries(prev)) {
          const filtered = list.filter((t) => t.expiresAt > now);
          if (filtered.length !== list.length) changed = true;
          if (filtered.length > 0) next[cid] = filtered;
        }
        return changed ? next : prev;
      });
    }, 1000);

    // 1-second local precision clock so per-user task alarms ring at the EXACT minute & second
    const alarmClockInterval = setInterval(() => {
      const nowMs = Date.now();
      for (const rem of remindersRef.current) {
        if (!rem?.id || rem.status === "done" || rem.triggered) continue;
        if (rem.status !== "pending" && rem.status !== "snoozed") continue;
        const dueMs = rem.remindAt ? new Date(rem.remindAt).getTime() : NaN;
        if (Number.isFinite(dueMs) && dueMs <= nowMs) {
          triggerAlarmForReminder(rem, true);
        }
      }
    }, 1000);

    const onLocalRemindersSync = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.entity === "reminders") {
        void refreshReminders();
      }
    };
    window.addEventListener("bigleap:workspace-updated", onLocalRemindersSync);

    const onVisibilityWake = () => {
      if (document.visibilityState === "visible") {
        api.sendPresence(true).then((r) => {
          if (Array.isArray(r?.onlineUserIds)) syncOnlineIdsSnapshot(r.onlineUserIds);
        }).catch(() => {});
        connectSse();
        void refreshBootstrap();
      }
    };
    const onNetworkOnline = () => {
      api.sendPresence(true).catch(() => {});
      connectSse();
      void refreshBootstrap();
    };
    const sendOfflineBeacon = () => {
      const t = getAuthToken();
      if (!t || typeof navigator.sendBeacon !== "function") return;
      try {
        navigator.sendBeacon(
          apiUrl(`/api/chat/presence?token=${encodeURIComponent(t)}`),
          new Blob([JSON.stringify({ tabId, online: false })], { type: "application/json" })
        );
      } catch {}
    };

    document.addEventListener("visibilitychange", onVisibilityWake);
    window.addEventListener("online", onNetworkOnline);
    window.addEventListener("pagehide", sendOfflineBeacon);
    window.addEventListener("beforeunload", sendOfflineBeacon);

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
      stopTaskAlarmRingtone();
      clearInterval(fallbackInterval);
      clearInterval(presenceInterval);
      clearInterval(typingPruneInterval);
      clearInterval(alarmClockInterval);
      window.removeEventListener("bigleap:workspace-updated", onLocalRemindersSync);
      if (bootstrapSyncTimer) window.clearTimeout(bootstrapSyncTimer);
      if (typingIdleTimerRef.current) window.clearTimeout(typingIdleTimerRef.current);
      document.removeEventListener("visibilitychange", onVisibilityWake);
      window.removeEventListener("online", onNetworkOnline);
      window.removeEventListener("pagehide", sendOfflineBeacon);
      window.removeEventListener("beforeunload", sendOfflineBeacon);
      window.removeEventListener("pointerdown", unlockOnGesture);
      window.removeEventListener("keydown", unlockOnGesture);
      window.removeEventListener("bigleap:chrome-status", syncChromeStatus);
      navigator.serviceWorker?.removeEventListener?.("message", onSwMsg);
    };
  }, [user?.id]);

  useEffect(() => {
    const onUserUpdated = () => {
      void refreshBootstrap();
    };
    window.addEventListener("bigleap:user-updated", onUserUpdated);
    return () => window.removeEventListener("bigleap:user-updated", onUserUpdated);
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
        typingByChannel,
        sendTypingStatus,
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
        updateMessage,
        removeMessage,
        unreadNotifications,
        livePopups,
        dismissPopup: (id: string) => setLivePopups((prev) => prev.filter((x) => x.id !== id)),
        totalBadge,
        initialCreateProject,
        clearInitialCreateProject: () => setInitialCreateProject(null),
        onOpenPmTasks,
        incomingCall,
        activeCall,
        localCallStream,
        localScreenStream,
        remoteCallPeers,
        callNotice,
        clearCallNotice: () => setCallNotice(""),
        startCall,
        acceptIncomingCall,
        rejectIncomingCall,
        endCall,
        toggleCallAudio,
        toggleCallVideo,
        toggleCallScreenShare,
        reminders,
        ringingReminders,
        reminderModalOpen,
        setReminderModalOpen,
        refreshReminders,
        snoozeReminder,
        dismissReminder,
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
