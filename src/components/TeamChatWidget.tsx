import { useEffect } from "react";
import { useTeamChat } from "../context/ChatContext";
import { CallOverlay } from "./CallOverlay";
import { ReminderManagerModal } from "./ReminderManagerModal";
import { TeamChatPanel } from "./TeamChatPanel";
import { AlarmClock, Bell, Check, CheckSquare, Clock, MessageCircle, Volume2, VolumeX, X } from "lucide-react";

function getInitials(label?: string) {
  const clean = String(label || "BL").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export function EmbeddedTeamChat() {
  const {
    user,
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
    refreshBootstrap,
    appendMessage,
    updateMessage,
    removeMessage,
    startCall,
    initialCreateProject,
    clearInitialCreateProject,
  } = useTeamChat();

  useEffect(() => {
    setEmbeddedOpen(true);
    return () => setEmbeddedOpen(false);
  }, [setEmbeddedOpen]);

  return (
    <div className="h-[calc(100vh-8.5rem)] min-h-[520px] rounded-2xl border border-slate-200 overflow-hidden shadow-sm bg-white">
      <TeamChatPanel
        user={user}
        variant="page"
        channels={channels}
        projects={projects}
        teamUsers={teamUsers}
        activeChannelId={activeChannelId}
        onSelectChannel={setActiveChannelId}
        onOpenDirectChat={openDirectChat}
        messages={messages}
        typingByChannel={typingByChannel}
        onTypingChange={sendTypingStatus}
        loadingMsgs={loadingMsgs}
        sseConnected={sseConnected}
        chromeStatus={chromeStatus}
        soundMuted={soundMuted}
        onToggleSound={toggleSoundMuted}
        onRequestChrome={requestChromePermission}
        onTestChrome={testChromeNotification}
        onRefresh={refreshBootstrap}
        onAppendMessage={appendMessage}
        onUpdateMessage={updateMessage}
        onDeleteMessage={removeMessage}
        onStartCall={startCall}
        initialCreateProject={initialCreateProject}
        onClearInitialCreateProject={clearInitialCreateProject}
      />
    </div>
  );
}

export function TeamChatWidget() {
  const {
    user,
    mode,
    setMode,
    embeddedOpen,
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
    startCall,
    livePopups,
    dismissPopup,
    totalBadge,
    initialCreateProject,
    clearInitialCreateProject,
    ringingReminders,
    snoozeReminder,
    dismissReminder,
  } = useTeamChat();

  const notifPerm = chromeStatus.state;
  const isSecure = chromeStatus.isSecure;

  return (
    <>
      <CallOverlay />
      <ReminderManagerModal />

      {/* Ringing Per-User Task Alarm Overlay (loops alarm chime until Snoozed or Done) */}
      {ringingReminders.length > 0 && (
        <div className="fixed inset-0 z-[95] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md space-y-3">
            {ringingReminders.map((rem) => {
              const timeLabel = `${String(rem.hour12).padStart(2, "0")}:${String(rem.minute || 0).padStart(2, "0")} ${rem.ampm}`;
              return (
                <div
                  key={rem.id}
                  className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white border-2 border-amber-400 shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-5 space-y-4 animate-in fade-in zoom-in-95"
                >
                  <div className="flex items-start gap-3">
                    <div className="h-12 w-12 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 animate-bounce shadow-lg">
                      <AlarmClock className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                        Task Alarm Ringing
                      </div>
                      <h3 className="text-base font-bold text-white mt-0.5 break-words">{rem.title}</h3>
                      <div className="text-xs text-indigo-200 mt-1 flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        <span>
                          {rem.dateStr} • <b>{timeLabel}</b>
                        </span>
                      </div>
                      {rem.note && (
                        <p className="text-xs text-slate-300 mt-2 bg-white/10 rounded-lg px-2.5 py-1.5">{rem.note}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => void snoozeReminder(rem.id, 5)}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white"
                    >
                      Snooze 5m
                    </button>
                    <button
                      type="button"
                      onClick={() => void snoozeReminder(rem.id, 10)}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white"
                    >
                      Snooze 10m
                    </button>
                    <button
                      type="button"
                      onClick={() => void dismissReminder(rem.id, true)}
                      className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-xs font-extrabold text-slate-950 inline-flex items-center justify-center gap-1"
                    >
                      <Check className="h-4 w-4" />
                      Stop / Done
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {/* WhatsApp-Style Live Floating Notification Popups (Above Project & Workspace UI) */}
      {livePopups.length > 0 && (
        <div className="fixed top-4 right-4 z-[80] space-y-2.5 w-80 sm:w-96 max-w-[94vw]">
          {livePopups.map((p) => {
            const isTask = p.type === "task_assigned" || p.type === "task_updated" || p.type === "project_added";
            const senderLabel = p.actorName || p.title || "Team Member";
            return (
              <div
                key={p.id}
                onClick={() => openNotificationTarget(p)}
                className="cursor-pointer rounded-2xl bg-[#111b21] text-white border border-emerald-500/50 shadow-[0_20px_50px_rgba(0,0,0,0.45)] overflow-hidden hover:border-emerald-400 transition-all animate-in fade-in slide-in-from-top-2"
              >
                <div className="px-3.5 py-1.5 bg-[#005c4b] flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold tracking-wide uppercase inline-flex items-center gap-1.5 text-emerald-100">
                    {isTask ? <CheckSquare className="h-3 w-3" /> : <MessageCircle className="h-3 w-3" />}
                    {isTask ? "Task Notification" : "New Team Message"}
                  </span>
                  <div className="flex items-center gap-2">
                    {p.projectName && (
                      <span className="px-1.5 py-0.5 rounded bg-black/25 text-emerald-100 font-semibold truncate max-w-[140px]">
                        {p.projectName}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSoundMuted();
                      }}
                      className="text-emerald-100/80 hover:text-white"
                      title={soundMuted ? "Unmute sound" : "Mute sound"}
                    >
                      {soundMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissPopup(p.id);
                      }}
                      className="text-emerald-100/80 hover:text-white"
                      title="Dismiss popup"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-3.5 flex items-start gap-3">
                  <div className="h-10 w-10 rounded-full bg-[#00a884] text-[#08241d] font-extrabold text-xs flex items-center justify-center shrink-0 shadow-sm">
                    {isTask ? <CheckSquare className="h-5 w-5" /> : getInitials(senderLabel)}
                  </div>
                  <div className="min-w-0 flex-1 text-xs">
                    <div className="font-bold text-white truncate">{senderLabel}</div>
                    {p.title && p.title !== senderLabel && (
                      <div className="text-[11px] font-medium text-emerald-300 truncate">{p.title}</div>
                    )}
                    <div className="text-slate-200 line-clamp-2 mt-0.5 leading-snug">{p.message}</div>
                    <div className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#00a884]/20 border border-[#00a884]/40 text-[#25d366] text-[10px] font-bold">
                      {p.channelId ? "Click to Open & Reply →" : "Click to Open Project →"}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Hide floating launcher while user is already on the full-page Team Chat Dashboard tab */}
      {!embeddedOpen && (
        <>
          {mode === "minimized" && (
            <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2">
              {notifPerm === "default" && isSecure && (
                <button
                  type="button"
                  onClick={requestChromePermission}
                  className="px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold shadow-lg inline-flex items-center gap-1.5 transition-transform hover:scale-105"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Enable Chrome Alerts
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode("dock")}
                className="group flex items-center gap-3 px-4 py-3 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white shadow-2xl border border-indigo-400/40 hover:scale-[1.03] transition-all"
                title="Open Team Chat & Project Channels"
              >
                <div className="relative h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center shadow-md">
                  <MessageCircle className="h-5 w-5 text-white" />
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-900 ${
                      sseConnected ? "bg-emerald-400" : "bg-amber-400"
                    }`}
                  />
                </div>
                <div className="text-left leading-tight">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    Team & Project Chat
                    {totalBadge > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold animate-pulse">
                        {totalBadge > 99 ? "99+" : totalBadge}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-300">
                    {channels.length} channels • Chrome Alerts {notifPerm === "granted" ? "ON" : "Active"}
                  </div>
                </div>
              </button>
            </div>
          )}

          {mode !== "minimized" && (
            <div
              className={
                mode === "expanded"
                  ? "fixed inset-3 md:inset-6 z-[75] rounded-2xl shadow-2xl border border-slate-200 overflow-hidden bg-white"
                  : "fixed bottom-4 right-4 z-[75] w-[420px] max-w-[calc(100vw-1.5rem)] h-[600px] max-h-[86vh] rounded-2xl shadow-2xl border border-slate-200 overflow-hidden bg-white"
              }
            >
              <TeamChatPanel
                user={user}
                variant={mode}
                channels={channels}
                projects={projects}
                teamUsers={teamUsers}
                activeChannelId={activeChannelId}
                onSelectChannel={setActiveChannelId}
                onOpenDirectChat={openDirectChat}
                messages={messages}
                typingByChannel={typingByChannel}
                onTypingChange={sendTypingStatus}
                loadingMsgs={loadingMsgs}
                sseConnected={sseConnected}
                chromeStatus={chromeStatus}
                soundMuted={soundMuted}
                onToggleSound={toggleSoundMuted}
                onRequestChrome={requestChromePermission}
                onTestChrome={testChromeNotification}
                onRefresh={refreshBootstrap}
                onAppendMessage={appendMessage}
                onUpdateMessage={updateMessage}
                onDeleteMessage={removeMessage}
                onStartCall={startCall}
                onModeChange={setMode}
                initialCreateProject={initialCreateProject}
                onClearInitialCreateProject={clearInitialCreateProject}
              />
            </div>
          )}
        </>
      )}
    </>
  );
}
