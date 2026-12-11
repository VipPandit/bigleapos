import { withAuthToken } from "./api";

export type ReelSceneFrame = {
  sceneNumber: number;
  durationSec: number;
  captionText: string;
  mediaUrl: string;
};

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

export async function renderMotionReelVideo({
  scenes,
  brandName = "Brand",
  brandColor = "#2563eb",
}: {
  scenes: ReelSceneFrame[];
  brandName?: string;
  brandColor?: string;
}): Promise<File | null> {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") return null;
  const validScenes = (scenes || []).filter((s) => s.mediaUrl);
  if (validScenes.length === 0) return null;

  // Load each frame as ImageBitmap via same-origin fetch (never taints canvas)
  const loadedFrames: { bmp: ImageBitmap; durationMs: number; caption: string }[] = [];
  for (const s of validScenes) {
    try {
      const res = await fetch(withAuthToken(s.mediaUrl));
      if (!res.ok) continue;
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      loadedFrames.push({
        bmp,
        durationMs: Math.max(2500, Math.min(8000, (Number(s.durationSec) || 4) * 1000)),
        caption: s.captionText || "",
      });
    } catch {
      // skip unreadable frame
    }
  }
  if (loadedFrames.length === 0) return null;

  const width = 720;
  const height = 1280;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx || typeof canvas.captureStream !== "function") {
    loadedFrames.forEach((f) => f.bmp.close());
    return null;
  }

  const mimeCandidates = [
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";
  const ext = chosenMime.includes("mp4") ? "mp4" : "webm";

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 3_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const totalMs = loadedFrames.reduce((sum, f) => sum + f.durationMs, 0);
  const crossfadeMs = 420;

  const drawCoverBitmap = (bmp: ImageBitmap, scale: number, panX: number, alpha = 1) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    const baseScale = Math.max(width / bmp.width, height / bmp.height) * scale;
    const drawW = bmp.width * baseScale;
    const drawH = bmp.height * baseScale;
    const x = (width - drawW) / 2 + panX;
    const y = (height - drawH) / 2;
    ctx.drawImage(bmp, x, y, drawW, drawH);
    ctx.restore();
  };

  const renderFrame = (elapsedMs: number) => {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, width, height);

    let cursor = 0;
    let currentIdx = loadedFrames.length - 1;
    let localElapsed = 0;
    for (let i = 0; i < loadedFrames.length; i++) {
      if (elapsedMs < cursor + loadedFrames[i].durationMs) {
        currentIdx = i;
        localElapsed = elapsedMs - cursor;
        break;
      }
      cursor += loadedFrames[i].durationMs;
    }

    const cur = loadedFrames[currentIdx];
    const progress = Math.min(1, Math.max(0, localElapsed / cur.durationMs));
    const zoom = 1.0 + progress * 0.08;
    const pan = (currentIdx % 2 === 0 ? 1 : -1) * (progress - 0.5) * 26;

    drawCoverBitmap(cur.bmp, zoom, pan, 1);

    // Smooth crossfade from previous scene at the start of a new scene
    if (currentIdx > 0 && localElapsed < crossfadeMs) {
      const prev = loadedFrames[currentIdx - 1];
      const prevAlpha = 1 - localElapsed / crossfadeMs;
      drawCoverBitmap(prev.bmp, 1.08, 0, Math.max(0, prevAlpha));
    }

    // Bottom cinematic gradient scrim + animated kinetic caption pill
    const grad = ctx.createLinearGradient(0, height * 0.68, 0, height);
    grad.addColorStop(0, "rgba(15, 23, 42, 0)");
    grad.addColorStop(1, "rgba(15, 23, 42, 0.88)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, height * 0.68, width, height * 0.32);

    // Scene progress bar along top edge
    const segW = (width - 64 - (loadedFrames.length - 1) * 8) / loadedFrames.length;
    for (let j = 0; j < loadedFrames.length; j++) {
      const sx = 32 + j * (segW + 8);
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.fillRect(sx, 22, segW, 5);
      const fillRatio = j < currentIdx ? 1 : j === currentIdx ? progress : 0;
      if (fillRatio > 0) {
        ctx.fillStyle = brandColor || "#ffffff";
        ctx.fillRect(sx, 22, segW * fillRatio, 5);
      }
    }

    if (cur.caption) {
      ctx.font = "bold 34px Inter, system-ui, sans-serif";
      const lines = wrapCanvasText(ctx, cur.caption, width - 96);
      const lineH = 44;
      const boxH = lines.length * lineH + 34;
      const boxY = height - boxH - 86;

      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.beginPath();
      ctx.roundRect(36, boxY, width - 72, boxH, 20);
      ctx.fill();

      ctx.strokeStyle = brandColor || "#6366f1";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      lines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, boxY + 46 + idx * lineH);
      });
    }

    // Subtle footer brand tag
    ctx.font = "600 20px Inter, system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.textAlign = "center";
    ctx.fillText(brandName, width / 2, height - 36);
  };

  return await new Promise<File | null>((resolve) => {
    recorder.onstop = () => {
      loadedFrames.forEach((f) => f.bmp.close());
      if (chunks.length === 0) {
        resolve(null);
        return;
      }
      const blob = new Blob(chunks, { type: chosenMime });
      resolve(new File([blob], `reel-${Date.now()}.${ext}`, { type: chosenMime }));
    };

    recorder.start(250);
    const startPerf = performance.now();
    const stepMs = 33; // ~30 fps deterministic stepping for smooth browser encoding
    let elapsed = 0;

    const timer = window.setInterval(() => {
      elapsed = performance.now() - startPerf;
      if (elapsed >= totalMs) {
        renderFrame(totalMs - 1);
        window.clearInterval(timer);
        setTimeout(() => recorder.stop(), 120);
        return;
      }
      renderFrame(elapsed);
    }, stepMs);
  });
}
