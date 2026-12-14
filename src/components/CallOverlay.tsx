import { useEffect, useRef, useState } from "react";
import { RemoteCallPeer, useTeamChat } from "../context/ChatContext";
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Video,
  VideoOff,
  X,
} from "lucide-react";

function StreamVideo({
  stream,
  muted = false,
  className = "",
}: {
  stream: MediaStream | null;
  muted?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream || null;
  }, [stream]);

  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
}

function RemotePeerTile({ peer }: { peer: RemoteCallPeer }) {
  const hasVideo = peer.stream.getVideoTracks().some((t) => t.readyState === "live");
  return (
    <div className="relative rounded-xl bg-slate-900 border border-slate-700 overflow-hidden aspect-video flex items-center justify-center">
      <StreamVideo
        stream={peer.stream}
        muted={false}
        className={hasVideo ? "w-full h-full object-contain bg-black" : "hidden"}
      />
      {!hasVideo && (
        <div className="flex flex-col items-center gap-2 text-center p-4">
          <div className="h-14 w-14 rounded-full bg-emerald-500 text-slate-950 font-extrabold text-base flex items-center justify-center shadow-lg">
            {peer.userName.slice(0, 2).toUpperCase()}
          </div>
          <div className="text-xs font-semibold text-white">{peer.userName}</div>
          <div className="text-[10px] text-emerald-300">Connected (Voice)</div>
        </div>
      )}
      <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold flex items-center gap-1.5">
        <span>{peer.userName}</span>
        {peer.screenSharing && (
          <span className="px-1 rounded bg-emerald-500/30 text-emerald-300 text-[9px]">Screen</span>
        )}
      </div>
    </div>
  );
}

function formatDuration(startedAt: number, nowMs: number) {
  const totalSec = Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function CallOverlay() {
  const {
    incomingCall,
    activeCall,
    localCallStream,
    localScreenStream,
    remoteCallPeers,
    callNotice,
    clearCallNotice,
    acceptIncomingCall,
    rejectIncomingCall,
    endCall,
    toggleCallAudio,
    toggleCallVideo,
    toggleCallScreenShare,
  } = useTeamChat();

  const [expanded, setExpanded] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!activeCall) return;
    setExpanded(true);
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeCall?.callId]);

  const localHasVideo = Boolean(
    localScreenStream?.getVideoTracks().length ||
      (!activeCall?.camOff && localCallStream?.getVideoTracks().length)
  );
  const localPreviewStream = localScreenStream || localCallStream;

  return (
    <>
      {callNotice && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-2xl border border-slate-700 flex items-center gap-2">
          <span>{callNotice}</span>
          <button type="button" onClick={clearCallNotice} className="text-slate-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* WhatsApp-Style Incoming Call Modal / Card */}
      {incomingCall && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[95] w-[360px] max-w-[94vw] rounded-2xl bg-[#111b21] text-white border border-emerald-500/60 shadow-[0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden animate-in fade-in slide-in-from-top-3">
          <div className="px-4 py-2 bg-[#005c4b] flex items-center justify-between text-[11px] font-bold text-emerald-100">
            <span className="inline-flex items-center gap-1.5">
              <PhoneIncoming className="h-3.5 w-3.5 animate-bounce" />
              Incoming{" "}
              {incomingCall.mode === "video"
                ? "Video Call"
                : incomingCall.mode === "screen"
                ? "Screen Share Call"
                : "Voice Call"}
            </span>
            {incomingCall.channelName && (
              <span className="px-2 py-0.5 rounded bg-black/25 truncate max-w-[140px]">
                {incomingCall.channelName}
              </span>
            )}
          </div>

          <div className="p-4 flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-full bg-[#00a884] text-[#08241d] font-extrabold text-sm flex items-center justify-center shrink-0 animate-pulse">
              {incomingCall.fromUserName.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold truncate">{incomingCall.fromUserName}</div>
              <div className="text-xs text-slate-300">is calling you on Big Leap...</div>
            </div>
          </div>

          <div className="px-4 pb-4 flex items-center gap-2">
            <button
              type="button"
              onClick={rejectIncomingCall}
              className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <PhoneOff className="h-4 w-4" /> Decline
            </button>
            <button
              type="button"
              onClick={() => void acceptIncomingCall(incomingCall.mode)}
              className="flex-1 py-2 rounded-xl bg-[#00a884] hover:bg-[#02c197] text-[#062019] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
            >
              {incomingCall.mode === "video" ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
              Accept
            </button>
          </div>
        </div>
      )}

      {/* Active Call & Screen-Sharing Floating Overlay */}
      {activeCall && (
        <div
          className={
            expanded
              ? "fixed bottom-5 left-1/2 -translate-x-1/2 z-[90] w-[720px] max-w-[96vw] rounded-2xl bg-slate-950 text-white border border-slate-700 shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden"
              : "fixed bottom-5 left-5 z-[90] w-80 max-w-[92vw] rounded-2xl bg-slate-950 text-white border border-slate-700 shadow-2xl overflow-hidden"
          }
        >
          {/* Call Top Bar */}
          <div className="px-4 py-2.5 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                  activeCall.connected ? "bg-emerald-400 animate-pulse" : "bg-amber-400 animate-ping"
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{activeCall.title}</div>
                <div className="text-[10px] text-emerald-300 font-mono">
                  {activeCall.connected
                    ? `Connected • ${formatDuration(activeCall.startedAt, nowMs)}`
                    : "Ringing... Waiting for teammate to accept"}
                  {activeCall.screenSharing ? " • Screen Sharing ON" : ""}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
              title={expanded ? "Minimize Call Window" : "Expand Call Window"}
            >
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>

          {/* Video / Screen Stage (always mounted cleanly so remote <video>/<audio> keep playing) */}
          <div className={expanded ? "p-3 space-y-2.5 max-h-[62vh] overflow-y-auto bg-slate-950" : "hidden"}>
            <div
              className={`grid gap-2.5 ${
                remoteCallPeers.length <= 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
              }`}
            >
              {remoteCallPeers.length === 0 ? (
                <div className="rounded-xl bg-slate-900 border border-slate-800 aspect-video max-h-64 flex flex-col items-center justify-center text-center p-4">
                  <div className="h-14 w-14 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-extrabold text-base flex items-center justify-center mb-2">
                    {activeCall.title.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="text-xs font-semibold text-white">{activeCall.title}</div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {activeCall.connected
                      ? "Connected — voice / screen active"
                      : "Calling teammate... unke Accept karte hi live voice/video connect hoga."}
                  </div>
                </div>
              ) : (
                remoteCallPeers.map((peer) => <RemotePeerTile key={peer.userId} peer={peer} />)
              )}
            </div>

            {localHasVideo && localPreviewStream && (
              <div className="flex items-center justify-end">
                <div className="relative w-40 rounded-xl overflow-hidden border border-emerald-500/50 bg-black shadow-lg">
                  <StreamVideo stream={localPreviewStream} muted className="w-full h-24 object-contain" />
                  <div className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] text-emerald-300 font-semibold">
                    {activeCall.screenSharing ? "You (Screen)" : "You (Camera)"}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Call Control Bar */}
          <div className="px-4 py-3 bg-slate-900 border-t border-slate-800 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={toggleCallAudio}
              className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                activeCall.micMuted
                  ? "bg-red-500/20 text-red-300 border border-red-500/40"
                  : "bg-slate-800 hover:bg-slate-700 text-white"
              }`}
              title={activeCall.micMuted ? "Unmute Mic" : "Mute Mic"}
            >
              {activeCall.micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span className="hidden sm:inline">{activeCall.micMuted ? "Unmute" : "Mute"}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleCallVideo()}
              className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                !activeCall.camOff
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200"
              }`}
              title={activeCall.camOff ? "Turn Camera ON" : "Turn Camera OFF"}
            >
              {activeCall.camOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
              <span className="hidden sm:inline">{activeCall.camOff ? "Cam Off" : "Cam On"}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleCallScreenShare()}
              className={`px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                activeCall.screenSharing
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200"
              }`}
              title={activeCall.screenSharing ? "Stop Screen Share" : "Share Screen"}
            >
              {activeCall.screenSharing ? (
                <MonitorOff className="h-4 w-4" />
              ) : (
                <MonitorUp className="h-4 w-4 text-emerald-400" />
              )}
              <span className="hidden sm:inline">
                {activeCall.screenSharing ? "Stop Share" : "Share Screen"}
              </span>
            </button>

            <button
              type="button"
              onClick={endCall}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md"
              title="End Call"
            >
              <PhoneOff className="h-4 w-4" />
              <span>End</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
