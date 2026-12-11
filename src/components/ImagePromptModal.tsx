import { useEffect, useState } from "react";
import { Card } from "./ui";
import { api, withAuthToken } from "../lib/api";
import { openImageLightbox } from "./ImageLightbox";
import { variantLabel } from "./LogoDropzone";
import { CheckCircle2, Eye, Loader2, Pencil, RefreshCw, Sparkles, X } from "lucide-react";

const IMAGE_STYLE_PRESETS = [
  "Product Showcase",
  "Minimal Typography",
  "Realistic Lifestyle",
  "Modern 3D Graphic",
  "Offer / Promo Banner",
  "Editorial Infographics",
];

type ImagePromptModalProps = {
  open: boolean;
  post: any | null;
  client?: any | null;
  onClose: () => void;
  onGenerated: (msg?: string) => Promise<void> | void;
};

export function ImagePromptModal({ open, post, client, onClose, onGenerated }: ImagePromptModalProps) {
  const [mode, setMode] = useState<"edit" | "generate">("generate");
  const [prompt, setPrompt] = useState("");
  const [extraPrompt, setExtraPrompt] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [imageStyle, setImageStyle] = useState("");
  const [imageDos, setImageDos] = useState("");
  const [imageDonts, setImageDonts] = useState("");
  const [logoVariant, setLogoVariant] = useState("auto");
  const [alsoPolishCaption, setAlsoPolishCaption] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !post) return;
    setErr(null);
    setMode(post.mediaUrl ? "edit" : "generate");
    setEditPrompt("");
    setExtraPrompt("");
    setAlsoPolishCaption(false);
    setImageStyle(post.imageStyle || client?.imageStylePreference || "");
    setImageDos(post.imageDos || client?.imageDos || "");
    setImageDonts(post.imageDonts || client?.imageDonts || "");
    setLogoVariant(post.logoVariantUsed || "auto");
    setPrompt(
      post.imagePrompt ||
        `Modern branded ${post.platform || "Instagram"} visual for ${client?.name || post.clientName}: ${post.topic}`
    );
  }, [open, post, client]);

  if (!open || !post) return null;

  const clientLogos: any[] = Array.isArray(client?.logos) ? client.logos : [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);

    if (mode === "edit" && post.mediaUrl) {
      if (editPrompt.trim().length < 3) {
        setErr("Batayein is existing image me kya change karna hai (e.g. background dark blue karo, heading bold white me karo).");
        return;
      }
      setBusy(true);
      try {
        const res: any = await api.editPostImage(post.id, {
          editPrompt: editPrompt.trim(),
          imageDos: imageDos.trim(),
          imageDonts: imageDonts.trim(),
          logoVariant,
        });
        await onGenerated(
          `Edited same image (${res.modelUsed || "AI"}${res.logoLabel ? `, ${res.logoLabel}` : ""}) for ${post.topic}`
        );
        onClose();
      } catch (e: any) {
        setErr(e?.message || "Image editing failed");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!prompt.trim() && !extraPrompt.trim()) {
      setErr("Enter an image prompt or extra visual instruction first.");
      return;
    }
    setBusy(true);
    try {
      if (alsoPolishCaption && !post.versionLocked) {
        await api.regeneratePost(post.id, "caption");
      }
      const res: any = await api.generateChatGPTImage(post.id, prompt.trim(), extraPrompt.trim(), {
        imageStyle: imageStyle.trim(),
        imageDos: imageDos.trim(),
        imageDonts: imageDonts.trim(),
        logoVariant,
      });
      await onGenerated(
        `Generated ${res.modelUsed || "AI"} visual${res.logoLabel ? ` (${res.logoLabel})` : res.logoEmbedded ? " with Brand Logo" : ""} for ${post.topic}`
      );
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Image generation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-600" />
              {post.mediaUrl ? "Edit Existing Image or Regenerate" : "Image Guidance (Style, Do's & Don'ts) + Generate"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {post.clientName} • {post.platform} • {post.topic}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Active Brand Guidance & Multi-Logo Strip */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            {client?.logoUrl ? (
              <img
                src={withAuthToken(client.logoUrl)}
                alt={client?.name}
                className="h-9 w-9 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
              />
            ) : (
              <div
                className="h-9 w-9 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
                style={{ backgroundColor: client?.color || "#6366f1" }}
              >
                {client?.logo || (post.clientName || "B").slice(0, 2)}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>
                  {clientLogos.length > 0
                    ? `${clientLogos.length} Brand Logo variant(s) ready — AI auto-selects best match`
                    : client?.logoUrl
                      ? "Uploaded Brand Logo will be embedded in corner"
                      : "Using Brand Colors & Guidelines"}
                </span>
              </div>
              {client?.guidelines && (
                <div className="text-[11px] text-slate-500 truncate max-w-md">
                  Guidance: {client.guidelines}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="h-4 w-4 rounded border border-slate-300" style={{ backgroundColor: client?.color || "#6366f1" }} />
            <span className="h-4 w-4 rounded border border-slate-300" style={{ backgroundColor: client?.secondaryColor || "#0f172a" }} />
          </div>
        </div>

        {/* Current Image Preview + Mode Switcher */}
        {post.mediaUrl && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 bg-white">
              <img
                src={withAuthToken(post.mediaUrl)}
                alt={post.topic}
                className="h-20 w-20 rounded-lg object-cover border border-slate-200 shrink-0 cursor-pointer"
                onClick={() =>
                  openImageLightbox({
                    url: withAuthToken(post.mediaUrl),
                    title: post.topic,
                    subtitle: `${post.clientName} • ${post.platform}`,
                  })
                }
              />
              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                  <span>Current Image Preview</span>
                  {post.logoVariantUsed && (
                    <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 text-[10px] font-semibold">
                      Logo: {variantLabel(post.logoVariantUsed)}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  Isi image me change karne ke liye <strong>Edit Same Image</strong> use karein, ya bilkul nayi image ke liye <strong>Regenerate New</strong>.
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openImageLightbox({
                      url: withAuthToken(post.mediaUrl),
                      title: post.topic,
                      subtitle: `${post.clientName} • ${post.platform}`,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                >
                  <Eye className="h-3.5 w-3.5" /> View Full Size
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode("edit")}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  mode === "edit" ? "bg-white text-violet-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Same Image (Prompt Change)
              </button>
              <button
                type="button"
                onClick={() => setMode("generate")}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                  mode === "generate" ? "bg-white text-violet-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Regenerate New Image
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {err && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
              {err}
            </div>
          )}

          {mode === "edit" && post.mediaUrl ? (
            <div>
              <label className="block font-semibold text-violet-800 mb-1">
                Same Image Edit Prompt (Isi image me kya change karna hai?) *
              </label>
              <textarea
                required
                rows={3}
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                placeholder="e.g. Background ko dark navy gradient kar do, heading bold bright yellow me rakho, right side product me soft glow add karo..."
                className="w-full px-3 py-2 border border-violet-300 bg-violet-50/30 rounded-lg text-sm"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Kis Tarah Ki Image Banani Hai? (Style / Visual Type)
                </label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {IMAGE_STYLE_PRESETS.map((preset) => (
                    <button
                      type="button"
                      key={preset}
                      onClick={() => setImageStyle(preset)}
                      className={`px-2 py-0.5 rounded-full text-[11px] border ${
                        imageStyle === preset
                          ? "bg-violet-600 text-white border-violet-600"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  value={imageStyle}
                  onChange={(e) => setImageStyle(e.target.value)}
                  placeholder="e.g. Clean studio product shot with modern bold headline..."
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Image Prompt (Visual Scene + Text Style)
                </label>
                <textarea
                  required
                  rows={2}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe scene, layout, mood, product focus, and visual details..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-violet-700 mb-1">
                  Extra Visual Detail (Optional)
                </label>
                <textarea
                  rows={2}
                  value={extraPrompt}
                  onChange={(e) => setExtraPrompt(e.target.value)}
                  placeholder="e.g. Clean sunset metallic industrial background, bold golden accent glow..."
                  className="w-full px-3 py-2 border border-violet-200 bg-violet-50/30 rounded-lg text-xs"
                />
              </div>
            </>
          )}

          {/* Do's and Don'ts + Logo Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-emerald-700 mb-1">
                Do's — Kaise Banaye (Include)
              </label>
              <textarea
                rows={2}
                value={imageDos}
                onChange={(e) => setImageDos(e.target.value)}
                placeholder="e.g. Clean center focus, readable bold headline, brand colors visible, bright studio light"
                className="w-full px-2.5 py-1.5 border border-emerald-200 bg-emerald-50/30 rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-rose-700 mb-1">
                Don'ts — Kaise NAHI Banaye (Avoid)
              </label>
              <textarea
                rows={2}
                value={imageDonts}
                onChange={(e) => setImageDonts(e.target.value)}
                placeholder="e.g. No cluttered text, no weird hands/faces, no watermark, no neon clutter"
                className="w-full px-2.5 py-1.5 border border-rose-200 bg-rose-50/30 rounded-lg text-xs"
              />
            </div>
          </div>

          {clientLogos.length > 0 && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Brand Logo Choice (Post ke hisab se auto ya manual select karein)
              </label>
              <select
                value={logoVariant}
                onChange={(e) => setLogoVariant(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs"
              >
                <option value="auto">Auto — AI automatically selects best logo for this post</option>
                {clientLogos.map((l: any) => (
                  <option key={l.id} value={l.variant}>
                    {l.label || variantLabel(l.variant)} ({l.fileName || l.variant})
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === "generate" && !post.versionLocked && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoPolishCaption}
                onChange={(e) => setAlsoPolishCaption(e.target.checked)}
              />
              Also regenerate/polish Post Caption alongside Image
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:opacity-95 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : mode === "edit" && post.mediaUrl ? (
                <Pencil className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {busy
                ? mode === "edit" && post.mediaUrl
                  ? "Editing Same Image..."
                  : "Generating Image..."
                : mode === "edit" && post.mediaUrl
                  ? "Apply Edit on Same Image"
                  : post.mediaUrl
                    ? "Regenerate New Image"
                    : "Generate Image"}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
