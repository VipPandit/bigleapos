import { useEffect, useRef, useState } from "react";
import { RemoteCallPeer, useTeamChat } from "../context/ChatContext";
import {
  GripHorizontal,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Square,
  Video,
  VideoOff,
  X,
} from "lucide-react";

interface CallBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

function getInitialCallBox(): CallBox {
  if (typeof window === "undefined") {
    return { x: 40, y: 40, width: 640, height: 440 };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(680, Math.max(280, vw - 32));
  const height = Math.min(460, Math.max(220, vh - 48));
  const x = Math.max(12, Math.round((vw - width) / 2));
  const y = Math.max(12, vh - height - 20);
  return { x, y, width, height };
}

function clampCallBox(next: CallBox): CallBox {
  if (typeof window === "undefined") return next;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const minW = 260;
  const minH = 200;
  const width = Math.min(Math.max(next.width, minW), vw - 16);
  const height = Math.min(Math.max(next.height, minH), vh - 16);
  const x = Math.min(Math.max(8, next.x), Math.max(8, vw - width - 8));
  const y = Math.min(Math.max(8, next.y), Math.max(8, vh - height - 8));
  return { x, y, width, height };
}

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

function RemotePeerTile({ peer, compact = false }: { peer: RemoteCallPeer; compact?: boolean }) {
  const hasVideo = peer.stream.getVideoTracks().some((t) => t.readyState === "live");
  return (
    <div className="relative rounded-xl bg-slate-900 border border-slate-700 overflow-hidden w-full h-full min-h-[110px] flex items-center justify-center">
      <StreamVideo
        stream={peer.stream}
        muted={false}
        className={hasVideo ? "w-full h-full object-contain bg-black" : "hidden"}
      />
      {!hasVideo && (
        <div className="flex flex-col items-center gap-1.5 text-center p-3">
          <div
            className={`rounded-full bg-emerald-500 text-slate-950 font-extrabold flex items-center justify-center shadow-lg ${
              compact ? "h-10 w-10 text-xs" : "h-14 w-14 text-base"
            }`}
          >
            {peer.userName.slice(0, 2).toUpperCase()}
          </div>
          <div className="text-xs font-semibold text-white truncate max-w-full">{peer.userName}</div>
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

  const [fullscreen, setFullscreen] = useState(false);
  const [box, setBox] = useState<CallBox>(() => getInitialCallBox());
  const [nowMs, setNowMs] = useState(() => Date.now());

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!activeCall) {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      return;
    }
    setFullscreen(false);
    setBox(getInitialCallBox());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearInterval(id);
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, [activeCall?.callId]);

  useEffect(() => {
    const onResize = () => setBox((prev) => clampCallBox(prev));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function startMoveDrag(ev: React.PointerEvent<HTMLDivElement>) {
    if (fullscreen || ev.button !== 0) return;
    ev.preventDefault();
    dragCleanupRef.current?.();
    const startX = ev.clientX;
    const startY = ev.clientY;
    const orig = { ...box };

    const onMove = (e: PointerEvent) => {
      setBox(
        clampCallBox({
          ...orig,
          x: orig.x + (e.clientX - startX),
          y: orig.y + (e.clientY - startY),
        })
      );
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      dragCleanupRef.current = null;
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
  }

  function startResizeDrag(dir: ResizeDir, ev: React.PointerEvent<HTMLDivElement>) {
    if (fullscreen || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    dragCleanupRef.current?.();

    const startX = ev.clientX;
    const startY = ev.clientY;
    const orig = { ...box };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minW = 260;
    const minH = 200;

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      let nextX = orig.x;
      let nextY = orig.y;
      let nextW = orig.width;
      let nextH = orig.height;

      if (dir.includes("e")) {
        nextW = Math.min(Math.max(orig.width + dx, minW), vw - orig.x - 8);
      }
      if (dir.includes("s")) {
        nextH = Math.min(Math.max(orig.height + dy, minH), vh - orig.y - 8);
      }
      if (dir.includes("w")) {
        const rightEdge = orig.x + orig.width;
        const proposedX = Math.max(8, Math.min(orig.x + dx, rightEdge - minW));
        nextX = proposedX;
        nextW = rightEdge - proposedX;
      }
      if (dir.includes("n")) {
        const bottomEdge = orig.y + orig.height;
        const proposedY = Math.max(8, Math.min(orig.y + dy, bottomEdge - minH));
        nextY = proposedY;
        nextH = bottomEdge - proposedY;
      }

      setBox({ x: nextX, y: nextY, width: nextW, height: nextH });
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      dragCleanupRef.current = null;
    };
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
  }

  function applyPreset(size: "mini" | "medium" | "full") {
    if (size === "full") {
      setFullscreen(true);
      return;
    }
    setFullscreen(false);
    if (size === "mini") {
      const w = 290;
      const h = 230;
      setBox(
        clampCallBox({
          x: window.innerWidth - w - 16,
          y: window.innerHeight - h - 16,
          width: w,
          height: h,
        })
      );
    } else {
      setBox(getInitialCallBox());
    }
  }

  const localHasVideo = Boolean(
    localScreenStream?.getVideoTracks().length ||
      (!activeCall?.camOff && localCallStream?.getVideoTracks().length)
  );
  const localPreviewStream = localScreenStream || localCallStream;
  const isCompact = !fullscreen && box.width < 380;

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

      {/* Movable & Drag-Resizable Active Call & Screen-Sharing Overlay */}
      {activeCall && (
        <div
          style={
            fullscreen
              ? undefined
              : {
                  left: `${box.x}px`,
                  top: `${box.y}px`,
                  width: `${box.width}px`,
                  height: `${box.height}px`,
                }
          }
          className={
            fullscreen
              ? "fixed inset-3 z-[90] flex flex-col rounded-2xl bg-slate-950 text-white border border-slate-700 shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden"
              : "fixed z-[90] flex flex-col rounded-2xl bg-slate-950 text-white border border-slate-700 shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden"
          }
        >
          {/* Draggable Top Bar */}
          <div
            onPointerDown={startMoveDrag}
            className={`px-3.5 py-2 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 select-none ${
              fullscreen ? "" : "cursor-move"
            }`}
            title={fullscreen ? undefined : "Drag header to move • Drag corners/edges to resize"}
          >
            <div className="flex items-center gap-2 min-w-0">
              {!fullscreen && <GripHorizontal className="h-3.5 w-3.5 text-slate-400 shrink-0" />}
              <span
                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                  activeCall.connected ? "bg-emerald-400 animate-pulse" : "bg-amber-400 animate-ping"
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{activeCall.title}</div>
                <div className="text-[10px] text-emerald-300 font-mono truncate">
                  {activeCall.connected
                    ? `${formatDuration(activeCall.startedAt, nowMs)}`
                    : "Ringing..."}
                  {activeCall.screenSharing ? " • Screen ON" : ""}
                </div>
              </div>
            </div>

            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="flex items-center gap-1 shrink-0"
            >
              <button
                type="button"
                onClick={() => applyPreset("mini")}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
                title="Small PiP Corner Size"
              >
                <Minimize2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyPreset("medium")}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
                title="Default Medium Size"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => applyPreset(fullscreen ? "medium" : "full")}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
                title={fullscreen ? "Exit Fullscreen" : "Fullscreen"}
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Flexible Video / Screen Stage (always stays visible even when resized small!) */}
          <div className="relative flex-1 min-h-0 p-2 bg-slate-950 overflow-hidden">
            <div
              className={`w-full h-full grid gap-2 ${
                remoteCallPeers.length <= 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
              }`}
            >
              {remoteCallPeers.length === 0 ? (
                <div className="rounded-xl bg-slate-900 border border-slate-800 w-full h-full flex flex-col items-center justify-center text-center p-3">
                  <div
                    className={`rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-extrabold flex items-center justify-center mb-1.5 ${
                      isCompact ? "h-10 w-10 text-xs" : "h-14 w-14 text-base"
                    }`}
                  >
                    {activeCall.title.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="text-xs font-semibold text-white truncate max-w-full">
                    {activeCall.title}
                  </div>
                  {!isCompact && (
                    <div className="text-[11px] text-slate-400 mt-1">
                      {activeCall.connected
                        ? "Connected — voice / screen active"
                        : "Calling teammate..."}
                    </div>
                  )}
                </div>
              ) : (
                remoteCallPeers.map((peer) => (
                  <RemotePeerTile key={peer.userId} peer={peer} compact={isCompact} />
                ))
              )}
            </div>

            {localHasVideo && localPreviewStream && (
              <div
                className={`absolute bottom-3 right-3 rounded-xl overflow-hidden border border-emerald-500/60 bg-black shadow-lg ${
                  isCompact ? "w-20 h-14" : "w-32 sm:w-40 h-20 sm:h-24"
                }`}
              >
                <StreamVideo stream={localPreviewStream} muted className="w-full h-full object-contain" />
                {!isCompact && (
                  <div className="absolute bottom-1 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[9px] text-emerald-300 font-semibold">
                    {activeCall.screenSharing ? "You (Screen)" : "You"}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Call Control Bar */}
          <div className="px-3 py-2.5 bg-slate-900 border-t border-slate-800 flex items-center justify-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={toggleCallAudio}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                activeCall.micMuted
                  ? "bg-red-500/20 text-red-300 border border-red-500/40"
                  : "bg-slate-800 hover:bg-slate-700 text-white"
              }`}
              title={activeCall.micMuted ? "Unmute Mic" : "Mute Mic"}
            >
              {activeCall.micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {!isCompact && <span>{activeCall.micMuted ? "Unmute" : "Mute"}</span>}
            </button>

            <button
              type="button"
              onClick={() => void toggleCallVideo()}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                !activeCall.camOff
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200"
              }`}
              title={activeCall.camOff ? "Turn Camera ON" : "Turn Camera OFF"}
            >
              {activeCall.camOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
              {!isCompact && <span>{activeCall.camOff ? "Cam Off" : "Cam On"}</span>}
            </button>

            <button
              type="button"
              onClick={() => void toggleCallScreenShare()}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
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
              {!isCompact && <span>{activeCall.screenSharing ? "Stop Share" : "Screen"}</span>}
            </button>

            <button
              type="button"
              onClick={endCall}
              className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-md"
              title="End Call"
            >
              <PhoneOff className="h-4 w-4" />
              <span>End</span>
            </button>
          </div>

          {/* Drag-Resize Handles on All Edges & Bottom-Right Visible Grip */}
          {!fullscreen && (
            <>
              <div
                onPointerDown={(e) => startResizeDrag("n", e)}
                className="absolute top-0 left-2 right-2 h-1.5 cursor-ns-resize"
              />
              <div
                onPointerDown={(e) => startResizeDrag("s", e)}
                className="absolute bottom-0 left-2 right-4 h-1.5 cursor-ns-resize"
              />
              <div
                onPointerDown={(e) => startResizeDrag("e", e)}
                className="absolute top-2 bottom-4 right-0 w-1.5 cursor-ew-resize"
              />
              <div
                onPointerDown={(e) => startResizeDrag("w", e)}
                className="absolute top-2 bottom-2 left-0 w-1.5 cursor-ew-resize"
              />
              <div
                onPointerDown={(e) => startResizeDrag("nw", e)}
                className="absolute top-0 left-0 h-3 w-3 cursor-nwse-resize"
              />
              <div
                onPointerDown={(e) => startResizeDrag("ne", e)}
                className="absolute top-0 right-0 h-3 w-3 cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startResizeDrag("sw", e)}
                className="absolute bottom-0 left-0 h-3 w-3 cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startResizeDrag("se", e)}
                title="Drag corner to resize call window"
                className="absolute bottom-0 right-0 h-4 w-4 cursor-nwse-resize flex items-end justify-end p-0.5 text-slate-400 hover:text-emerald-400"
              >
                <svg viewBox="0 0 12 12" className="h-3 w-3 fill-current">
                  <path d="M11 2L2 11h2.2L11 4.2V2zm0 4.5L6.5 11H9l2-2V6.5z" />
                </svg>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
