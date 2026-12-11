import { useEffect, useState } from "react";
import { Download, ExternalLink, Maximize2, X, ZoomIn, ZoomOut } from "lucide-react";

export interface LightboxPayload {
  url: string;
  title?: string;
  subtitle?: string;
}

export function openImageLightbox(payload: LightboxPayload) {
  if (!payload?.url) return;
  window.dispatchEvent(new CustomEvent<LightboxPayload>("bigleap:open-image", { detail: payload }));
}

export function ImageLightbox() {
  const [item, setItem] = useState<LightboxPayload | null>(null);
  const [zoom, setZoom] = useState<number>(1);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<LightboxPayload>).detail;
      if (detail?.url) {
        setItem(detail);
        setZoom(1);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setItem(null);
    };
    window.addEventListener("bigleap:open-image", onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("bigleap:open-image", onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/85 backdrop-blur-sm flex flex-col p-4 sm:p-6"
      onClick={() => setItem(null)}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between gap-4 text-white max-w-6xl w-full mx-auto pb-3 border-b border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="text-sm sm:text-base font-bold truncate flex items-center gap-2">
            <Maximize2 className="h-4 w-4 text-violet-400 shrink-0" />
            <span className="truncate">{item.title || "Creative Preview"}</span>
          </div>
          {item.subtitle && <div className="text-xs text-slate-300 truncate">{item.subtitle}</div>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
            title="Zoom Out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="text-xs font-mono text-slate-200 w-12 text-center">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
            title="Zoom In"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <a
            href={item.url}
            download={(item.title || "creative").replace(/[^a-zA-Z0-9_-]/g, "_") + ".png"}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </a>
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            New Tab
          </a>
          <button
            type="button"
            onClick={() => setItem(null)}
            className="p-2 rounded-lg bg-white/10 hover:bg-red-500/80 text-white"
            title="Close (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Image Area */}
      <div
        className="flex-1 flex items-center justify-center overflow-auto py-4"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={item.url}
          alt={item.title || "Full size image"}
          style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
          className="max-h-[80vh] max-w-[92vw] rounded-xl shadow-2xl border border-white/10 object-contain transition-transform duration-150 bg-slate-900"
        />
      </div>
    </div>
  );
}
