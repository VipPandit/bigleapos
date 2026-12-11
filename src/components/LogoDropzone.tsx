import { useRef, useState } from "react";
import { api, withAuthToken } from "../lib/api";
import { Check, Loader2, Star, Trash2, UploadCloud } from "lucide-react";

export const LOGO_VARIANTS = [
  { value: "transparent", label: "Transparent Logo" },
  { value: "color", label: "Color Logo" },
  { value: "white", label: "White / Light Logo" },
  { value: "dark", label: "Dark Logo" },
  { value: "icon", label: "Icon / Monogram" },
] as const;

export type LogoVariantValue = (typeof LOGO_VARIANTS)[number]["value"];

export type PendingLogoItem = {
  id: string;
  file: File;
  previewUrl: string;
  variant: LogoVariantValue;
  label: string;
  isDefault: boolean;
};

export function guessLogoVariant(fileName: string, currentCount: number): LogoVariantValue {
  const lower = (fileName || "").toLowerCase();
  if (lower.includes("white") || lower.includes("light")) return "white";
  if (lower.includes("dark") || lower.includes("black")) return "dark";
  if (lower.includes("icon") || lower.includes("mono") || lower.includes("badge")) return "icon";
  if (lower.includes("trans") || lower.endsWith(".png") || lower.endsWith(".svg")) return currentCount === 0 ? "transparent" : "color";
  return "color";
}

export function variantLabel(v: string): string {
  return LOGO_VARIANTS.find((x) => x.value === v)?.label || "Color Logo";
}

type LogoDropzoneProps = {
  clientId?: string | null;
  existingLogos?: any[];
  pendingLogos?: PendingLogoItem[];
  onChangePending?: (next: PendingLogoItem[]) => void;
  onUpdated?: () => Promise<void> | void;
  required?: boolean;
  maxLogos?: number;
  title?: string;
};

export function LogoDropzone({
  clientId = null,
  existingLogos = [],
  pendingLogos = [],
  onChangePending,
  onUpdated,
  required = false,
  maxLogos = 5,
  title = "Brand Logos (Drag & Drop — Max 5 Variants)",
}: LogoDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const isLive = Boolean(clientId);
  const activeCount = isLive ? existingLogos.length : pendingLogos.length;
  const remainingSlots = Math.max(0, maxLogos - activeCount);

  async function processFiles(fileList: FileList | File[]) {
    setErr(null);
    const incoming = Array.from(fileList || []).filter((f) => {
      const ext = (f.name.split(".").pop() || "").toLowerCase();
      return f.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "svg", "gif"].includes(ext);
    });
    if (incoming.length === 0) {
      setErr("Sirf image logo files (.png, .jpg, .webp, .svg) hi upload karein.");
      return;
    }
    if (activeCount + incoming.length > maxLogos) {
      setErr(`Maximum ${maxLogos} logos allowed hai (abhi ${activeCount} added hain).`);
      return;
    }

    if (isLive && clientId) {
      setBusy(true);
      try {
        const items = incoming.map((file, idx) => {
          const v = guessLogoVariant(file.name, activeCount + idx);
          return {
            file,
            variant: v,
            label: variantLabel(v),
            isDefault: activeCount === 0 && idx === 0,
          };
        });
        await api.uploadClientLogos(clientId, items);
        await onUpdated?.();
      } catch (e: any) {
        setErr(e?.message || "Logo upload failed");
      } finally {
        setBusy(false);
      }
    } else if (onChangePending) {
      const additions: PendingLogoItem[] = incoming.map((file, idx) => {
        const v = guessLogoVariant(file.name, pendingLogos.length + idx);
        return {
          id: `pending-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          variant: v,
          label: variantLabel(v),
          isDefault: pendingLogos.length === 0 && idx === 0,
        };
      });
      onChangePending([...pendingLogos, ...additions]);
    }
  }

  async function handleVariantChange(id: string, nextVariant: LogoVariantValue) {
    if (isLive && clientId) {
      setBusy(true);
      setErr(null);
      try {
        await api.updateClientLogo(clientId, id, { variant: nextVariant, label: variantLabel(nextVariant) });
        await onUpdated?.();
      } catch (e: any) {
        setErr(e?.message || "Update failed");
      } finally {
        setBusy(false);
      }
    } else if (onChangePending) {
      onChangePending(
        pendingLogos.map((item) =>
          item.id === id ? { ...item, variant: nextVariant, label: variantLabel(nextVariant) } : item
        )
      );
    }
  }

  async function handleSetDefault(id: string) {
    if (isLive && clientId) {
      setBusy(true);
      setErr(null);
      try {
        await api.updateClientLogo(clientId, id, { isDefault: true });
        await onUpdated?.();
      } catch (e: any) {
        setErr(e?.message || "Update failed");
      } finally {
        setBusy(false);
      }
    } else if (onChangePending) {
      onChangePending(pendingLogos.map((item) => ({ ...item, isDefault: item.id === id })));
    }
  }

  async function handleRemove(id: string) {
    if (isLive && clientId) {
      setBusy(true);
      setErr(null);
      try {
        await api.deleteClientLogo(clientId, id);
        await onUpdated?.();
      } catch (e: any) {
        setErr(e?.message || "Delete failed");
      } finally {
        setBusy(false);
      }
    } else if (onChangePending) {
      const target = pendingLogos.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      const next = pendingLogos.filter((p) => p.id !== id);
      if (next.length > 0 && !next.some((p) => p.isDefault)) {
        next[0] = { ...next[0], isDefault: true };
      }
      onChangePending(next);
    }
  }

  const itemsToRender = isLive
    ? existingLogos.map((l) => ({
        id: l.id,
        previewUrl: withAuthToken(l.url),
        name: l.fileName || l.label,
        variant: (l.variant || "color") as LogoVariantValue,
        isDefault: Boolean(l.isDefault),
      }))
    : pendingLogos.map((p) => ({
        id: p.id,
        previewUrl: p.previewUrl,
        name: p.file.name,
        variant: p.variant,
        isDefault: p.isDefault,
      }));

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
          <span>{title}</span>
          {required && <span className="text-red-600">* (Required)</span>}
        </div>
        <span className="text-[11px] font-semibold text-violet-700">
          {activeCount}/{maxLogos} uploaded
        </span>
      </div>

      {/* Drag & Drop Target */}
      {remainingSlots > 0 && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragging(false);
            if (e.dataTransfer?.files?.length) processFiles(e.dataTransfer.files);
          }}
          onClick={() => !busy && fileInputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed p-3.5 text-center cursor-pointer transition-colors ${
            dragging
              ? "border-violet-600 bg-violet-50"
              : "border-slate-300 bg-slate-50/70 hover:border-violet-400 hover:bg-violet-50/40"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) processFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="flex flex-col items-center gap-1">
            {busy ? (
              <Loader2 className="h-5 w-5 text-violet-600 animate-spin" />
            ) : (
              <UploadCloud className="h-5 w-5 text-violet-600" />
            )}
            <div className="text-xs font-semibold text-slate-800">
              {busy
                ? "Uploading logo..."
                : "Yahan Brand Logo Drag & Drop karein ya Click karke select karein"}
            </div>
            <div className="text-[11px] text-slate-500">
              Transparent PNG, Color Logo, White Logo, Dark Logo, Icon (Max {maxLogos}) • AI har post ke hisab se best logo pick karega
            </div>
          </div>
        </div>
      )}

      {err && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-xs text-red-700">
          {err}
        </div>
      )}

      {/* Uploaded / Staged Logo Variants Grid */}
      {itemsToRender.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {itemsToRender.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 bg-white"
            >
              <div
                className="h-12 w-12 rounded-lg border border-slate-200 shrink-0 flex items-center justify-center p-1 overflow-hidden"
                style={{
                  backgroundImage:
                    "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
                  backgroundSize: "10px 10px",
                  backgroundPosition: "0 0, 0 5px, 5px -5px, -5px 0px",
                }}
              >
                <img src={item.previewUrl} alt={item.name} className="max-h-full max-w-full object-contain" />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="text-[11px] font-semibold text-slate-800 truncate">{item.name}</div>
                <select
                  value={item.variant}
                  disabled={busy}
                  onChange={(e) => handleVariantChange(item.id, e.target.value as LogoVariantValue)}
                  className="w-full px-1.5 py-0.5 text-[11px] border border-slate-200 rounded bg-slate-50"
                >
                  {LOGO_VARIANTS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSetDefault(item.id)}
                  title={item.isDefault ? "Primary Logo" : "Set as Primary Logo"}
                  className={`p-1 rounded ${
                    item.isDefault ? "text-amber-600 bg-amber-50" : "text-slate-400 hover:text-amber-600"
                  }`}
                >
                  {item.isDefault ? <Check className="h-3.5 w-3.5" /> : <Star className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRemove(item.id)}
                  title="Remove logo"
                  className="p-1 text-slate-400 hover:text-red-600 rounded"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
