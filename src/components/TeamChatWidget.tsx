import { useEffect } from "react";
import { useTeamChat } from "../context/ChatContext";
import { TeamChatPanel } from "./TeamChatPanel";
import { Bell, CheckSquare, MessageCircle, X } from "lucide-react";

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
    loadingMsgs,
    sseConnected,
    chromeStatus,
    requestChromePermission,
    testChromeNotification,
    refreshBootstrap,
    appendMessage,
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
        loadingMsgs={loadingMsgs}
        sseConnected={sseConnected}
        chromeStatus={chromeStatus}
        onRequestChrome={requestChromePermission}
        onTestChrome={testChromeNotification}
        onRefresh={refreshBootstrap}
        onAppendMessage={appendMessage}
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
    loadingMsgs,
    sseConnected,
    chromeStatus,
    requestChromePermission,
    testChromeNotification,
    refreshBootstrap,
    appendMessage,
    livePopups,
    dismissPopup,
    totalBadge,
    initialCreateProject,
    clearInitialCreateProject,
    onOpenPmTasks,
  } = useTeamChat();

  const notifPerm = chromeStatus.state;
  const isSecure = chromeStatus.isSecure;

  return (
    <>
      {/* Live Floating Chrome-Style Notification Popups (Top Right) */}
      {livePopups.length > 0 && (
        <div className="fixed top-4 right-4 z-[60] space-y-2 w-80 max-w-[92vw]">
          {livePopups.map((p) => (
            <div
              key={p.id}
              onClick={() => {
                if (p.channelId) {
                  setActiveChannelId(p.channelId);
                  if (!embeddedOpen) setMode("dock");
                } else if (p.taskId && onOpenPmTasks) {
                  onOpenPmTasks(p.clientId);
                }
                dismissPopup(p.id);
              }}
              className="cursor-pointer rounded-xl bg-slate-900 text-white border border-emerald-500/40 shadow-2xl p-3.5 flex items-start gap-3 animate-in fade-in slide-in-from-top-2"
            >
              <div className="h-8 w-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                {p.type === "task_assigned" || p.type === "task_updated" ? (
                  <CheckSquare className="h-4 w-4" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-bold text-white truncate">{p.title}</div>
                <div className="text-slate-300 line-clamp-2 mt-0.5">{p.message}</div>
                <div className="text-[10px] text-emerald-400 mt-1 font-semibold">Click to open →</div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  dismissPopup(p.id);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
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
                  ? "fixed inset-3 md:inset-6 z-50 rounded-2xl shadow-2xl border border-slate-200 overflow-hidden bg-white"
                  : "fixed bottom-4 right-4 z-50 w-[420px] max-w-[calc(100vw-1.5rem)] h-[600px] max-h-[86vh] rounded-2xl shadow-2xl border border-slate-200 overflow-hidden bg-white"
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
                loadingMsgs={loadingMsgs}
                sseConnected={sseConnected}
                chromeStatus={chromeStatus}
                onRequestChrome={requestChromePermission}
                onTestChrome={testChromeNotification}
                onRefresh={refreshBootstrap}
                onAppendMessage={appendMessage}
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
