import { useEffect, useMemo, useRef, useState } from "react";
import { api, withAuthToken } from "../lib/api";
import { ChromeNotifState } from "../lib/chromeNotifications";
import { openImageLightbox } from "./ImageLightbox";
import {
  AtSign,
  Bell,
  BellOff,
  CheckCheck,
  Clipboard,
  Download,
  FileText,
  Film,
  Forward,
  Hash,
  Maximize2,
  Minimize2,
  Minus,
  MonitorUp,
  Music,
  Paperclip,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  Reply,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥"];

const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  {
    label: "Popular",
    emojis: ["👍", "❤️", "😂", "🔥", "✅", "🚀", "🎉", "👏", "🙏", "👀", "💯", "👌", "🙌", "✨", "⚡", "🥳"],
  },
  {
    label: "Faces",
    emojis: ["😀", "😁", "😊", "😉", "😍", "🤩", "😎", "🤔", "😮", "😢", "😅", "🤣", "🙃", "😇", "🤝", "🫶"],
  },
  {
    label: "Work",
    emojis: ["📌", "📅", "📢", "💡", "🎬", "📸", "📊", "📝", "💼", "⏰", "🔗", "📎", "💬", "🔔", "⭐", "🏆"],
  },
];

function escapeRegExp(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderMessageWithMentions(text: string, isMine: boolean, usersList: any[]) {
  if (!text) return null;
  const knownNames = Array.from(
    new Set(
      [
        "everyone",
        "channel",
        ...(usersList || []).map((u) => String(u?.name || "").trim()).filter(Boolean),
      ].sort((a, b) => b.length - a.length)
    )
  );
  const patternParts = [
    "https?:\\/\\/[^\\s<>\"']+",
    "www\\.[^\\s<>\"']+",
    ...knownNames.map((n) => `@${escapeRegExp(n)}`),
    "@[a-zA-Z0-9_.-]+",
  ];
  const regex = new RegExp(`(${patternParts.join("|")})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^(https?:\/\/|www\.)/i.test(part)) {
      const trailingMatch = part.match(/([.,!?;:)\]]+)$/);
      const cleanUrl = trailingMatch ? part.slice(0, -trailingMatch[1].length) : part;
      const trailing = trailingMatch ? trailingMatch[1] : "";
      const href = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
      return (
        <span key={idx}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-sky-700 hover:text-sky-900 underline decoration-sky-600/70 font-medium break-all"
          >
            {cleanUrl}
          </a>
          {trailing}
        </span>
      );
    }
    if (part.startsWith("@") && part.length > 1) {
      return (
        <span
          key={idx}
          className={`inline-block px-1 py-0.2 rounded font-semibold ${
            isMine ? "bg-emerald-200/80 text-emerald-950" : "bg-indigo-100 text-indigo-800"
          }`}
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function formatBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const INDIA_TIMEZONE = "Asia/Kolkata";

function formatIndiaTime(ms: number) {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: INDIA_TIMEZONE,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
}

function formatTime(iso?: string) {
  if (!iso) return "";
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  return formatIndiaTime(ms);
}

function formatWhatsAppPresence(online?: boolean): {
  isOnline: boolean;
  label: string;
  shortLabel: string;
} {
  if (online) {
    return { isOnline: true, label: "Online", shortLabel: "Online" };
  }
  return { isOnline: false, label: "Offline", shortLabel: "Offline" };
}

export function TeamChatPanel({
  user,
  variant,
  channels,
  projects,
  teamUsers,
  activeChannelId,
  onSelectChannel,
  onOpenDirectChat,
  messages,
  typingByChannel = {},
  onTypingChange,
  loadingMsgs,
  sseConnected,
  chromeStatus,
  soundMuted,
  onToggleSound,
  onRequestChrome,
  onTestChrome,
  onRefresh,
  onAppendMessage,
  onUpdateMessage,
  onDeleteMessage,
  onStartCall,
  onModeChange,
  initialCreateProject,
  onClearInitialCreateProject,
}: {
  user: any;
  variant: "dock" | "expanded" | "page";
  channels: any[];
  projects: any[];
  teamUsers: any[];
  activeChannelId: string;
  onSelectChannel: (id: string) => void;
  onOpenDirectChat: (targetUser: { id: string; name: string; role?: string; jobTitle?: string }) => Promise<void> | void;
  messages: any[];
  typingByChannel?: Record<string, Array<{ userId: string; userName: string }>>;
  onTypingChange?: (channelId: string, isTyping: boolean) => void;
  loadingMsgs: boolean;
  sseConnected: boolean;
  chromeStatus: { state: ChromeNotifState; isSecure: boolean; localhostUrl: string };
  soundMuted?: boolean;
  onToggleSound?: () => void;
  onRequestChrome: () => void;
  onTestChrome: () => void;
  onRefresh: () => Promise<void> | void;
  onAppendMessage: (msg: any) => void;
  onUpdateMessage?: (msg: any) => void;
  onDeleteMessage?: (channelId: string, messageId: string) => void;
  onStartCall?: (opts: {
    targetUserIds: string[];
    title: string;
    channelId?: string;
    isGroup?: boolean;
    mode: "audio" | "video" | "screen";
  }) => Promise<void> | void;
  onModeChange?: (mode: "minimized" | "dock" | "expanded") => void;
  initialCreateProject?: { clientId: string; clientName: string } | null;
  onClearInitialCreateProject?: () => void;
}) {
  const isAdmin = user?.role === "super_admin" || user?.role === "admin";
  const showSidebar = variant === "expanded" || variant === "page";

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [draggingOver, setDraggingOver] = useState(false);
  const [chatError, setChatError] = useState("");
  const [showMembersBar, setShowMembersBar] = useState(false);
  const [brokenMediaIds, setBrokenMediaIds] = useState<Record<string, boolean>>({});
  const [downloadingId, setDownloadingId] = useState<string>("");
  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTab, setEmojiTab] = useState(0);
  const [callMenuOpen, setCallMenuOpen] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{
    messageId: string;
    senderName: string;
    text: string;
    attachmentName: string;
  } | null>(null);
  const [editingMsg, setEditingMsg] = useState<{ id: string; text: string } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState("");
  const [reactPickerMsgId, setReactPickerMsgId] = useState("");
  const [forwardingMsg, setForwardingMsg] = useState<any | null>(null);
  const [forwardSearch, setForwardSearch] = useState("");
  const [forwardChannelIds, setForwardChannelIds] = useState<string[]>([]);
  const [forwardUserIds, setForwardUserIds] = useState<string[]>([]);
  const [forwardingBusy, setForwardingBusy] = useState(false);
  const [mentionState, setMentionState] = useState<{
    query: string;
    startIndex: number;
    endIndex: number;
  } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [channelForm, setChannelForm] = useState({
    mode: "custom" as "custom" | "project" | "general",
    clientId: "",
    customProjectName: "",
    name: "",
    description: "",
    memberUserIds: [] as string[],
  });
  const [updatingMembers, setUpdatingMembers] = useState(false);
  const [editChannelOpen, setEditChannelOpen] = useState(false);
  const [editChannelForm, setEditChannelForm] = useState({ name: "", customProjectName: "" });
  const [savingChannelEdit, setSavingChannelEdit] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiPopoverRef = useRef<HTMLDivElement | null>(null);
  const callMenuRef = useRef<HTMLDivElement | null>(null);
  const messageElRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || channels[0] || null,
    [channels, activeChannelId]
  );

  const activeDmPeer = useMemo(() => {
    if (!activeChannel || activeChannel.type !== "dm") return null;
    const memberOther = Array.isArray(activeChannel.members)
      ? activeChannel.members.find((m: any) => String(m.id) !== String(user?.id))
      : null;
    const matchedTeam =
      (memberOther && teamUsers.find((u) => String(u.id) === String(memberOther.id))) ||
      teamUsers.find((u) => u.name === activeChannel.name);
    return matchedTeam || memberOther || null;
  }, [activeChannel, teamUsers, user?.id]);

  const activeDmPresence = useMemo(() => {
    if (!activeDmPeer) return null;
    return formatWhatsAppPresence(Boolean(activeDmPeer.online));
  }, [activeDmPeer]);

  const activeChannelOnlineCount = useMemo(() => {
    const members = Array.isArray(activeChannel?.members) && activeChannel.members.length > 0
      ? activeChannel.members
      : teamUsers;
    return members.filter((m: any) => {
      const liveUser = teamUsers.find((u) => String(u.id) === String(m.id));
      return Boolean(liveUser?.online ?? m.online);
    }).length;
  }, [activeChannel?.members, teamUsers]);

  const activeChannelTypers = useMemo(() => {
    const cid = activeChannel?.id;
    if (!cid) return [];
    return (typingByChannel?.[cid] || []).filter((t) => String(t.userId) !== String(user?.id));
  }, [typingByChannel, activeChannel?.id, user?.id]);

  const activeChannelTypingText = useMemo(() => {
    if (activeChannelTypers.length === 0) return "";
    if (activeChannel?.type === "dm") return "typing...";
    if (activeChannelTypers.length === 1) return `${activeChannelTypers[0].userName} is typing...`;
    return `${activeChannelTypers[0].userName} & ${activeChannelTypers.length - 1} other typing...`;
  }, [activeChannelTypers, activeChannel?.type]);

  const sortedChannels = useMemo(() => {
    return [...channels].sort((a, b) => {
      const ua = Number(a.unreadCount) || 0;
      const ub = Number(b.unreadCount) || 0;
      if ((ua > 0) !== (ub > 0)) return ub > 0 ? 1 : -1;
      const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }, [channels]);

  const unreadPriorityChannels = useMemo(
    () => sortedChannels.filter((c) => (Number(c.unreadCount) || 0) > 0),
    [sortedChannels]
  );

  const projectChannels = useMemo(
    () => sortedChannels.filter((c) => c.type === "project" || c.type === "custom"),
    [sortedChannels]
  );
  const generalChannels = useMemo(
    () => sortedChannels.filter((c) => c.type === "general"),
    [sortedChannels]
  );
  const dmChannels = useMemo(
    () => sortedChannels.filter((c) => c.type === "dm"),
    [sortedChannels]
  );

  const sortedDmUsers = useMemo(() => {
    const others = teamUsers.filter((u) => String(u.id) !== String(user?.id));
    return others
      .map((u) => {
        const existingDm = dmChannels.find(
          (d) =>
            (Array.isArray(d.members) && d.members.some((m: any) => String(m.id) === String(u.id))) ||
            d.name === u.name
        );
        return { userObj: u, existingDm };
      })
      .sort((a, b) => {
        const ua = Number(a.existingDm?.unreadCount) || 0;
        const ub = Number(b.existingDm?.unreadCount) || 0;
        if ((ua > 0) !== (ub > 0)) return ub > 0 ? 1 : -1;
        const ta = a.existingDm?.lastMessageAt ? new Date(a.existingDm.lastMessageAt).getTime() : 0;
        const tb = b.existingDm?.lastMessageAt ? new Date(b.existingDm.lastMessageAt).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return String(a.userObj.name || "").localeCompare(String(b.userObj.name || ""));
      });
  }, [teamUsers, dmChannels, user?.id]);

  // Preview URLs for pending image files
  const pendingPreviews = useMemo(
    () =>
      pendingFiles.map((f) => ({
        file: f,
        isImage: f.type.startsWith("image/"),
        isVideo: f.type.startsWith("video/"),
        objectUrl: f.type.startsWith("image/") ? URL.createObjectURL(f) : "",
      })),
    [pendingFiles]
  );

  useEffect(() => {
    return () => {
      pendingPreviews.forEach((p) => p.objectUrl && URL.revokeObjectURL(p.objectUrl));
    };
  }, [pendingPreviews]);

  useEffect(() => {
    if (initialCreateProject) {
      setChannelForm({
        mode: initialCreateProject.clientId ? "project" : "custom",
        clientId: initialCreateProject.clientId || "",
        customProjectName: initialCreateProject.clientName || "",
        name: initialCreateProject.clientName || initialCreateProject.clientId || "",
        description: `Channel for ${initialCreateProject.clientName || initialCreateProject.clientId}`,
        memberUserIds: teamUsers.filter((u) => u.id !== user?.id).map((u) => String(u.id)),
      });
      setCreateChannelOpen(true);
      onClearInitialCreateProject?.();
    }
  }, [initialCreateProject]);

  useEffect(() => {
    setEditChannelOpen(false);
  }, [activeChannelId]);

  useEffect(() => {
    const syncComposerHeight = () => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = "auto";
      const halfScreen = Math.max(180, Math.floor(window.innerHeight * 0.5));
      const maxPx = variant === "dock" ? Math.min(240, halfScreen) : halfScreen;
      const nextHeight = Math.min(el.scrollHeight, maxPx);
      el.style.height = `${nextHeight}px`;
      el.style.overflowY = el.scrollHeight > maxPx ? "auto" : "hidden";
    };
    syncComposerHeight();
    window.addEventListener("resize", syncComposerHeight);
    return () => window.removeEventListener("resize", syncComposerHeight);
  }, [draft, activeChannelId, variant]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeChannelId]);

  useEffect(() => {
    if (!emojiOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      if (emojiPopoverRef.current && !emojiPopoverRef.current.contains(ev.target as Node)) {
        setEmojiOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [emojiOpen]);

  const allTagCandidates = useMemo(() => {
    const channelMemberIds = new Set(
      (activeChannel?.members || []).map((m: any) => String(m.id || m._id || ""))
    );
    const list = teamUsers
      .filter((u) => String(u.id) !== String(user?.id))
      .map((u) => ({
        id: String(u.id),
        name: String(u.name || "").trim(),
        subtitle: u.jobTitle || (u.role === "super_admin" || u.role === "admin" ? "Admin" : "Member"),
        inChannel: channelMemberIds.has(String(u.id)),
      }))
      .filter((u) => u.name)
      .sort((a, b) => Number(b.inChannel) - Number(a.inChannel) || a.name.localeCompare(b.name));

    if (activeChannel?.type !== "dm") {
      list.push({
        id: "everyone",
        name: "everyone",
        subtitle: "Notify all channel members",
        inChannel: true,
      });
    }
    return list;
  }, [teamUsers, activeChannel?.members, activeChannel?.type, user?.id]);

  const filteredMentionCandidates = useMemo(() => {
    if (!mentionState) return [];
    const q = mentionState.query.trim().toLowerCase();
    if (!q) return allTagCandidates;
    return allTagCandidates.filter(
      (c) => c.name.toLowerCase().includes(q) || String(c.subtitle || "").toLowerCase().includes(q)
    );
  }, [mentionState, allTagCandidates]);

  function updateMentionTrigger(value: string, cursorPos: number) {
    const beforeCursor = value.slice(0, cursorPos);
    const match = beforeCursor.match(/(^|\s)@([^@\n]{0,28})$/);
    if (!match) {
      setMentionState(null);
      return;
    }
    const query = match[2] || "";
    const atIndex = cursorPos - query.length - 1;
    const qLower = query.trim().toLowerCase();
    const hasMatches =
      !qLower ||
      allTagCandidates.some(
        (c) => c.name.toLowerCase().includes(qLower) || String(c.subtitle || "").toLowerCase().includes(qLower)
      );
    if (!hasMatches) {
      setMentionState(null);
      return;
    }
    setMentionState({ query, startIndex: atIndex, endIndex: cursorPos });
    setMentionIndex(0);
  }

  function insertMention(tagName: string) {
    if (!mentionState) return;
    const before = draft.slice(0, mentionState.startIndex);
    const after = draft.slice(mentionState.endIndex);
    const insertion = `@${tagName} `;
    const nextValue = `${before}${insertion}${after}`;
    const nextCursor = before.length + insertion.length;
    setDraft(nextValue);
    setMentionState(null);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const nextValue = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    const nextCursor = start + emoji.length;
    setDraft(nextValue);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  function openMentionManually() {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const prevChar = start > 0 ? draft[start - 1] : "";
    const prefix = prevChar && !/\s/.test(prevChar) ? " @" : "@";
    const nextValue = `${draft.slice(0, start)}${prefix}${draft.slice(end)}`;
    const nextCursor = start + prefix.length;
    setEmojiOpen(false);
    setDraft(nextValue);
    setMentionState({ query: "", startIndex: nextCursor - 1, endIndex: nextCursor });
    setMentionIndex(0);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  useEffect(() => {
    setReplyingTo(null);
    setEditingMsg(null);
    setMentionState(null);
    setCallMenuOpen(false);
    setReactPickerMsgId("");
    setForwardingMsg(null);
  }, [activeChannelId]);

  function openForwardModal(m: any) {
    if (!m?.id) return;
    setReactPickerMsgId("");
    setForwardingMsg(m);
    setForwardSearch("");
    setForwardChannelIds([]);
    setForwardUserIds([]);
  }

  async function handleSubmitForward(e: React.FormEvent) {
    e.preventDefault();
    if (!forwardingMsg?.id || forwardingBusy) return;
    if (forwardChannelIds.length === 0 && forwardUserIds.length === 0) return;

    setForwardingBusy(true);
    setChatError("");
    try {
      const res = await api.forwardChatMessage(forwardingMsg.id, {
        targetChannelIds: forwardChannelIds,
        targetUserIds: forwardUserIds,
      });
      setForwardingMsg(null);
      setForwardChannelIds([]);
      setForwardUserIds([]);
      await onRefresh();
      if (Array.isArray(res?.targetChannelIds) && res.targetChannelIds.length === 1) {
        onSelectChannel(res.targetChannelIds[0]);
      }
    } catch (err: any) {
      setChatError(err?.message || "Could not forward message");
    } finally {
      setForwardingBusy(false);
    }
  }

  useEffect(() => {
    if (!reactPickerMsgId) return;
    const onDocDown = () => setReactPickerMsgId("");
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [reactPickerMsgId]);

  async function handleReactToMessage(messageId: string, emoji: string) {
    setReactPickerMsgId("");
    try {
      const res = await api.reactToChatMessage(messageId, emoji);
      if (res?.message) onUpdateMessage?.(res.message);
    } catch (err: any) {
      setChatError(err?.message || "Reaction update failed");
    }
  }

  async function handleDeleteMessage(m: any) {
    if (!m?.id) return;
    if (!window.confirm("Delete this message?")) return;
    setChatError("");
    try {
      await api.deleteChatMessage(m.id);
      if (editingMsg?.id === m.id) {
        setEditingMsg(null);
        setDraft("");
      }
      if (replyingTo?.messageId === m.id) {
        setReplyingTo(null);
      }
      if (forwardingMsg?.id === m.id) {
        setForwardingMsg(null);
      }
      onDeleteMessage?.(m.channelId || activeChannel?.id || "", m.id);
      void onRefresh();
    } catch (err: any) {
      setChatError(err?.message || "Could not delete message");
    }
  }

  useEffect(() => {
    if (!callMenuOpen) return;
    const onDocDown = (ev: MouseEvent) => {
      if (callMenuRef.current && !callMenuRef.current.contains(ev.target as Node)) {
        setCallMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [callMenuOpen]);

  function startReply(m: any) {
    if (!m?.id) return;
    setEditingMsg(null);
    setReplyingTo({
      messageId: m.id,
      senderName: m.senderName || "Team",
      text: m.text || "",
      attachmentName: m.attachments?.[0]?.originalName || "",
    });
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function startEdit(m: any) {
    if (!m?.id) return;
    setReplyingTo(null);
    setPendingFiles([]);
    setEditingMsg({ id: m.id, text: m.text || "" });
    setDraft(m.text || "");
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const len = (m.text || "").length;
        el.setSelectionRange(len, len);
      }
    });
  }

  function scrollToMessage(messageId: string) {
    const target = messageElRefs.current[messageId];
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === messageId ? "" : prev));
    }, 1800);
  }

  function getChannelCallTargets(): { targetUserIds: string[]; title: string; isGroup: boolean } {
    if (!activeChannel) {
      return {
        targetUserIds: teamUsers.filter((u) => String(u.id) !== String(user?.id)).map((u) => String(u.id)),
        title: "Team Call",
        isGroup: true,
      };
    }
    const members = Array.isArray(activeChannel.members) ? activeChannel.members : [];
    let targetIds = members
      .map((m: any) => String(m.id || m._id || ""))
      .filter((id: string) => id && id !== String(user?.id));
    if (targetIds.length === 0) {
      targetIds = teamUsers.filter((u) => String(u.id) !== String(user?.id)).map((u) => String(u.id));
    }
    const isGroup = activeChannel.type !== "dm";
    const title = isGroup ? `#${activeChannel.slug || activeChannel.name}` : activeChannel.name || "Direct Call";
    return { targetUserIds: targetIds, title, isGroup };
  }

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list || []);
    if (incoming.length === 0) return;
    setEditingMsg(null);
    setPendingFiles((prev) => [...prev, ...incoming].slice(0, 10));
  }

  function namePastedScreenshot(file: File, idx = 0): File {
    const isGeneric = !file.name || /^image\.(png|jpe?g|webp|gif)$/i.test(file.name) || file.name === "blob";
    if (!isGeneric) return file;
    const ext = (file.type.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "") || "png";
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "-");
    return new File([file], `screenshot-${stamp}${idx > 0 ? `-${idx + 1}` : ""}.${ext}`, {
      type: file.type || "image/png",
    });
  }

  function handleClipboardPaste(e: React.ClipboardEvent) {
    const cd = e.clipboardData;
    if (!cd) return;
    const pastedImages: File[] = [];
    if (cd.items && cd.items.length > 0) {
      for (let i = 0; i < cd.items.length; i++) {
        const item = cd.items[i];
        if (item.kind === "file") {
          const f = item.getAsFile();
          if (f) pastedImages.push(namePastedScreenshot(f, pastedImages.length));
        }
      }
    }
    if (pastedImages.length === 0 && cd.files && cd.files.length > 0) {
      for (let i = 0; i < cd.files.length; i++) {
        const f = cd.files[i];
        if (f) pastedImages.push(namePastedScreenshot(f, pastedImages.length));
      }
    }
    if (pastedImages.length > 0) {
      if (!cd.getData("text/plain")) {
        e.preventDefault();
      }
      addFiles(pastedImages);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }

  async function handlePasteScreenshotClick() {
    setChatError("");
    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === "function") {
        const items = await navigator.clipboard.read();
        const files: File[] = [];
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith("image/"));
          if (imageType) {
            const blob = await item.getType(imageType);
            const ext = (imageType.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "") || "png";
            const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, "-");
            files.push(new File([blob], `screenshot-${stamp}.${ext}`, { type: imageType }));
          }
        }
        if (files.length > 0) {
          addFiles(files);
          requestAnimationFrame(() => textareaRef.current?.focus());
          return;
        }
      }
    } catch {
      // Fallback below to Ctrl+V prompt
    }
    textareaRef.current?.focus();
    setChatError("Copy a screenshot and press Ctrl+V (or Cmd+V) here to attach it instantly!");
  }

  async function handleSend(e?: React.FormEvent) {
    e?.preventDefault();
    if (!activeChannel?.id || sending) return;
    const text = draft.trim();

    if (editingMsg) {
      if (!text) return;
      setSending(true);
      setChatError("");
      try {
        const res = await api.editChatMessage(editingMsg.id, text);
        setDraft("");
        onTypingChange?.(activeChannel.id, false);
        setEditingMsg(null);
        setEmojiOpen(false);
        setMentionState(null);
        if (res?.message) onUpdateMessage?.(res.message);
        void onRefresh();
      } catch (err: any) {
        setChatError(err?.message || "Failed to edit message");
      } finally {
        setSending(false);
      }
      return;
    }

    if (!text && pendingFiles.length === 0) return;

    setSending(true);
    setChatError("");
    try {
      let res: any;
      if (pendingFiles.length > 0) {
        res = await api.uploadChatFiles(activeChannel.id, pendingFiles, text, "", replyingTo);
      } else {
        res = await api.sendChannelMessage(activeChannel.id, { text, replyTo: replyingTo });
      }
      setDraft("");
      onTypingChange?.(activeChannel.id, false);
      setPendingFiles([]);
      setReplyingTo(null);
      setEmojiOpen(false);
      setMentionState(null);
      if (res?.message) onAppendMessage(res.message);
      setSending(false);
      void onRefresh();
      return;
    } catch (err: any) {
      setChatError(err?.message || "Failed to send message / file");
    } finally {
      setSending(false);
    }
  }

  function openCreateChannelModal(defaultMode: "custom" | "project" = "custom") {
    const firstProj = projects[0] || null;
    const otherUserIds = teamUsers.filter((u) => String(u.id) !== String(user?.id)).map((u) => String(u.id));
    setChannelForm({
      mode: defaultMode,
      clientId: defaultMode === "project" ? firstProj?.id || "" : "",
      customProjectName: "",
      name: defaultMode === "project" ? firstProj?.name || "" : "",
      description: "",
      memberUserIds: defaultMode === "project" ? otherUserIds : [],
    });
    setCreateChannelOpen(true);
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!channelForm.name.trim()) return;
    setCreatingChannel(true);
    setChatError("");
    try {
      const otherUsers = teamUsers.filter((u) => String(u.id) !== String(user?.id)).map((u) => String(u.id));
      const selectedSet = new Set(channelForm.memberUserIds.map(String));
      const excludedIds =
        channelForm.mode === "project" ? otherUsers.filter((uid) => !selectedSet.has(uid)) : [];
      const res = await api.createChatChannel({
        name: channelForm.name.trim(),
        type: channelForm.mode,
        clientId: channelForm.mode === "project" ? channelForm.clientId || undefined : undefined,
        customProjectName:
          channelForm.mode === "project"
            ? channelForm.customProjectName.trim() || undefined
            : channelForm.mode === "custom"
            ? channelForm.customProjectName.trim() || undefined
            : undefined,
        description: channelForm.description.trim(),
        memberUserIds: channelForm.memberUserIds,
        excludedUserIds: excludedIds,
      });
      setCreateChannelOpen(false);
      setChannelForm({
        mode: "custom",
        clientId: "",
        customProjectName: "",
        name: "",
        description: "",
        memberUserIds: [],
      });
      await onRefresh();
      if (res.channel?.id) onSelectChannel(res.channel.id);
    } catch (err: any) {
      setChatError(err?.message || "Could not create channel");
    } finally {
      setCreatingChannel(false);
    }
  }

  async function handleRemoveChannelMember(userId: string) {
    if (!activeChannel?.id || updatingMembers) return;
    setUpdatingMembers(true);
    setChatError("");
    try {
      await api.updateChannelMembers(activeChannel.id, { removeUserIds: [userId] });
      await onRefresh();
      if (String(userId) === String(user?.id)) {
        setShowMembersBar(false);
        onSelectChannel("ch-general");
      }
    } catch (err: any) {
      setChatError(err?.message || "Could not remove user from channel");
    } finally {
      setUpdatingMembers(false);
    }
  }

  async function handleAddChannelMember(userId: string) {
    if (!activeChannel?.id || updatingMembers) return;
    setUpdatingMembers(true);
    setChatError("");
    try {
      await api.updateChannelMembers(activeChannel.id, { addUserIds: [userId] });
      await onRefresh();
    } catch (err: any) {
      setChatError(err?.message || "Could not add user to channel");
    } finally {
      setUpdatingMembers(false);
    }
  }

  async function handleSaveChannelMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChannel?.id || !editChannelForm.name.trim() || savingChannelEdit) return;
    setSavingChannelEdit(true);
    setChatError("");
    try {
      await api.updateChatChannel(activeChannel.id, {
        name: editChannelForm.name.trim(),
        customProjectName: editChannelForm.customProjectName.trim(),
      });
      setEditChannelOpen(false);
      await onRefresh();
    } catch (err: any) {
      setChatError(err?.message || "Could not update channel details");
    } finally {
      setSavingChannelEdit(false);
    }
  }

  function handleOpenDm(targetUser: { id: string; name: string; role?: string; jobTitle?: string }) {
    setCreateChannelOpen(false);
    setChatError("");
    onOpenDirectChat(targetUser);
  }

  async function handleDownloadAttachment(att: any, dlUrl: string) {
    setDownloadingId(att.id);
    setChatError("");
    try {
      const res = await fetch(dlUrl);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData?.error === "Chat file not found"
            ? `"${att.originalName || "File"}" was uploaded before cloud backup enabled. Re-upload to store permanently.`
            : errData?.error || `Download failed (${res.status})`
        );
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = att.originalName || "file";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 1500);
    } catch (err: any) {
      if (/^https?:\/\//i.test(dlUrl)) {
        window.open(dlUrl, "_blank", "noopener,noreferrer");
      } else {
        setChatError(err?.message || "Could not download file");
      }
    } finally {
      setDownloadingId("");
    }
  }

  return (
    <div
      className="flex flex-col md:flex-row w-full h-full min-h-0 overflow-hidden bg-white relative"
      onPaste={handleClipboardPaste}
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingOver(false);
        if (e.dataTransfer?.files?.length) {
          addFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Drag-and-drop overlay */}
      {draggingOver && (
        <div className="absolute inset-0 z-40 bg-indigo-950/80 backdrop-blur-xs flex items-center justify-center p-6 pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-emerald-400 bg-slate-900/90 px-8 py-6 text-center text-white space-y-2">
            <Upload className="h-8 w-8 text-emerald-400 mx-auto" />
            <div className="text-sm font-bold">Drop Image, Video, PDF or Any File Here</div>
            <div className="text-xs text-slate-300">Max 10 files • up to 100MB each</div>
          </div>
        </div>
      )}

      {/* SIDEBAR (Expanded Popup & Full-Page Dashboard Tab) */}
      {showSidebar && (
        <aside className="w-full md:w-72 shrink-0 bg-slate-950 text-slate-200 flex flex-col min-h-0 max-h-56 md:max-h-none border-b md:border-b-0 md:border-r border-slate-800 overflow-hidden">
          <div className="p-3.5 border-b border-slate-800 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">Team Chat OS</div>
                <div className="text-[10px] text-emerald-400">
                  {sseConnected ? "● Live Connected" : "● Sync Active"}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openCreateChannelModal("custom")}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
              title="Create Custom or Project Channel"
            >
              <Plus className="h-3.5 w-3.5" /> Channel
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4 text-xs">
            {unreadPriorityChannels.length > 0 && (
              <div>
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center justify-between">
                  <span>New / Unread Messages</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px]">
                    {unreadPriorityChannels.length}
                  </span>
                </div>
                <div className="space-y-1">
                  {unreadPriorityChannels.map((c) => (
                    <button
                      key={`unread-${c.id}`}
                      type="button"
                      onClick={() => {
                        onSelectChannel(c.id);
                        setCreateChannelOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg border transition-colors ${
                        activeChannel?.id === c.id
                          ? "bg-emerald-600/30 border-emerald-400/50 text-white font-semibold"
                          : "bg-emerald-950/60 border-emerald-500/30 text-emerald-100 hover:bg-emerald-900/60"
                      }`}
                    >
                      <div className="min-w-0 text-left pr-2">
                        <div className="truncate font-semibold flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
                          <span className="truncate">
                            {c.type === "dm" ? c.name : `#${c.slug || c.name}`}
                          </span>
                        </div>
                        {c.lastMessageText && (
                          <div className="text-[10px] text-emerald-200/80 truncate mt-0.5">
                            {c.lastSenderName ? `${c.lastSenderName}: ` : ""}{c.lastMessageText}
                          </div>
                        )}
                      </div>
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-extrabold shrink-0">
                        {c.unreadCount}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Workspace Channels
              </div>
              {generalChannels.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectChannel(c.id);
                    setCreateChannelOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-colors ${
                    activeChannel?.id === c.id
                      ? "bg-emerald-600/20 text-white font-semibold"
                      : "text-slate-300 hover:bg-slate-900"
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Hash className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">{c.name}</span>
                  </span>
                  {c.unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold">
                      {c.unreadCount}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div>
              <div className="px-2 pb-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Project & Custom Channels ({projectChannels.length})
                </span>
                <button
                  type="button"
                  onClick={() => openCreateChannelModal("custom")}
                  className="text-[10px] text-emerald-400 hover:underline font-semibold"
                >
                  + New
                </button>
              </div>
              {projectChannels.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-slate-500">
                  No project/custom channel yet. Click + New!
                </div>
              ) : (
                projectChannels.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectChannel(c.id);
                      setCreateChannelOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg transition-colors ${
                      activeChannel?.id === c.id
                        ? "bg-indigo-600/25 text-white font-semibold"
                        : "text-slate-300 hover:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.color || (c.type === "custom" ? "#7c3aed" : "#6366f1") }}
                      />
                      <div className="min-w-0 text-left">
                        <div className="truncate">#{c.slug || c.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {c.clientName ? `${c.clientName} • ` : "Custom • "}
                          {c.memberCount} members
                        </div>
                      </div>
                    </div>
                    {c.unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-bold">
                        {c.unreadCount}
                      </span>
                    )}
                  </button>
                ))
              )}
            </div>

            <div>
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Direct Team Chat ({sortedDmUsers.length})
              </div>
              <div className="space-y-0.5">
                {sortedDmUsers.map(({ userObj: u, existingDm }) => {
                  const active = existingDm && activeChannel?.id === existingDm.id;
                  const unread = Number(existingDm?.unreadCount) || 0;
                  const presence = formatWhatsAppPresence(Boolean(u.online));
                  const pair = [String(user?.id || ""), String(u.id)].sort();
                  const dmChannelId = existingDm?.id || `dm-${pair[0]}-${pair[1]}`;
                  const isTypingInDm = (typingByChannel?.[dmChannelId] || []).some(
                    (t) => String(t.userId) === String(u.id)
                  );
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleOpenDm(u)}
                      title={isTypingInDm ? "typing..." : presence.label}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg transition-colors ${
                        active
                          ? "bg-sky-600/25 text-white font-semibold"
                          : unread > 0
                          ? "bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20"
                          : "text-slate-300 hover:bg-slate-900"
                      }`}
                    >
                      <div className="min-w-0 text-left flex items-center gap-2 pr-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            isTypingInDm || presence.isOnline
                              ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]"
                              : "bg-slate-500"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className={`truncate flex items-center gap-1.5 ${unread > 0 ? "font-bold text-white" : ""}`}>
                            <span className="truncate">{u.name}</span>
                          </div>
                          <div className="text-[10px] truncate max-w-[155px] flex items-center gap-1">
                            {isTypingInDm ? (
                              <span className="text-emerald-400 font-semibold animate-pulse">typing...</span>
                            ) : (
                              <>
                                <span className={presence.isOnline ? "text-emerald-400 font-semibold" : "text-slate-400"}>
                                  {presence.shortLabel}
                                </span>
                                {existingDm?.lastMessageText && (
                                  <span className="text-slate-400 truncate">• {existingDm.lastMessageText}</span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      {unread > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-extrabold shrink-0">
                          {unread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* MAIN CHAT COLUMN (min-h-0 & overflow-hidden prevents clipping/overflow) */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-white">
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="h-8 w-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0"
              style={{ backgroundColor: activeChannel?.color || "#10b981" }}
            >
              {activeChannel?.type === "dm" ? <UserCheck className="h-4 w-4" /> : <Hash className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate flex items-center gap-1.5">
                <span className="truncate">
                  {activeChannel
                    ? activeChannel.type === "dm"
                      ? activeChannel.name
                      : `#${activeChannel.slug || activeChannel.name}`
                    : "#general"}
                </span>
                {activeChannel?.clientName && (activeChannel.type === "project" || activeChannel.type === "custom") && (
                  <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-medium truncate">
                    {activeChannel.clientName}
                  </span>
                )}
              </div>
              {activeChannel?.type === "dm" && activeDmPresence ? (
                <div className="text-[10px] inline-flex items-center gap-1.5 truncate max-w-full">
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      activeChannelTypers.length > 0 || activeDmPresence.isOnline
                        ? "bg-emerald-400 animate-pulse"
                        : "bg-slate-400"
                    }`}
                  />
                  <span
                    className={`truncate ${
                      activeChannelTypers.length > 0 || activeDmPresence.isOnline
                        ? "text-emerald-300 font-semibold"
                        : "text-slate-300"
                    }`}
                  >
                    {activeChannelTypingText || activeDmPresence.label}
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowMembersBar((v) => !v)}
                  className="text-[10px] text-slate-300 hover:text-white inline-flex items-center gap-1 truncate max-w-full"
                >
                  <Users className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {activeChannelTypingText ? (
                      <span className="text-emerald-300 font-semibold animate-pulse">{activeChannelTypingText}</span>
                    ) : (
                      <>
                        {activeChannelOnlineCount > 0 ? `${activeChannelOnlineCount} online • ` : ""}
                        {activeChannel?.memberCount || teamUsers.length} members
                        {isAdmin && activeChannel?.id !== "ch-general" ? " • Add / Remove Users" : ""}
                      </>
                    )}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onStartCall && (
              <div className="relative flex items-center gap-0.5 mr-0.5" ref={callMenuRef}>
                <button
                  type="button"
                  onClick={() => {
                    const info = getChannelCallTargets();
                    void onStartCall({
                      targetUserIds: info.targetUserIds,
                      title: info.title,
                      channelId: activeChannel?.id,
                      isGroup: info.isGroup,
                      mode: "audio",
                    });
                  }}
                  className="p-1.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300"
                  title={
                    activeChannel?.type === "dm"
                      ? `Voice Call ${activeChannel.name}`
                      : `Group Voice Call (${activeChannel?.name || "Channel"})`
                  }
                >
                  <Phone className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const info = getChannelCallTargets();
                    void onStartCall({
                      targetUserIds: info.targetUserIds,
                      title: info.title,
                      channelId: activeChannel?.id,
                      isGroup: info.isGroup,
                      mode: "video",
                    });
                  }}
                  className="p-1.5 rounded-md bg-sky-500/20 hover:bg-sky-500/35 text-sky-300"
                  title="Video Call"
                >
                  <Video className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const info = getChannelCallTargets();
                    void onStartCall({
                      targetUserIds: info.targetUserIds,
                      title: info.title,
                      channelId: activeChannel?.id,
                      isGroup: info.isGroup,
                      mode: "screen",
                    });
                  }}
                  className="p-1.5 rounded-md bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-200"
                  title="Screen Share Call"
                >
                  <MonitorUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setCallMenuOpen((v) => !v)}
                  className="px-1.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-slate-200 text-[10px] font-semibold inline-flex items-center gap-1"
                  title="Call or Screen Share with any team member"
                >
                  <PhoneCall className="h-3 w-3 text-emerald-300" />
                  <span className="hidden xl:inline">Call User</span>
                </button>

                {callMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 z-40 w-64 rounded-xl bg-white text-slate-800 border border-slate-200 shadow-2xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                      <span>Call / Screen Share Anyone</span>
                      <button type="button" onClick={() => setCallMenuOpen(false)}>
                        <X className="h-3.5 w-3.5 text-slate-400" />
                      </button>
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {teamUsers
                        .filter((u) => String(u.id) !== String(user?.id))
                        .map((u) => {
                          const presence = formatWhatsAppPresence(Boolean(u.online));
                          return (
                          <div key={u.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <div className="font-semibold truncate flex items-center gap-1.5">
                                <span
                                  className={`h-2 w-2 rounded-full shrink-0 ${
                                    presence.isOnline ? "bg-emerald-500" : "bg-slate-400"
                                  }`}
                                />
                                <span className="truncate">{u.name}</span>
                              </div>
                              <div className="text-[10px] truncate">
                                <span className={presence.isOnline ? "text-emerald-600 font-semibold" : "text-slate-400"}>
                                  {presence.label}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setCallMenuOpen(false);
                                  void onStartCall({
                                    targetUserIds: [String(u.id)],
                                    title: u.name,
                                    isGroup: false,
                                    mode: "audio",
                                  });
                                }}
                                className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700"
                                title={`Voice Call ${u.name}`}
                              >
                                <Phone className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCallMenuOpen(false);
                                  void onStartCall({
                                    targetUserIds: [String(u.id)],
                                    title: u.name,
                                    isGroup: false,
                                    mode: "video",
                                  });
                                }}
                                className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700"
                                title={`Video Call ${u.name}`}
                              >
                                <Video className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCallMenuOpen(false);
                                  void onStartCall({
                                    targetUserIds: [String(u.id)],
                                    title: u.name,
                                    isGroup: false,
                                    mode: "screen",
                                  });
                                }}
                                className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
                                title={`Share Screen with ${u.name}`}
                              >
                                <MonitorUp className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {onToggleSound && (
              <button
                type="button"
                onClick={onToggleSound}
                className={`p-1.5 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 ${
                  soundMuted
                    ? "bg-slate-700/60 text-slate-300 hover:bg-slate-700"
                    : "bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                }`}
                title={soundMuted ? "Notification sound muted — Click to unmute" : "Notification sound ON — Click to mute"}
              >
                {soundMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            )}
            {chromeStatus.state === "granted" ? (
              <button
                type="button"
                onClick={onTestChrome}
                className="px-2 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-semibold inline-flex items-center gap-1"
                title="Chrome Desktop Notifications Enabled — Click to send a test popup"
              >
                <Bell className="h-3 w-3" />
                {variant !== "dock" && <span className="hidden sm:inline">Chrome On (Test)</span>}
              </button>
            ) : chromeStatus.state === "insecure" ? (
              <a
                href={chromeStatus.localhostUrl}
                className="px-2 py-1 rounded-md bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold inline-flex items-center gap-1"
                title="Chrome blocks desktop notifications on HTTP LAN IP — click to open localhost"
              >
                <BellOff className="h-3 w-3" />
                <span>Open Localhost</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onRequestChrome}
                className="px-2 py-1 rounded-md bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold inline-flex items-center gap-1"
                title="Click to enable Chrome Notifications"
              >
                <BellOff className="h-3 w-3" />
                <span>Enable Chrome</span>
              </button>
            )}

            {activeChannel && activeChannel.type !== "dm" && (
              <button
                type="button"
                onClick={() => setShowMembersBar((v) => !v)}
                className={`px-2 py-1 rounded-md text-[10px] font-semibold inline-flex items-center gap-1 ${
                  showMembersBar
                    ? "bg-indigo-500 text-white"
                    : "bg-white/10 hover:bg-white/20 text-slate-200"
                }`}
                title={
                  isAdmin && activeChannel.id !== "ch-general"
                    ? "View, add, or remove channel users (Admin / Super Admin)"
                    : "View channel members"
                }
              >
                <Users className="h-3.5 w-3.5" />
                {variant !== "dock" && (
                  <span className="hidden md:inline">
                    {activeChannel.id === "ch-general" ? "Members" : "Users"}
                  </span>
                )}
              </button>
            )}

            {activeChannel && activeChannel.id !== "ch-general" && (isAdmin || activeChannel.createdById === user?.id) && (
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm(`Delete channel "${activeChannel.name}"?`)) return;
                  await api.deleteChatChannel(activeChannel.id);
                  onSelectChannel("ch-general");
                  await onRefresh();
                }}
                className="p-1.5 rounded-lg text-slate-300 hover:text-red-400 hover:bg-white/10"
                title="Delete channel"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}

            {onModeChange && variant !== "page" && (
              <>
                <button
                  type="button"
                  onClick={() => onModeChange(variant === "expanded" ? "dock" : "expanded")}
                  className="p-1.5 rounded-lg text-slate-200 hover:bg-white/15"
                  title={variant === "expanded" ? "Compact Side Chatbot View" : "Expand Full Chat Window"}
                >
                  {variant === "expanded" ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange("minimized")}
                  className="p-1.5 rounded-lg text-slate-200 hover:bg-white/15"
                  title="Minimize to corner chat button"
                >
                  <Minus className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Compact Dock Mode Channel & DM Switcher Strip */}
        {!showSidebar && (
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 space-y-1.5 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => {
                  if (createChannelOpen) setCreateChannelOpen(false);
                  else openCreateChannelModal("custom");
                }}
                className="shrink-0 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1"
              >
                <Plus className="h-3 w-3" /> New Channel
              </button>

              {sortedChannels.map((c) => {
                const active = activeChannel?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectChannel(c.id);
                      setCreateChannelOpen(false);
                    }}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                      active
                        ? "bg-slate-900 text-white border-slate-900"
                        : c.unreadCount > 0
                        ? "bg-emerald-50 text-emerald-900 border-emerald-400 shadow-sm"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {c.type === "project" && (
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: c.color || "#6366f1" }}
                      />
                    )}
                    <span>{c.type === "dm" ? `@${c.name}` : `#${c.slug || c.name}`}</span>
                    {c.unreadCount > 0 && (
                      <span className="px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold">
                        {c.unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {sortedDmUsers.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto text-[10px]">
                <span className="text-slate-400 font-semibold shrink-0">DM:</span>
                {sortedDmUsers.map(({ userObj: u, existingDm }) => {
                  const unread = Number(existingDm?.unreadCount) || 0;
                  const presence = formatWhatsAppPresence(Boolean(u.online));
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => handleOpenDm(u)}
                      title={`${u.name} — ${presence.label}`}
                      className={`shrink-0 px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                        unread > 0
                          ? "bg-emerald-50 border-emerald-400 text-emerald-800 font-bold"
                          : "bg-white border-slate-200 hover:border-sky-400 text-slate-600 hover:text-sky-700"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                          presence.isOnline ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                      />
                      <span>{u.name}</span>
                      {unread > 0 && (
                        <span className="px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold">
                          {unread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Members Management & Channel Edit Drawer */}
        {showMembersBar && activeChannel && activeChannel.type !== "dm" && (
          <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-200 text-[11px] space-y-2.5 shrink-0 max-h-60 overflow-y-auto">
            <div className="font-bold text-indigo-950 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-indigo-600" />
                <span>Channel Members ({activeChannel.members?.length || 0})</span>
                {activeChannel.id !== "ch-general" && (
                  <span className="text-[10px] font-medium text-indigo-600">
                    {isAdmin
                      ? "• Add or remove users anytime"
                      : "• Only Admin / Super Admin can add or remove users"}
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2">
                {activeChannel.id !== "ch-general" &&
                  (isAdmin || activeChannel.createdById === user?.id) && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditChannelForm({
                          name: activeChannel.rawName || activeChannel.name || "",
                          customProjectName: activeChannel.clientName || "",
                        });
                        setEditChannelOpen((v) => !v);
                      }}
                      className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 text-[10px] font-semibold inline-flex items-center gap-1"
                    >
                      <Pencil className="h-2.5 w-2.5" />
                      <span>{editChannelOpen ? "Close Edit" : "Edit Channel / Project Name"}</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setShowMembersBar(false)}
                  className="text-indigo-500 hover:text-indigo-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {editChannelOpen && activeChannel.id !== "ch-general" && (
              <form
                onSubmit={handleSaveChannelMeta}
                className="p-2.5 rounded-lg bg-white border border-indigo-200 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end"
              >
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    Channel Name *
                  </label>
                  <input
                    required
                    value={editChannelForm.name}
                    onChange={(e) => setEditChannelForm({ ...editChannelForm, name: e.target.value })}
                    className="w-full px-2 py-1 border border-slate-200 rounded text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    Custom Project Name
                  </label>
                  <input
                    value={editChannelForm.customProjectName}
                    onChange={(e) =>
                      setEditChannelForm({ ...editChannelForm, customProjectName: e.target.value })
                    }
                    placeholder="Optional project label"
                    className="w-full px-2 py-1 border border-slate-200 rounded text-[11px]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingChannelEdit}
                  className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] disabled:opacity-50"
                >
                  {savingChannelEdit ? "Saving..." : "Save Name"}
                </button>
              </form>
            )}

            {/* Current Members with Remove Button */}
            <div className="flex flex-wrap gap-1.5">
              {(activeChannel.members || []).map((m: any) => {
                const canRemove =
                  isAdmin &&
                  activeChannel.id !== "ch-general" &&
                  (activeChannel.members?.length || 0) > 1;
                const liveOnline =
                  teamUsers.find((u) => String(u.id) === String(m.id))?.online ?? m.online;
                return (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-0.5 rounded-full bg-white border border-indigo-200 text-indigo-900 font-medium"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        liveOnline ? "bg-emerald-500" : "bg-slate-400"
                      }`}
                    />
                    <span>
                      {m.name} ({m.role === "user" ? m.jobTitle || "Member" : "Admin"})
                    </span>
                    {canRemove && (
                      <button
                        type="button"
                        disabled={updatingMembers}
                        onClick={() => handleRemoveChannelMember(String(m.id))}
                        title={`Remove ${m.name} from channel`}
                        className="ml-0.5 p-0.5 rounded-full text-rose-500 hover:bg-rose-100 hover:text-rose-700 disabled:opacity-40"
                      >
                        <UserMinus className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>

            {/* Quick Add Users Not Yet in This Channel (Admin / Super Admin only) */}
            {isAdmin &&
              activeChannel.id !== "ch-general" &&
              (() => {
                const currentIds = new Set((activeChannel.members || []).map((m: any) => String(m.id)));
                const availableToAdd = teamUsers.filter((u) => !currentIds.has(String(u.id)));
                if (availableToAdd.length === 0) return null;
                return (
                  <div className="pt-1.5 border-t border-indigo-200/70 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1">
                      <UserPlus className="h-3 w-3" />
                      <span>Add Users to Channel</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {availableToAdd.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          disabled={updatingMembers}
                          onClick={() => handleAddChannelMember(String(u.id))}
                          className="px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                        >
                          <Plus className="h-2.5 w-2.5" />
                          <span>{u.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
          </div>
        )}

        {/* Create Custom / Project Channel Form */}
        {createChannelOpen && (
          <form
            onSubmit={handleCreateChannel}
            className="p-3.5 bg-emerald-50/70 border-b border-emerald-200 space-y-2.5 text-xs shrink-0 max-h-80 overflow-y-auto"
          >
            <div className="flex items-center justify-between font-bold text-emerald-900">
              <span>Create Custom / Project Channel</span>
              <button type="button" onClick={() => setCreateChannelOpen(false)}>
                <X className="h-4 w-4 text-emerald-700" />
              </button>
            </div>

            {/* Channel Mode Switcher */}
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              {(
                [
                  { id: "custom", label: "Custom Channel" },
                  { id: "project", label: "Link Existing Project" },
                  { id: "general", label: "All Team (Open)" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    const firstProj = projects[0] || null;
                    const allOthers = teamUsers
                      .filter((u) => String(u.id) !== String(user?.id))
                      .map((u) => String(u.id));
                    setChannelForm((prev) => ({
                      ...prev,
                      mode: m.id,
                      clientId: m.id === "project" ? prev.clientId || firstProj?.id || "" : "",
                      name:
                        m.id === "project" && !prev.name
                          ? firstProj?.name || ""
                          : prev.name,
                      memberUserIds:
                        m.id === "project" ? allOthers : m.id === "custom" ? prev.memberUserIds : [],
                    }));
                  }}
                  className={`px-2 py-1.5 rounded-lg border font-semibold transition-colors ${
                    channelForm.mode === m.id
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {channelForm.mode === "project" ? (
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    Select Existing Project
                  </label>
                  <select
                    value={channelForm.clientId}
                    onChange={(e) => {
                      const cid = e.target.value;
                      const proj = projects.find((p) => p.id === cid);
                      setChannelForm({
                        ...channelForm,
                        clientId: cid,
                        name: proj ? proj.name : channelForm.name,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : channelForm.mode === "custom" ? (
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    Custom Project Name (Optional)
                  </label>
                  <input
                    value={channelForm.customProjectName}
                    onChange={(e) =>
                      setChannelForm({ ...channelForm, customProjectName: e.target.value })
                    }
                    placeholder="e.g. Diwali Campaign, New Brand..."
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                  />
                </div>
              ) : null}
              <div className={channelForm.mode === "general" ? "sm:col-span-2" : ""}>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Channel Name *
                </label>
                <input
                  required
                  value={channelForm.name}
                  onChange={(e) => setChannelForm({ ...channelForm, name: e.target.value })}
                  placeholder={
                    channelForm.mode === "custom"
                      ? "e.g. design-team, client-sync..."
                      : "e.g. maynards-campaign"
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>

            {channelForm.mode === "project" && (
              <input
                value={channelForm.customProjectName}
                onChange={(e) =>
                  setChannelForm({ ...channelForm, customProjectName: e.target.value })
                }
                placeholder="Custom display Project Name (optional — overrides default project badge)"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
              />
            )}

            <input
              value={channelForm.description}
              onChange={(e) => setChannelForm({ ...channelForm, description: e.target.value })}
              placeholder="Channel purpose / topic (optional)"
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
            />

            {isAdmin &&
              channelForm.mode !== "general" &&
              teamUsers.filter((u) => String(u.id) !== String(user?.id)).length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-slate-600">
                      Channel Members ({channelForm.memberUserIds.length + 1} including you)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setChannelForm((prev) => ({
                            ...prev,
                            memberUserIds: teamUsers
                              .filter((u) => String(u.id) !== String(user?.id))
                              .map((u) => String(u.id)),
                          }))
                        }
                        className="text-emerald-700 font-semibold hover:underline"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setChannelForm((prev) => ({ ...prev, memberUserIds: [] }))
                        }
                        className="text-slate-500 font-semibold hover:underline"
                      >
                        Clear (Only Me)
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                    {teamUsers
                      .filter((u) => String(u.id) !== String(user?.id))
                      .map((u) => {
                        const uid = String(u.id);
                        const checked = channelForm.memberUserIds.includes(uid);
                        return (
                          <label
                            key={uid}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border cursor-pointer text-[10px] ${
                              checked
                                ? "bg-emerald-100 border-emerald-400 text-emerald-950 font-semibold"
                                : "bg-white border-slate-200 text-slate-600"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setChannelForm({
                                  ...channelForm,
                                  memberUserIds: checked
                                    ? channelForm.memberUserIds.filter((id) => id !== uid)
                                    : [...channelForm.memberUserIds, uid],
                                })
                              }
                            />
                            <span>{u.name}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateChannelOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creatingChannel}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
              >
                {creatingChannel ? "Creating..." : "Create Channel"}
              </button>
            </div>
          </form>
        )}

        {chatError && (
          <div className="px-3 py-1.5 bg-red-50 border-b border-red-200 text-[11px] text-red-700 flex items-center justify-between shrink-0">
            <span className="truncate">{chatError}</span>
            <button type="button" onClick={() => setChatError("")}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* MESSAGES THREAD — guaranteed scroll without clipping */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3.5 space-y-3 bg-slate-50/70">
          {loadingMsgs && messages.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">Loading chat messages...</div>
          ) : messages.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-400 space-y-1">
              <div className="font-semibold text-slate-600">No messages yet</div>
              <div>Write a message or drop an Image / Video / Document here!</div>
            </div>
          ) : (
            messages.map((m) => {
              const isMine = String(m.senderUserId) === String(user?.id);
              const atts = Array.isArray(m.attachments) ? m.attachments : [];
              const seenByList = Array.isArray(m.seenBy) ? m.seenBy.map(String) : [];
              const seenByOtherIds = seenByList.filter((uid: string) => uid && uid !== String(m.senderUserId));
              const isSeenByOthers = seenByOtherIds.length > 0;
              const seenNames = seenByOtherIds
                .map((uid: string) => teamUsers.find((u) => String(u.id) === uid)?.name)
                .filter(Boolean);
              const seenTooltip = isSeenByOthers
                ? seenNames.length > 0
                  ? `Seen by ${seenNames.join(", ")}`
                  : "Seen"
                : "Delivered";

              return (
                <div
                  key={m.id}
                  ref={(el) => {
                    messageElRefs.current[m.id] = el;
                  }}
                  className={`group relative flex w-full min-w-0 items-end gap-1.5 ${
                    isMine ? "justify-end" : "justify-start"
                  }`}
                >
                  {/* Quick Message Actions (React / Reply / Edit) beside bubble */}
                  <div
                    className={`flex items-center gap-0.5 shrink-0 transition-opacity ${
                      reactPickerMsgId === m.id
                        ? "opacity-100"
                        : "opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100"
                    } ${isMine ? "order-first" : "order-last"}`}
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => setReactPickerMsgId((prev) => (prev === m.id ? "" : m.id))}
                      className="p-1 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-amber-600 hover:border-amber-300 shadow-xs"
                      title="React to this message"
                    >
                      <Smile className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startReply(m)}
                      className="p-1 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-indigo-600 hover:border-indigo-300 shadow-xs"
                      title="Reply to this message"
                    >
                      <Reply className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openForwardModal(m)}
                      className="p-1 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-emerald-600 hover:border-emerald-300 shadow-xs"
                      title="Forward message or file"
                    >
                      <Forward className="h-3 w-3" />
                    </button>
                    {isMine && (
                      <button
                        type="button"
                        onClick={() => startEdit(m)}
                        className="p-1 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-amber-600 hover:border-amber-300 shadow-xs"
                        title="Edit message"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                    {(isMine || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMessage(m)}
                        className="p-1 rounded-full bg-white border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-300 shadow-xs"
                        title="Delete message"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <div
                    className={`flex flex-col max-w-[80%] min-w-0 ${
                      isMine ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`w-full min-w-0 rounded-2xl px-3.5 py-2.5 text-xs shadow-xs space-y-2 transition-all ${
                        highlightedMsgId === m.id ? "ring-2 ring-emerald-400 ring-offset-2" : ""
                      } ${
                        isMine
                          ? "bg-[#d9fdd3] text-slate-900 border border-emerald-200 rounded-br-sm"
                          : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm"
                      }`}
                    >
                    {m.forwardedFrom?.senderName && (
                      <div className="text-[10px] italic text-slate-500 flex items-center gap-1">
                        <Forward className="h-3 w-3 shrink-0" />
                        <span>Forwarded</span>
                      </div>
                    )}

                    {!isMine && (
                      <div className="text-[10px] font-bold text-emerald-700 flex items-center gap-1.5">
                        <span>{m.senderName}</span>
                        {m.senderRole && m.senderRole !== "user" && (
                          <span className="px-1 rounded bg-emerald-50 text-emerald-700 text-[9px] uppercase">
                            Admin
                          </span>
                        )}
                      </div>
                    )}

                    {/* Quoted Reply Block (WhatsApp-style) */}
                    {m.replyTo?.messageId && (
                      <button
                        type="button"
                        onClick={() => scrollToMessage(m.replyTo.messageId)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border-l-4 text-[11px] block transition-opacity hover:opacity-90 ${
                          isMine
                            ? "bg-white/70 border-emerald-600 text-slate-800"
                            : "bg-slate-100 border-indigo-500 text-slate-700"
                        }`}
                      >
                        <div className={`font-bold text-[10px] truncate ${isMine ? "text-emerald-700" : "text-indigo-700"}`}>
                          {m.replyTo.senderName || "Team"}
                        </div>
                        <div className="truncate opacity-85">
                          {m.replyTo.text || (m.replyTo.attachmentName ? `📎 ${m.replyTo.attachmentName}` : "Message")}
                        </div>
                      </button>
                    )}

                    {/* Media & Document Attachments */}
                    {atts.length > 0 && (
                      <div className="space-y-2">
                        {atts.map((att: any) => {
                          const srcUrl = withAuthToken(att.url);
                          const isExternalUrl = /^https?:\/\//i.test(String(att.url || ""));
                          const dlUrl = isExternalUrl
                            ? String(att.url)
                            : `${srcUrl}${srcUrl.includes("?") ? "&" : "?"}download=1&name=${encodeURIComponent(
                                att.originalName || "file"
                              )}`;
                          const isBroken = Boolean(brokenMediaIds[att.id]);
                          if (att.kind === "image") {
                            return (
                              <div key={att.id} className="space-y-1">
                                {isBroken ? (
                                  <div className="px-3 py-2 rounded-xl bg-black/15 text-[11px]">
                                    Image was uploaded before cloud storage was active (please re-upload).
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openImageLightbox({
                                        url: att.url,
                                        title: att.originalName || "Chat Image",
                                        subtitle: `Shared by ${m.senderName}`,
                                      })
                                    }
                                    className="block rounded-xl overflow-hidden border border-black/10 bg-black/5 hover:opacity-95"
                                  >
                                    <img
                                      src={srcUrl}
                                      alt={att.originalName || "attachment"}
                                      onError={() =>
                                        setBrokenMediaIds((prev) => ({ ...prev, [att.id]: true }))
                                      }
                                      className="max-h-56 w-auto max-w-full object-contain rounded-xl"
                                    />
                                  </button>
                                )}
                                <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                                  <span className="truncate">{att.originalName}</span>
                                  <button
                                    type="button"
                                    disabled={downloadingId === att.id}
                                    onClick={() => handleDownloadAttachment(att, dlUrl)}
                                    className="inline-flex items-center gap-0.5 hover:underline shrink-0"
                                  >
                                    <Download className="h-3 w-3" />{" "}
                                    {downloadingId === att.id ? "..." : "Save"}
                                  </button>
                                </div>
                              </div>
                            );
                          }
                          if (att.kind === "video") {
                            return (
                              <div key={att.id} className="space-y-1">
                                {isBroken ? (
                                  <div className="px-3 py-2 rounded-xl bg-black/20 text-[11px]">
                                    Video was uploaded before cloud backup — new video uploads are always preserved.
                                  </div>
                                ) : (
                                  <video
                                    controls
                                    preload="metadata"
                                    playsInline
                                    src={srcUrl}
                                    onError={() =>
                                      setBrokenMediaIds((prev) => ({ ...prev, [att.id]: true }))
                                    }
                                    className="w-full max-w-xs max-h-56 rounded-xl bg-black"
                                  />
                                )}
                                <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <Film className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{att.originalName}</span>
                                  </span>
                                  <button
                                    type="button"
                                    disabled={downloadingId === att.id}
                                    onClick={() => handleDownloadAttachment(att, dlUrl)}
                                    className="inline-flex items-center gap-0.5 hover:underline shrink-0"
                                  >
                                    <Download className="h-3 w-3" />{" "}
                                    {downloadingId === att.id ? "Downloading..." : "Download"}
                                  </button>
                                </div>
                              </div>
                            );
                          }
                          if (att.kind === "audio") {
                            return (
                              <div key={att.id} className="space-y-1">
                                <audio controls src={srcUrl} className="w-60 max-w-full h-9" />
                                <div className="flex items-center justify-between gap-2 text-[10px] opacity-80">
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <Music className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{att.originalName}</span>
                                  </span>
                                  <button
                                    type="button"
                                    disabled={downloadingId === att.id}
                                    onClick={() => handleDownloadAttachment(att, dlUrl)}
                                    className="hover:underline shrink-0"
                                  >
                                    {downloadingId === att.id ? "..." : "Download"}
                                  </button>
                                </div>
                              </div>
                            );
                          }
                          return (
                            <button
                              key={att.id}
                              type="button"
                              disabled={downloadingId === att.id}
                              onClick={() => handleDownloadAttachment(att, dlUrl)}
                              className={`w-full text-left flex items-center gap-2.5 p-2 rounded-xl border transition-colors ${
                                isMine
                                  ? "bg-white/65 border-emerald-200 text-slate-900 hover:bg-white/90"
                                  : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                              }`}
                            >
                              <FileText className="h-5 w-5 shrink-0 opacity-85" />
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-[11px] break-all">{att.originalName}</div>
                                <div className="text-[10px] opacity-75">
                                  {downloadingId === att.id ? "Downloading..." : formatBytes(att.sizeBytes)}
                                </div>
                              </div>
                              <Download className="h-4 w-4 shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {m.text && (
                      <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                        {renderMessageWithMentions(m.text, isMine, teamUsers)}
                      </div>
                    )}

                    <div
                      className={`text-[9px] flex items-center justify-end gap-1 ${
                        isMine ? "text-slate-500" : "text-slate-400"
                      }`}
                    >
                      {m.editedAt && <span className="italic opacity-85">edited •</span>}
                      <span>{formatTime(m.createdAt)}</span>
                      {isMine && (
                        <span title={seenTooltip} className="inline-flex items-center">
                          <CheckCheck
                            className={`h-3.5 w-3.5 ${
                              isSeenByOthers ? "text-[#0284c7]" : "text-slate-400"
                            }`}
                          />
                        </span>
                      )}
                    </div>

                    {/* WhatsApp-Style Emoji Reaction Pills */}
                    {Array.isArray(m.reactions) && m.reactions.length > 0 && (() => {
                      type ReactionGroup = { emoji: string; count: number; names: string[]; mine: boolean };
                      const grouped = new Map<string, ReactionGroup>();
                      for (const r of m.reactions) {
                        const em = String(r?.emoji || "");
                        if (!em) continue;
                        const entry: ReactionGroup = grouped.get(em) || {
                          emoji: em,
                          count: 0,
                          names: [],
                          mine: false,
                        };
                        entry.count += 1;
                        if (r.userName) entry.names.push(String(r.userName));
                        if (String(r.userId) === String(user?.id)) entry.mine = true;
                        grouped.set(em, entry);
                      }
                      const list = Array.from(grouped.values());
                      if (list.length === 0) return null;
                      return (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {list.map((g) => (
                            <button
                              key={g.emoji}
                              type="button"
                              onClick={() => void handleReactToMessage(m.id, g.emoji)}
                              title={`${g.emoji} ${g.names.join(", ")} (click to toggle)`}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] border transition-colors ${
                                g.mine
                                  ? "bg-emerald-100 border-emerald-400 text-emerald-950 font-semibold"
                                  : "bg-white/90 border-slate-200 text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <span>{g.emoji}</span>
                              {g.count > 1 && <span className="text-[10px] font-bold">{g.count}</span>}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                    </div>

                    {reactPickerMsgId === m.id && (
                      <div
                        onMouseDown={(e) => e.stopPropagation()}
                        className="mt-1.5 flex items-center gap-1 px-2 py-1 rounded-full bg-white border border-slate-200 shadow-lg z-30"
                      >
                        {QUICK_REACTIONS.map((em) => {
                          const iReacted =
                            Array.isArray(m.reactions) &&
                            m.reactions.some(
                              (r: any) => String(r.userId) === String(user?.id) && r.emoji === em
                            );
                          return (
                            <button
                              key={em}
                              type="button"
                              onClick={() => void handleReactToMessage(m.id, em)}
                              className={`h-7 w-7 rounded-full flex items-center justify-center text-base transition-transform hover:scale-125 ${
                                iReacted ? "bg-emerald-100 ring-1 ring-emerald-400" : "hover:bg-slate-100"
                              }`}
                            >
                              {em}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          {activeChannelTypers.length > 0 && (
            <div className="flex justify-start">
              <div className="px-3 py-1.5 rounded-2xl rounded-bl-sm bg-white border border-emerald-200 text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-2 shadow-xs">
                <span className="inline-flex items-center gap-0.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce" />
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:300ms]" />
                </span>
                <span>
                  {activeChannel?.type === "dm"
                    ? `${activeChannelTypers[0].userName} is typing...`
                    : activeChannelTypingText}
                </span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* REPLYING-TO OR EDITING BAR */}
        {(replyingTo || editingMsg) && (
          <div
            className={`px-3 py-2 border-t flex items-center justify-between gap-2 text-xs shrink-0 ${
              editingMsg
                ? "bg-amber-50 border-amber-200 text-amber-950"
                : "bg-emerald-50 border-emerald-200 text-emerald-950"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {editingMsg ? (
                <Pencil className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              ) : (
                <Reply className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="font-bold text-[11px] truncate">
                  {editingMsg ? "Editing your message" : `Replying to ${replyingTo?.senderName}`}
                </div>
                <div className="text-[11px] opacity-80 truncate">
                  {editingMsg
                    ? editingMsg.text || "Message"
                    : replyingTo?.text ||
                      (replyingTo?.attachmentName ? `📎 ${replyingTo.attachmentName}` : "Message")}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (editingMsg) setDraft("");
                setEditingMsg(null);
                setReplyingTo(null);
              }}
              className="p-1 rounded-full hover:bg-black/10 shrink-0"
              title="Cancel"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* PENDING FILES PREVIEW BAR */}
        {pendingFiles.length > 0 && (
          <div className="px-3 py-2 border-t border-slate-200 bg-indigo-50/60 flex items-center gap-2 overflow-x-auto shrink-0">
            {pendingPreviews.map((p, idx) => (
              <div
                key={`${p.file.name}-${idx}`}
                className="relative shrink-0 flex items-center gap-2 px-2 py-1.5 rounded-xl bg-white border border-indigo-200 text-[11px] shadow-xs max-w-[180px]"
              >
                {p.isImage && p.objectUrl ? (
                  <img src={p.objectUrl} alt={p.file.name} className="h-8 w-8 rounded object-cover shrink-0" />
                ) : p.isVideo ? (
                  <Film className="h-4 w-4 text-violet-600 shrink-0" />
                ) : (
                  <FileText className="h-4 w-4 text-slate-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 truncate">{p.file.name}</div>
                  <div className="text-[9px] text-slate-500">{formatBytes(p.file.size)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingFiles((prev) => prev.filter((_, j) => j !== idx))}
                  className="p-0.5 rounded-full hover:bg-red-50 text-slate-400 hover:text-red-600 shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* COMPOSER WITH @MENTION TAGS, EMOJI PICKER, IMAGE, VIDEO & FILE UPLOAD */}
        <form
          onSubmit={handleSend}
          className="relative p-3 border-t border-slate-200 bg-white flex items-end gap-1.5 shrink-0"
        >
          {/* @Mention Autocomplete Dropdown */}
          {mentionState && filteredMentionCandidates.length > 0 && (
            <div className="absolute bottom-full left-3 right-3 mb-2 z-30 rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-52 flex flex-col">
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>Tag team member</span>
                <span className="text-slate-400 font-normal">↑↓ Navigate • Enter to select</span>
              </div>
              <div className="overflow-y-auto divide-y divide-slate-100">
                {filteredMentionCandidates.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertMention(c.name);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                      idx === mentionIndex ? "bg-indigo-50 text-indigo-950" : "hover:bg-slate-50 text-slate-800"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-6 w-6 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {c.id === "everyone" ? "@" : c.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold truncate">@{c.name}</div>
                        {c.subtitle && (
                          <div className="text-[10px] text-slate-500 truncate">{c.subtitle}</div>
                        )}
                      </div>
                    </div>
                    {c.inChannel && c.id !== "everyone" && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9px] font-semibold shrink-0">
                        In channel
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Emoji Picker Popover */}
          {emojiOpen && (
            <div
              ref={emojiPopoverRef}
              className="absolute bottom-full left-3 mb-2 z-30 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
            >
              <div className="px-2.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  {EMOJI_GROUPS.map((g, i) => (
                    <button
                      key={g.label}
                      type="button"
                      onClick={() => setEmojiTab(i)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                        emojiTab === i
                          ? "bg-indigo-600 text-white"
                          : "text-slate-600 hover:bg-slate-200/70"
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setEmojiOpen(false)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="p-2.5 grid grid-cols-8 gap-1">
                {EMOJI_GROUPS[emojiTab].emojis.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => insertEmoji(em)}
                    className="h-8 w-8 rounded-lg hover:bg-indigo-50 flex items-center justify-center text-lg transition-transform hover:scale-110"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.zip,.rar,*/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center shrink-0"
            title="Upload Image, Video, Audio, PDF or Document"
          >
            <Paperclip className="h-4 w-4 text-indigo-600" />
          </button>

          <button
            type="button"
            onClick={() => void handlePasteScreenshotClick()}
            className="h-9 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 inline-flex items-center justify-center shrink-0"
            title="Paste Screenshot from Clipboard (or press Ctrl+V anywhere in chat)"
          >
            <Clipboard className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={openMentionManually}
            className="h-9 px-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 inline-flex items-center justify-center shrink-0"
            title="Tag someone (@mention)"
          >
            <AtSign className="h-4 w-4" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => {
              setMentionState(null);
              setEmojiOpen((v) => !v);
            }}
            className={`h-9 px-2 rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors ${
              emojiOpen
                ? "border-indigo-400 bg-indigo-50 text-indigo-700"
                : "border-slate-200 bg-slate-50 hover:bg-amber-50 text-slate-700 hover:text-amber-600"
            }`}
            title="Add Emoji"
          >
            <Smile className="h-4 w-4" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              setDraft(val);
              updateMentionTrigger(val, e.target.selectionStart ?? val.length);
              if (activeChannel?.id && !editingMsg) {
                onTypingChange?.(activeChannel.id, val.trim().length > 0);
              }
            }}
            onBlur={() => {
              if (activeChannel?.id) onTypingChange?.(activeChannel.id, false);
            }}
            onClick={(e) => {
              const el = e.currentTarget;
              updateMentionTrigger(el.value, el.selectionStart ?? el.value.length);
            }}
            onKeyDown={(e) => {
              if (mentionState && filteredMentionCandidates.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setMentionIndex((i) => (i + 1) % filteredMentionCandidates.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex(
                    (i) => (i - 1 + filteredMentionCandidates.length) % filteredMentionCandidates.length
                  );
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  const chosen = filteredMentionCandidates[mentionIndex] || filteredMentionCandidates[0];
                  if (chosen) insertMention(chosen.name);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionState(null);
                  return;
                }
              }
              if (e.key === "Escape" && emojiOpen) {
                setEmojiOpen(false);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder={
              activeChannel
                ? `Message ${activeChannel.type === "dm" ? activeChannel.name : `#${activeChannel.slug || activeChannel.name}`} (@ tag, emoji, Ctrl+V screenshot)...`
                : "Write message, @ tag, or Ctrl+V screenshot..."
            }
            className="flex-1 min-w-0 resize-none px-3 py-2 text-xs leading-relaxed border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-indigo-400 max-h-[50vh]"
          />
          <button
            type="submit"
            disabled={sending || (!draft.trim() && pendingFiles.length === 0)}
            className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {sending ? (editingMsg ? "Saving..." : "Sending...") : editingMsg ? "Save" : "Send"}
            </span>
          </button>
        </form>
      </div>

      {/* WhatsApp-Style Forward Message / File Modal */}
      {forwardingMsg && (
        <div
          onClick={() => setForwardingMsg(null)}
          className="fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitForward}
            className="w-[410px] max-w-[94vw] max-h-[min(430px,82vh)] rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Forward className="h-4 w-4 text-emerald-400" />
                <span>Forward Message / File</span>
              </div>
              <button
                type="button"
                onClick={() => setForwardingMsg(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Content Preview */}
            <div className="px-3.5 py-2 bg-emerald-50/70 border-b border-emerald-100 text-[11px] text-slate-700 shrink-0">
              <div className="font-bold text-emerald-800 truncate">
                From: {forwardingMsg.senderName || "Team"}
              </div>
              {forwardingMsg.text && (
                <div className="line-clamp-2 mt-0.5 text-slate-800">{forwardingMsg.text}</div>
              )}
              {Array.isArray(forwardingMsg.attachments) && forwardingMsg.attachments.length > 0 && (
                <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800 font-semibold">
                  <Paperclip className="h-3 w-3" />
                  <span>
                    {forwardingMsg.attachments.length === 1
                      ? forwardingMsg.attachments[0].originalName
                      : `${forwardingMsg.attachments.length} files attached`}
                  </span>
                </div>
              )}
            </div>

            {/* Search Input */}
            <div className="px-3 py-2 border-b border-slate-200 shrink-0">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={forwardSearch}
                  onChange={(e) => setForwardSearch(e.target.value)}
                  placeholder="Search channel, project, or teammate..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            {/* Channels & Team Users Checklist */}
            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 text-xs">
              {(() => {
                const q = forwardSearch.trim().toLowerCase();
                const nonDmChannels = sortedChannels.filter(
                  (c) =>
                    c.type !== "dm" &&
                    (!q || `${c.name} ${c.slug} ${c.clientName || ""}`.toLowerCase().includes(q))
                );
                const forwardUsers = sortedDmUsers
                  .map((item) => item.userObj)
                  .filter(
                    (u) => !q || `${u.name} ${u.jobTitle || ""} ${u.role || ""}`.toLowerCase().includes(q)
                  );
                return (
                  <>
                    {nonDmChannels.length > 0 && (
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Channels & Projects
                        </div>
                        <div className="space-y-1">
                          {nonDmChannels.map((c) => {
                            const checked = forwardChannelIds.includes(c.id);
                            return (
                              <label
                                key={c.id}
                                className={`flex items-center justify-between px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                                  checked
                                    ? "bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold"
                                    : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <span className="inline-flex items-center gap-2 truncate">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setForwardChannelIds((prev) =>
                                        checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                                      )
                                    }
                                  />
                                  <Hash className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                                  <span className="truncate">{c.slug || c.name}</span>
                                </span>
                                {c.clientName && (
                                  <span className="text-[10px] text-slate-400 truncate max-w-[120px]">
                                    {c.clientName}
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {forwardUsers.length > 0 && (
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Direct Team Members
                        </div>
                        <div className="space-y-1">
                          {forwardUsers.map((u) => {
                            const uid = String(u.id);
                            const checked = forwardUserIds.includes(uid);
                            return (
                              <label
                                key={uid}
                                className={`flex items-center justify-between px-2.5 py-2 rounded-lg border cursor-pointer transition-colors ${
                                  checked
                                    ? "bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold"
                                    : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <span className="inline-flex items-center gap-2 truncate">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setForwardUserIds((prev) =>
                                        checked ? prev.filter((id) => id !== uid) : [...prev, uid]
                                      )
                                    }
                                  />
                                  <span className="h-5 w-5 rounded-full bg-sky-600 text-white text-[9px] font-bold flex items-center justify-center shrink-0">
                                    {String(u.name || "U").slice(0, 2).toUpperCase()}
                                  </span>
                                  <span className="truncate">{u.name}</span>
                                </span>
                                <span className="text-[10px] text-slate-400 truncate">
                                  {u.jobTitle || u.role || "Member"}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {nonDmChannels.length === 0 && forwardUsers.length === 0 && (
                      <div className="text-center py-6 text-slate-400">No matching chats found.</div>
                    )}
                  </>
                );
              })()}
            </div>

            {/* Footer */}
            <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] text-slate-500 font-semibold">
                {forwardChannelIds.length + forwardUserIds.length} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setForwardingMsg(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    forwardingBusy || forwardChannelIds.length + forwardUserIds.length === 0
                  }
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Forward className="h-3.5 w-3.5" />
                  <span>
                    {forwardingBusy
                      ? "Forwarding..."
                      : `Forward (${forwardChannelIds.length + forwardUserIds.length})`}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
