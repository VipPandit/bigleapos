import { useState } from "react";
import { Button, PlatformIcon } from "./ui";
import { api, withAuthToken } from "../lib/api";
import { openImageLightbox } from "./ImageLightbox";
import { variantLabel } from "./LogoDropzone";
import { Layers, Maximize2, Pencil, RefreshCw, Sparkles } from "lucide-react";

type CarouselSlideStudioProps = {
  post: any;
  project: any;
  isBusy: boolean;
  onRunAction: (action: () => Promise<any>, noticeMsg: string) => Promise<void>;
  onOpenPopupModal: (post: any) => void;
};

export function CarouselSlideStudio({
  post,
  project,
  isBusy,
  onRunAction,
  onOpenPopupModal,
}: CarouselSlideStudioProps) {
  const [slideCount, setSlideCount] = useState<number>(
    Math.min(10, Math.max(2, Number(post.carouselSlideCount || post.carouselSlideItems?.length || 5)))
  );
  const [imageStyle, setImageStyle] = useState<string>(post.imageStyle || project?.imageStylePreference || "");
  const [imageDos, setImageDos] = useState<string>(post.imageDos || project?.imageDos || "");
  const [imageDonts, setImageDonts] = useState<string>(post.imageDonts || project?.imageDonts || "");
  const [logoVariant, setLogoVariant] = useState<string>(post.logoVariantUsed || "auto");
  const [slideEdits, setSlideEdits] = useState<Record<number, string>>({});

  const logosList: any[] = Array.isArray(project?.logos) ? project.logos : [];
  const slideItems: any[] = Array.isArray(post.carouselSlideItems) ? post.carouselSlideItems : [];
  const readyCount = slideItems.filter((s) => Boolean(s.mediaUrl)).length;

  async function handleSlideCountChange(nextCount: number) {
    setSlideCount(nextCount);
    await onRunAction(
      () => api.updatePost(post.id, { carouselSlideCount: nextCount }),
      `Set Carousel slide count to ${nextCount} slides`
    );
  }

  return (
    <div className="rounded-xl border-2 border-sky-200 bg-gradient-to-br from-white to-sky-50/30 p-4 space-y-4 shadow-xs text-xs">
      {/* Header + Slide Count Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <PlatformIcon platform={post.platform} size={14} />
          <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold uppercase inline-flex items-center gap-1">
            <Layers className="h-3 w-3" /> Carousel ({readyCount}/{slideCount} Slides Ready)
          </span>
          <span className="text-sm font-bold text-slate-900">{post.topic}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1">
            <span>Kitne Slides?</span>
            <select
              value={slideCount}
              disabled={isBusy}
              onChange={(e) => handleSlideCountChange(Number(e.target.value) || 5)}
              className="font-bold text-sky-700 bg-transparent focus:outline-none"
            >
              {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <option key={n} value={n}>
                  {n} Slides
                </option>
              ))}
            </select>
          </label>
          <Button
            size="sm"
            icon={Sparkles}
            disabled={isBusy}
            onClick={() =>
              onRunAction(
                () =>
                  api.generateCarouselImages(post.id, {
                    slideCount,
                    imageStyle,
                    imageDos,
                    imageDonts,
                    logoVariant,
                  }),
                `Generated all ${slideCount} Carousel slide images with Brand Logo!`
              )
            }
          >
            {isBusy ? `Generating ${slideCount} Slides...` : `Generate All ${slideCount} Slide Images`}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onOpenPopupModal(post)}>
            Popup Studio
          </Button>
        </div>
      </div>

      {/* Carousel Visual Style, Do's & Don'ts & Logo Choice */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1">Carousel Style</label>
          <input
            value={imageStyle}
            onChange={(e) => setImageStyle(e.target.value)}
            placeholder="e.g. Clean editorial slides, consistent layout..."
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-emerald-700 mb-1">Do's (Follow on all slides)</label>
          <input
            value={imageDos}
            onChange={(e) => setImageDos(e.target.value)}
            placeholder="e.g. Big readable slide number & short headline"
            className="w-full px-2.5 py-1.5 border border-emerald-200 bg-emerald-50/30 rounded-lg text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-rose-700 mb-1">Don'ts (Avoid)</label>
          <input
            value={imageDonts}
            onChange={(e) => setImageDonts(e.target.value)}
            placeholder="e.g. No cluttered text walls, no watermarks"
            className="w-full px-2.5 py-1.5 border border-rose-200 bg-rose-50/30 rounded-lg text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1">Logo Selection</label>
          <select
            value={logoVariant}
            onChange={(e) => setLogoVariant(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-xs"
          >
            <option value="auto">Auto (Best Match per Slide)</option>
            {logosList.map((l: any) => (
              <option key={l.id} value={l.variant}>
                {l.label || variantLabel(l.variant)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Slide Cards Grid */}
      {slideItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-sky-300 bg-white p-5 text-center text-slate-600">
          Abhi is {slideCount}-slide Carousel ke slides generate nahi hue hain. Step 3 me <strong>Regenerate Post Copy</strong> karein ya upar <strong>Generate All {slideCount} Slide Images</strong> click karein — AI automatically {slideCount} slides plan karke har slide ki alag image banayega!
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {slideItems.map((sl: any) => {
            const sNum = Number(sl.slideNumber);
            const editVal = slideEdits[sNum] || "";
            return (
              <div key={sNum} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 flex flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold">
                    Slide {sNum}/{slideItems.length}
                  </span>
                  {sl.logoVariantUsed && (
                    <span className="text-[10px] text-violet-700 font-semibold">
                      {variantLabel(sl.logoVariantUsed)}
                    </span>
                  )}
                </div>

                {sl.mediaUrl ? (
                  <div
                    onClick={() =>
                      openImageLightbox({
                        url: withAuthToken(sl.mediaUrl),
                        title: `Slide ${sNum}: ${sl.headline || post.topic}`,
                        subtitle: `${project?.name || post.clientName} • ${post.platform} Carousel`,
                      })
                    }
                    className="aspect-square rounded-lg overflow-hidden bg-slate-100 border border-slate-200 relative group cursor-pointer"
                  >
                    <img src={withAuthToken(sl.mediaUrl)} alt={sl.headline} className="w-full h-full object-cover" />
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-black/45 flex items-center justify-center">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-slate-900 text-[11px] font-bold">
                        <Maximize2 className="h-3 w-3" /> Full Size
                      </span>
                    </div>
                  </div>
                ) : (
                  <div
                    className="aspect-square rounded-lg flex flex-col items-center justify-center p-3 text-center text-white"
                    style={{ background: `linear-gradient(135deg, ${project?.secondaryColor || "#0f172a"}, ${project?.color || "#2563eb"})` }}
                  >
                    <Layers className="h-6 w-6 opacity-80 mb-1.5" />
                    <div className="text-xs font-bold line-clamp-2">{sl.headline || `Slide ${sNum}`}</div>
                  </div>
                )}

                <div className="space-y-1 flex-1">
                  <div className="font-bold text-slate-900 text-xs">{sl.headline}</div>
                  {sl.body && <div className="text-[11px] text-slate-600 line-clamp-2">{sl.body}</div>}
                </div>

                {sl.mediaUrl && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-100">
                    <input
                      value={editVal}
                      onChange={(e) => setSlideEdits({ ...slideEdits, [sNum]: e.target.value })}
                      placeholder={`Slide ${sNum} edit prompt...`}
                      className="w-full px-2 py-1 border border-indigo-200 bg-indigo-50/30 rounded text-[11px]"
                    />
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        icon={Pencil}
                        disabled={isBusy || editVal.trim().length < 3}
                        onClick={() =>
                          onRunAction(
                            () =>
                              api.editPostImage(post.id, {
                                editPrompt: editVal.trim(),
                                imageDos,
                                imageDonts,
                                logoVariant,
                                slideNumber: sNum,
                              }),
                            `Edited Slide ${sNum} image`
                          )
                        }
                      >
                        Edit Same Slide
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={RefreshCw}
                        disabled={isBusy}
                        onClick={() =>
                          onRunAction(
                            () =>
                              api.generateChatGPTImage(post.id, sl.visualPrompt || sl.headline, "", {
                                imageStyle,
                                imageDos,
                                imageDonts,
                                logoVariant,
                                slideNumber: sNum,
                              }),
                            `Regenerated Slide ${sNum} image`
                          )
                        }
                      >
                        Regen
                      </Button>
                    </div>
                  </div>
                )}

                {!sl.mediaUrl && (
                  <Button
                    size="sm"
                    icon={Sparkles}
                    disabled={isBusy}
                    className="w-full justify-center"
                    onClick={() =>
                      onRunAction(
                        () =>
                          api.generateChatGPTImage(post.id, sl.visualPrompt || sl.headline, "", {
                            imageStyle,
                            imageDos,
                            imageDonts,
                            logoVariant,
                            slideNumber: sNum,
                          }),
                        `Generated Slide ${sNum} image`
                      )
                    }
                  >
                    Generate Slide {sNum}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
