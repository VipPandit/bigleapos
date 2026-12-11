import { useState } from "react";
import { Card } from "./ui";
import { api } from "../lib/api";
import { LogoDropzone, type PendingLogoItem } from "./LogoDropzone";
import { Check, Copy, Eye, EyeOff, Loader2, Sparkles, Upload, X } from "lucide-react";

const COPY_PROMPT_TEXT = `Summarize this complete project clearly so another social media tool can replicate our exact style:
1. Brand Name, Industry, Website & Target Audience/Markets
2. Primary & Secondary Brand Hex Colors (e.g. #2563eb, #0f172a)
3. Platforms we post on (Instagram, LinkedIn, Facebook, etc.)
4. Post Copy Structure & Tone (hook style, description length, CTA pattern, hashtag rules, emojis)
5. Visual / Image Style Guidelines (layout, lighting, typography, mood)
6. Key USPs & Restricted Words / Claims to avoid
7. 2-3 Example Posts showing our exact format.`;

const AI_SOURCES = ["ChatGPT", "Claude", "Gemini", "Other / Notes"];

type ImportFromAiModalProps = {
  open: boolean;
  clientId?: string | null;
  clientName?: string;
  onClose: () => void;
  onApplied: (result: any) => Promise<void> | void;
};

export function ImportFromAiModal({
  open,
  clientId = null,
  clientName = "",
  onClose,
  onApplied,
}: ImportFromAiModalProps) {
  const [sourceAi, setSourceAi] = useState("ChatGPT");
  const [rawText, setRawText] = useState("");
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [pendingLogos, setPendingLogos] = useState<PendingLogoItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<any | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  function fallbackExecCopy(text: string): boolean {
    if (typeof document === "undefined") return false;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-9999px";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    const prevFocus = document.activeElement as HTMLElement | null;
    try {
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, text.length);
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      document.body.removeChild(ta);
      prevFocus?.focus?.();
    }
  }

  async function handleCopyPrompt() {
    setErr(null);
    let ok = false;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(COPY_PROMPT_TEXT);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      ok = fallbackExecCopy(COPY_PROMPT_TEXT);
    }
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } else {
      setShowPrompt(true);
      setErr("Automatic clipboard HTTP network par block ho sakta hai — niche 'Prompt Preview' se select karke Ctrl+C karein.");
    }
  }

  async function handleFileSelect(files: FileList | null) {
    if (!files || files.length === 0) return;
    try {
      const text = await files[0].text();
      setRawText((prev) => (prev ? `${prev}\n\n${text}` : text));
    } catch {
      setErr("Could not read text from this file. Please paste the summary directly.");
    }
  }

  async function handleExtract(applyNow: boolean) {
    if (applyNow && !clientId && pendingLogos.length === 0) {
      setErr("Bina logo upload kiye AI se bhi naya project create nahi hoga — niche Drag & Drop se kam se kam 1 Brand Logo upload karein (Max 5).");
      return;
    }
    if (rawText.trim().length < 15) {
      setErr("Pehle apni ChatGPT / Claude / Gemini summary ya sample posts yahan paste karein.");
      return;
    }
    setBusy(true);
    setErr(null);
    let createdClientId = "";
    try {
      const res = await api.importAiProjectProfile(
        { rawText: rawText.trim(), sourceAi, applyToProject: applyNow },
        clientId
      );
      if (applyNow) {
        if (!clientId && res.client?.id && pendingLogos.length > 0) {
          createdClientId = res.client.id;
          const uploadRes = await api.uploadClientLogos(res.client.id, pendingLogos);
          res.client = uploadRes.client || res.client;
        }
        await onApplied(res);
        setRawText("");
        setPreview(null);
        setPendingLogos([]);
        onClose();
      } else {
        setPreview(res.extracted);
      }
    } catch (e: any) {
      if (createdClientId) {
        await api.deleteClient(createdClientId).catch(() => {});
      }
      setErr(e?.message || "Import failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-violet-600" />
              Import Project Summary from Any AI (Optional)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {clientId
                ? `ChatGPT, Claude, ya Gemini ke project summary ko "${clientName}" ke Brand Colors, Summary, Guidelines & Post Style me save karein.`
                : "ChatGPT, Claude, ya Gemini project ke response ko paste karke naya project, colors & post style turant set karein."}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step A: Source AI + Quick Copy Prompt */}
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-slate-700 mr-1">Kis AI se la rahe hain?</span>
              {AI_SOURCES.map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSourceAi(src)}
                  className={`px-2.5 py-1 rounded-full font-semibold border transition-colors ${
                    sourceAi === src
                      ? "bg-violet-600 text-white border-violet-600"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {src}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPrompt((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium hover:bg-slate-100"
              >
                {showPrompt ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPrompt ? "Hide Prompt" : "View Prompt"}
              </button>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-violet-200 text-violet-700 font-semibold hover:bg-violet-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Prompt Copied!" : `Copy Prompt for ${sourceAi}`}
              </button>
            </div>
          </div>
          <div className="text-[11px] text-slate-500">
            1. Ye prompt copy karke apne <strong>{sourceAi}</strong> Project me bhejein → 2. Jo summary/sample posts mile, niche paste karein.
          </div>
          {showPrompt && (
            <textarea
              readOnly
              rows={7}
              value={COPY_PROMPT_TEXT}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              className="w-full px-3 py-2 rounded-lg border border-violet-200 bg-white text-[11px] text-slate-700 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-300"
            />
          )}
        </div>

        {/* Step B: Paste or Upload .txt/.md */}
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-slate-700">Paste {sourceAi} Summary / Colors / Sample Posts</label>
            <label className="inline-flex items-center gap-1 text-violet-700 font-semibold cursor-pointer hover:underline">
              <Upload className="h-3.5 w-3.5" />
              Load from .txt / .json file
              <input
                type="file"
                accept=".txt,.md,.json,.csv"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files)}
              />
            </label>
          </div>
          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={`Paste response from ${sourceAi} here (brand colors, post format, tone, target audience, 2-3 sample posts)...`}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs"
          />
        </div>

        {/* Mandatory Drag-and-Drop Logo Upload when creating a new project from AI */}
        {!clientId && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
            <LogoDropzone
              required
              maxLogos={5}
              pendingLogos={pendingLogos}
              onChangePending={setPendingLogos}
              title="Upload Brand Logo(s) via Drag & Drop (Max 5 Variants)"
            />
          </div>
        )}

        {err && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {err}
          </div>
        )}

        {/* Optional Extracted Preview */}
        {preview && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2 text-xs">
            <div className="font-bold text-emerald-900">Extracted Project Summary Preview</div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div><strong>Brand:</strong> {preview.brandProfile?.name || "—"}</div>
              <div><strong>Industry:</strong> {preview.brandProfile?.industry || "—"}</div>
              <div className="flex items-center gap-1.5">
                <strong>Colors:</strong>
                {preview.brandProfile?.color && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3.5 w-3.5 rounded border" style={{ backgroundColor: preview.brandProfile.color }} />
                    {preview.brandProfile.color}
                  </span>
                )}
                {preview.brandProfile?.secondaryColor && (
                  <span className="inline-flex items-center gap-1">
                    <span className="h-3.5 w-3.5 rounded border" style={{ backgroundColor: preview.brandProfile.secondaryColor }} />
                    {preview.brandProfile.secondaryColor}
                  </span>
                )}
              </div>
              <div><strong>Platforms:</strong> {(preview.brandProfile?.platforms || []).join(", ") || "—"}</div>
            </div>
            {preview.projectSummary && (
              <div><strong>Summary:</strong> {preview.projectSummary}</div>
            )}
            {preview.postStyleRules && (
              <div><strong>Post Format Rules:</strong> {preview.postStyleRules}</div>
            )}
            {preview.visualStyleRules && (
              <div><strong>Visual Guidance:</strong> {preview.visualStyleRules}</div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleExtract(false)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 disabled:opacity-50"
          >
            Preview First
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleExtract(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-violet-600 to-indigo-600 text-white hover:opacity-95 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {busy ? "Importing..." : clientId ? "Apply to Project Summary & Rules" : "Create Project from Summary"}
          </button>
        </div>
      </Card>
    </div>
  );
}
