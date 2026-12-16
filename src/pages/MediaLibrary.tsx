import { useEffect, useRef, useState } from "react";
import { Card, CardHeader, Badge, Button } from "../components/ui";
import { api, withAuthToken } from "../lib/api";
import { useWorkspaceSync } from "../lib/useWorkspaceSync";
import { openImageLightbox } from "../components/ImageLightbox";
import {
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Sparkles,
  Trash2,
  Upload,
  Video,
  X,
} from "lucide-react";

const CATEGORIES = [
  { key: "all", label: "All Media" },
  { key: "image", label: "Images" },
  { key: "design", label: "AI Designs" },
  { key: "video", label: "Videos" },
  { key: "logo", label: "Logos" },
  { key: "document", label: "Docs & Sheets" },
];

export function MediaLibrary() {
  const [items, setItems] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [clientFilter, setClientFilter] = useState<string>("");
  const [category, setCategory] = useState<string>("all");
  const [uploadClient, setUploadClient] = useState<string>("");
  const [uploadFolder, setUploadFolder] = useState<string>("06 Creative Assets");
  const [aiPrompt, setAiPrompt] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function loadAll(cId = clientFilter, cat = category) {
    const [mRes, cRes] = await Promise.all([
      api.getMediaLibrary({ clientId: cId || undefined, category: cat }),
      api.getClients(),
    ]);
    setItems(mRes.items || []);
    const cls = cRes.clients || [];
    setClients(cls);
    if (cls.length > 0 && !uploadClient) setUploadClient(cls[0].id);
  }

  useEffect(() => {
    loadAll().catch(() => {});
  }, [clientFilter, category]);

  useWorkspaceSync(["posts", "clients", "ai"], () => {
    loadAll(clientFilter, category).catch(() => {});
  });

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0 || !uploadClient) return;
    setBusy(true);
    try {
      await api.uploadClientFiles(uploadClient, uploadFolder, Array.from(files));
      setMsg(`Uploaded ${files.length} asset(s) to Media Library`);
      await loadAll();
    } catch (err: any) {
      setMsg(`Upload error: ${err.message}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleGenerateImage(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadClient || !aiPrompt.trim()) return;
    setBusy(true);
    try {
      const res = await api.generateStandaloneImage({
        clientId: uploadClient,
        prompt: aiPrompt,
        platform: "Instagram",
        title: aiPrompt.slice(0, 60),
      });
      setMsg(`Generated AI design (${res.live ? "OpenAI gpt-image-1" : "Brand SVG"}): saved to Media Library`);
      setAiPrompt("");
      await loadAll(clientFilter, "all");
      setCategory("all");
    } catch (err: any) {
      setMsg(`AI Image error: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item: any) {
    if (item.source !== "upload") {
      setMsg("Generated AI visuals and brand logos are managed from posts/brands.");
      return;
    }
    if (!window.confirm(`Delete "${item.name}" from Media Library?`)) return;
    await api.deleteClientFile(item.clientId, item.id);
    setMsg(`Removed "${item.name}"`);
    await loadAll();
  }

  function copyLink(url: string) {
    const abs = url.startsWith("http") ? url : `${window.location.origin}${url}`;
    navigator.clipboard?.writeText(abs).catch(() => {});
    setMsg("Copied asset URL to clipboard");
  }

  return (
    <div className="p-4 md:p-8 space-y-6">
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Direct Asset Upload */}
        <Card>
          <CardHeader title="Upload Media Assets" subtitle="Store brand logos, photos, reels videos & design templates" />
          <div className="p-5 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <select
                value={uploadClient}
                onChange={(e) => setUploadClient(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
              >
                <option value="06 Creative Assets">06 Creative Assets</option>
                <option value="01 Brand Guidelines">01 Brand Guidelines (Logos)</option>
                <option value="07 Approved Content">07 Approved Content</option>
              </select>
            </div>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*,video/*,.pdf,.docx,.xlsx,.csv"
              className="hidden"
              onChange={(e) => handleUpload(e.target.files)}
            />
            <Button icon={Upload} onClick={() => fileRef.current?.click()}>
              {busy ? "Uploading..." : "Select Images / Videos / Logos"}
            </Button>
          </div>
        </Card>

        {/* AI Design Studio */}
        <Card>
          <CardHeader title="AI Image & Creative Generator" subtitle="Create ready-to-post visuals stored straight into Media Library" />
          <form onSubmit={handleGenerateImage} className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                required
                placeholder="Describe visual e.g. Minimal SaaS launch banner for dark theme"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <Sparkles className="h-4 w-4" />
                {busy ? "Generating..." : "Create Design"}
              </button>
            </div>
          </form>
        </Card>
      </div>

      {/* Filters + Gallery */}
      <Card>
        <CardHeader
          title={`Media Library (${items.length})`}
          subtitle="Central repository across all brand images, videos, logos & AI designs"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="">All Brands</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          }
        />
        <div className="px-5 pt-3 flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              onClick={() => setCategory(c.key)}
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                category === c.key ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="p-5">
          {items.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-slate-400">
              <FolderOpen className="h-8 w-8 mx-auto" />
              <div className="text-sm font-medium text-slate-700">No media assets match this filter</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {items.map((item) => {
                const isImg = item.mimeType?.startsWith("image/") || item.category === "design" || item.category === "logo" || item.category === "image";
                const isVid = item.category === "video";
                const url = item.source === "upload" ? withAuthToken(item.url) : item.url;
                return (
                  <div key={item.id} className="rounded-xl border border-slate-200 overflow-hidden bg-white flex flex-col">
                    <div
                      onClick={() => isImg && openImageLightbox({ url, title: item.name, subtitle: `${item.clientName} • ${item.category}` })}
                      className={`h-44 bg-slate-100 flex items-center justify-center overflow-hidden relative group ${isImg ? "cursor-pointer" : ""}`}
                    >
                      {isImg ? (
                        <>
                          <img src={url} alt={item.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                          <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/40 flex items-center justify-center text-white text-xs font-semibold gap-1.5">
                            <Eye className="h-4 w-4" /> View Full Image
                          </span>
                        </>
                      ) : isVid ? (
                        <Video className="h-10 w-10 text-violet-500" />
                      ) : (
                        <FileText className="h-10 w-10 text-slate-400" />
                      )}
                      <span className="absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900/75 text-white uppercase">
                        {item.category}
                      </span>
                    </div>
                    <div className="p-3 space-y-1.5 flex-1 flex flex-col">
                      <div className="text-xs font-bold text-slate-900 truncate" title={item.name}>{item.name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center justify-between">
                        <span className="truncate">{item.clientName}</span>
                        <Badge color={item.source === "ai-generated" ? "violet" : "slate"}>{item.source}</Badge>
                      </div>
                      <div className="flex items-center gap-2 pt-2 mt-auto border-t border-slate-100 text-xs">
                        {isImg && (
                          <button
                            type="button"
                            onClick={() => openImageLightbox({ url, title: item.name, subtitle: `${item.clientName} • ${item.category}` })}
                            className="text-indigo-600 font-semibold hover:underline inline-flex items-center gap-1"
                          >
                            <Eye className="h-3 w-3" /> View
                          </button>
                        )}
                        <button onClick={() => copyLink(item.url)} className="text-violet-600 hover:underline inline-flex items-center gap-1">
                          <Copy className="h-3 w-3" /> Copy
                        </button>
                        <a href={url} target="_blank" rel="noreferrer" className="text-slate-600 hover:underline inline-flex items-center gap-1">
                          <ExternalLink className="h-3 w-3" /> Open
                        </a>
                        {item.source === "upload" && (
                          <button onClick={() => handleDelete(item)} className="text-red-600 hover:underline ml-auto">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
