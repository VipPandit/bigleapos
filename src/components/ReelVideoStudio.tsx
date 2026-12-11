import { useRef, useState } from "react";
import { Button, PlatformIcon } from "./ui";
import { api, withAuthToken } from "../lib/api";
import { renderMotionReelVideo } from "../lib/reelVideoRenderer";
import { variantLabel } from "./LogoDropzone";
import { Clapperboard, Download, Film, Loader2, Sparkles, Upload, Video } from "lucide-react";

type ReelVideoStudioProps = {
  post: any;
  project: any;
  isBusy: boolean;
  onRunAction: (action: () => Promise<any>, noticeMsg: string) => Promise<void>;
  onError: (err: any) => void;
};

export function ReelVideoStudio({ post, project, isBusy, onRunAction, onError }: ReelVideoStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [duration, setDuration] = useState<string>(post.reelDuration || "30s");
  const [sceneCount, setSceneCount] = useState<number>(
    Array.isArray(post.reelScenes) && post.reelScenes.length >= 2 ? post.reelScenes.length : 3
  );
  const [videoStyle, setVideoStyle] = useState<string>(
    post.imageStyle || project?.imageStylePreference || "Cinematic vertical brand reel, high-contrast studio motion"
  );
  const [imageDos, setImageDos] = useState<string>(post.imageDos || project?.imageDos || "");
  const [imageDonts, setImageDonts] = useState<string>(post.imageDonts || project?.imageDonts || "");
  const [logoVariant, setLogoVariant] = useState<string>(post.logoVariantUsed || "auto");
  const [extraPrompt, setExtraPrompt] = useState<string>("");
  const [renderingMsg, setRenderingMsg] = useState<string>("");

  const logosList: any[] = Array.isArray(project?.logos) ? project.logos : [];
  const scenes: any[] = Array.isArray(post.reelScenes) ? post.reelScenes : [];
  const hasVideoFile = Boolean(post.mediaUrl && (post.mediaType === "video" || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(post.mediaUrl)));
  const hasSceneFrames = scenes.some((s) => Boolean(s.mediaUrl));

  async function compileAndUploadScenes(sceneList: any[]) {
    setRenderingMsg("Compiling vertical 9:16 Motion Reel video in browser...");
    try {
      const videoFile = await renderMotionReelVideo({
        scenes: sceneList,
        brandName: project?.name || post.clientName || "Brand",
        brandColor: project?.color || "#2563eb",
      });
      if (videoFile) {
        setRenderingMsg("Saving compiled Reel video...");
        await api.uploadPostMedia(post.id, videoFile);
        return true;
      }
      return false;
    } finally {
      setRenderingMsg("");
    }
  }

  async function handleCreateVideo() {
    await onRunAction(async () => {
      const res: any = await api.createReelVideo(post.id, {
        duration,
        sceneCount,
        videoStyle,
        imageDos,
        imageDonts,
        logoVariant,
        extraPrompt,
      });
      if (res?.mode === "storyboard-ready" && Array.isArray(res.scenes) && res.scenes.some((s: any) => s.mediaUrl)) {
        await compileAndUploadScenes(res.scenes).catch(() => {});
      }
    }, `Reel video & script created for "${post.topic}"`);
  }

  async function handleUploadVideoFile(file: File | null) {
    if (!file) return;
    try {
      await onRunAction(() => api.uploadPostMedia(post.id, file), `Uploaded Reel video "${file.name}" for ${post.topic}`);
    } catch (err) {
      onError(err);
    }
  }

  const working = isBusy || Boolean(renderingMsg);

  return (
    <div className="rounded-xl border-2 border-violet-200 bg-gradient-to-br from-white to-violet-50/30 p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start shadow-xs">
      {/* Left: Playable Vertical Video Preview / Scenes */}
      <div className="md:col-span-4 space-y-2">
        {hasVideoFile ? (
          <div className="rounded-xl overflow-hidden bg-slate-950 border border-slate-800 shadow">
            <video
              controls
              playsInline
              preload="metadata"
              src={withAuthToken(post.mediaUrl)}
              className="w-full aspect-[9/16] max-h-[380px] object-contain bg-black"
            />
          </div>
        ) : hasSceneFrames ? (
          <div className="rounded-xl border border-violet-200 bg-slate-950 p-3 space-y-2 text-white">
            <div className="text-[11px] font-bold flex items-center gap-1.5 text-violet-300">
              <Film className="h-3.5 w-3.5" /> {scenes.filter((s) => s.mediaUrl).length} Reel Scene Keyframes Ready
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {scenes.map((sc: any) => (
                <div key={sc.sceneNumber} className="aspect-[9/16] rounded-lg overflow-hidden bg-slate-900 border border-slate-700 relative">
                  {sc.mediaUrl && <img src={withAuthToken(sc.mediaUrl)} alt={`Scene ${sc.sceneNumber}`} className="w-full h-full object-cover" />}
                  <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/70 text-[9px] font-bold">
                    S{sc.sceneNumber}
                  </span>
                </div>
              ))}
            </div>
            <Button
              size="sm"
              className="w-full justify-center"
              disabled={working}
              onClick={() =>
                onRunAction(() => compileAndUploadScenes(scenes), `Rendered vertical Reel video for ${post.topic}`)
              }
            >
              {renderingMsg ? renderingMsg : "Compile Motion Reel Video"}
            </Button>
          </div>
        ) : (
          <div
            className="aspect-[9/16] max-h-[360px] mx-auto rounded-xl flex flex-col items-center justify-center p-4 text-center text-white border border-violet-300"
            style={{ background: `linear-gradient(155deg, ${project?.secondaryColor || "#0f172a"}, ${project?.color || "#7c3aed"})` }}
          >
            <Clapperboard className="h-9 w-9 opacity-85 mb-2" />
            <div className="px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-bold uppercase tracking-wider mb-2">
              Reel / Short Video ({duration})
            </div>
            <div className="text-sm font-bold line-clamp-3">{post.topic}</div>
            <div className="text-[11px] opacity-80 mt-2">
              Yeh Reel slot hai — right side se <strong>Create Reel Video</strong> click karein ya apna MP4 upload karein.
            </div>
          </div>
        )}

        {hasVideoFile && (
          <a
            href={withAuthToken(post.mediaUrl)}
            download={`${post.id}-reel.webm`}
            target="_blank"
            rel="noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Download / Open Video
          </a>
        )}
      </div>

      {/* Right: Reel Video Creation Controls */}
      <div className="md:col-span-8 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PlatformIcon platform={post.platform} size={14} />
            <span className="px-2 py-0.5 rounded-full bg-fuchsia-100 text-fuchsia-800 text-[10px] font-bold uppercase">
              Reel Video Studio
            </span>
            <span className="text-sm font-bold text-slate-900">{post.topic}</span>
          </div>
          <span className="text-[11px] text-slate-400">{post.scheduledDate} {post.scheduledTime}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Video Duration</label>
            <select
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs"
            >
              <option value="15s">15 Seconds (Crisp Hook)</option>
              <option value="30s">30 Seconds (Standard Reel)</option>
              <option value="45s">45 Seconds (Story / Demo)</option>
              <option value="60s">60 Seconds (Deep Walkthrough)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">AI Video Scenes</label>
            <select
              value={sceneCount}
              onChange={(e) => setSceneCount(Number(e.target.value) || 3)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs"
            >
              <option value={2}>2 Scenes</option>
              <option value={3}>3 Scenes (Recommended)</option>
              <option value={4}>4 Scenes</option>
              <option value={5}>5 Scenes</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Logo Variant</label>
            <select
              value={logoVariant}
              onChange={(e) => setLogoVariant(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs"
            >
              <option value="auto">Auto (Best Match)</option>
              {logosList.map((l: any) => (
                <option key={l.id} value={l.variant}>
                  {l.label || variantLabel(l.variant)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Video Style / Look (Kis tarah ki Reel banani hai)
            </label>
            <input
              value={videoStyle}
              onChange={(e) => setVideoStyle(e.target.value)}
              placeholder="e.g. Fast-paced product close-ups, bold subtitle overlays..."
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-violet-700 mb-1">
              Extra Video Direction / Custom Prompt
            </label>
            <input
              value={extraPrompt}
              onChange={(e) => setExtraPrompt(e.target.value)}
              placeholder="e.g. Show warehouse robot opening shot + bold offer CTA..."
              className="w-full px-2.5 py-1.5 border border-violet-200 bg-violet-50/30 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-emerald-700 mb-1">Do's (Video me zaroor dikhe)</label>
            <input
              value={imageDos}
              onChange={(e) => setImageDos(e.target.value)}
              placeholder="e.g. Strong 3-sec hook text, clean vertical framing"
              className="w-full px-2.5 py-1.5 border border-emerald-200 bg-emerald-50/30 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-rose-700 mb-1">Don'ts (Avoid)</label>
            <input
              value={imageDonts}
              onChange={(e) => setImageDonts(e.target.value)}
              placeholder="e.g. No long static text paragraphs, no clutter"
              className="w-full px-2.5 py-1.5 border border-rose-200 bg-rose-50/30 rounded-lg text-xs"
            />
          </div>
        </div>

        {post.script && (
          <div className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-1 max-h-36 overflow-y-auto">
            <div className="text-[10px] font-bold uppercase tracking-wider text-violet-700">
              AI Reel Script & Shot Breakdown
            </div>
            <pre className="text-[11px] text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">{post.script}</pre>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            size="sm"
            icon={working ? Loader2 : Video}
            disabled={working}
            onClick={handleCreateVideo}
          >
            {renderingMsg
              ? renderingMsg
              : isBusy
                ? "Creating Reel Video..."
                : hasVideoFile
                  ? "Regenerate Reel Video (AI)"
                  : "Create Reel Video (AI)"}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            className="hidden"
            onChange={(e) => {
              handleUploadVideoFile(e.target.files?.[0] || null);
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            variant="secondary"
            icon={Upload}
            disabled={working}
            onClick={() => fileInputRef.current?.click()}
          >
            Upload Own Video (.mp4)
          </Button>
          {!hasVideoFile && (
            <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-violet-600" /> AI script + 9:16 video generate karega (static image nahi)
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
