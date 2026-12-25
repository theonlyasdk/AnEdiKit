import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RiAddLine,
  RiCloseLine,
  RiFilePdf2Line,
  RiFolderOpenLine,
  RiGridLine,
  RiLayoutColumnLine,
  RiUploadCloud2Line,
  RiZoomInLine,
  RiZoomOutLine,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import {
  InputField,
  SelectField,
  SliderField,
} from "@/components/ui/FormControls";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { LogDrawer } from "@/components/workspace/LogDrawer";
import { OutputTargetCard } from "@/components/workspace/OutputTargetCard";
import { getPdfToolsForCategory, PDF_TOOLS } from "@/config/pdfTools";
import { useJobExecutor } from "@/hooks/useJobExecutor";
import {
  canAcquireForegroundJob,
  cancelPendingJobWaiter,
  checkOverwriteBeforeRun,
  createJobId,
  waitForJobFinish,
} from "@/lib/jobRunner";
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi, toAssetUrl } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { cn } from "@/lib/utils";

interface PdfToolsViewProps {
  toolId: string;
}

interface PdfPageSource {
  path: string;
  count: number;
  startOffset: number;
}

const PREVIEW_CHUNK_SIZE = 12;

function joinOutput(dir: string, filename: string): string {
  const cleanDir = dir.replace(/[/\\]+$/, "");
  const sep = cleanDir.includes("\\") || /^[a-zA-Z]:/.test(cleanDir) ? "\\" : "/";
  return `${cleanDir}${sep}${filename}`;
}

function getFileStem(filePath: string): string {
  const base = filePath.split(/[/\\]/).pop() || "output";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

function getFileParent(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"));
  return idx > 0 ? filePath.slice(0, idx) : "";
}

function estimatePdfExpectedDestination(
  tool: string,
  files: string[],
  outDir: string,
  url: string,
  splitMode: string,
): string | null {
  const suffixMap: Record<string, { suffix: string; ext?: string }> = {
    "Merge PDF": { suffix: "_merged" },
    "Split PDF": { suffix: "_split", ext: "" },
    "Extract Pages": { suffix: "_extracted" },
    "Remove Pages": { suffix: "_pages_removed" },
    "Organize PDF": { suffix: "_organized" },
    "Rotate PDF": { suffix: "_rotated" },
    "Crop PDF": { suffix: "_cropped" },
    "JPG to PDF": { suffix: "_images" },
    "Scan to PDF": { suffix: "_scan" },
    "Compress PDF": { suffix: "_compressed" },
    "Repair PDF": { suffix: "_repaired" },
    "Protect PDF": { suffix: "_protected" },
    "Unlock PDF": { suffix: "_unlocked" },
    "Redact PDF": { suffix: "_redacted" },
    "PDF to Markdown": { suffix: "_markdown", ext: ".md" },
    "AI Summarizer": { suffix: "_summary", ext: ".md" },
    "Translate PDF": { suffix: "_translated", ext: ".md" },
    "Compare PDF": { suffix: "_comparison", ext: ".md" },
    "PDF to Word": { suffix: "_editable", ext: ".docx" },
    "PDF to Excel": { suffix: "_tables", ext: ".xlsx" },
    "PDF to PowerPoint": { suffix: "_slides", ext: ".pptx" },
    "Word to PDF": { suffix: "", ext: ".pdf" },
    "PowerPoint to PDF": { suffix: "", ext: ".pdf" },
    "Excel to PDF": { suffix: "", ext: ".pdf" },
    "Page Numbers": { suffix: "_numbered" },
    Watermark: { suffix: "_watermarked" },
    "Edit PDF": { suffix: "_edited" },
    "Sign PDF": { suffix: "_signed" },
    "PDF Forms": { suffix: "_forms" },
    "PDF to PDF/A": { suffix: "_archive" },
    "OCR PDF": { suffix: "_ocr" },
  };
  if (tool === "PDF to JPG") return null;
  if (tool === "Split PDF" && splitMode === "individual") return null;

  if (tool === "HTML to PDF") {
    let host: string;
    try {
      host = new URL(url).hostname || "webpage";
    } catch {
      host = "webpage";
    }
    const slug = host.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "webpage";
    return outDir ? joinOutput(outDir, `${slug}_web.pdf`) : null;
  }

  const first = files[0];
  if (!first) return null;
  const spec = suffixMap[tool];
  if (!spec) return null;
  const folder = outDir.trim() || getFileParent(first);
  if (!folder) return null;
  const stem = getFileStem(first);
  if (tool === "Split PDF") {
    return joinOutput(joinOutput(folder, `${stem}_split`), `${stem}_selected.pdf`);
  }
  const ext = spec.ext !== undefined ? spec.ext : ".pdf";
  return joinOutput(folder, `${stem}${spec.suffix}${ext}`);
}

const ThumbnailItem = memo(function ThumbnailItem({
  src,
  index,
  active,
  selected,
  onClick,
  onVisible,
}: {
  src: string | null;
  index: number;
  active: boolean;
  selected: boolean;
  onClick: (idx: number) => void;
  onVisible: (idx: number) => void;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (src) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onVisible(index);
          observer.disconnect();
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [src, index, onVisible]);

  return (
    <button
      ref={ref}
      type="button"
      aria-label={`Page ${index + 1}${selected ? " (selected)" : ""}`}
      aria-pressed={selected}
      onClick={() => onClick(index)}
      className={cn(
        "group relative flex flex-col items-center gap-1 rounded-md border p-1 transition-colors",
        active
          ? "border-primary bg-primary/10"
          : "border-transparent hover:border-border hover:bg-accent/40",
      )}
    >
      {src ? (
        <img
          src={toAssetUrl(src)}
          alt={`Page ${index + 1}`}
          className="h-24 w-full rounded-sm bg-white object-contain"
          loading="lazy"
        />
      ) : (
        <div className="flex h-24 w-full items-center justify-center rounded-sm bg-muted/60 text-[10px] text-muted-foreground">
          Page {index + 1}
        </div>
      )}
      <div className="flex w-full items-center justify-between px-0.5 text-[10px]">
        <span className="text-muted-foreground">{index + 1}</span>
        {selected && <span className="size-1.5 rounded-full bg-primary" />}
      </div>
    </button>
  );
});

const GridPageTile = memo(function GridPageTile({
  src,
  index,
  selected,
  onToggle,
  onVisible,
}: {
  src: string | null;
  index: number;
  selected: boolean;
  onToggle: (pageNum: number) => void;
  onVisible: (idx: number) => void;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (src) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onVisible(index);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [src, index, onVisible]);

  return (
    <button
      ref={ref}
      type="button"
      aria-label={`Toggle Page ${index + 1}`}
      aria-pressed={selected}
      onClick={() => onToggle(index + 1)}
      className={cn(
        "relative flex flex-col items-center gap-1 rounded-md border p-1.5 transition-all",
        selected
          ? "border-primary bg-primary/10 ring-1 ring-primary"
          : "opacity-60 hover:opacity-100",
      )}
    >
      {src ? (
        <img
          src={toAssetUrl(src)}
          alt={`Page ${index + 1}`}
          className="h-28 w-full rounded-sm bg-white object-contain"
          loading="lazy"
        />
      ) : (
        <div className="flex h-28 w-full items-center justify-center rounded-sm bg-muted/60 text-xs text-muted-foreground">
          Loading...
        </div>
      )}
      <span className="text-[11px] font-medium">Page {index + 1}</span>
    </button>
  );
});

export function PdfToolsView({ toolId }: PdfToolsViewProps) {
  const categoryTools = useMemo(() => getPdfToolsForCategory(toolId), [toolId]);
  const [selectedToolName, setSelectedToolName] = useState(
    () => categoryTools[0]?.id ?? "Organize PDF",
  );

  const effectiveToolName = categoryTools.some((t) => t.id === selectedToolName)
    ? selectedToolName
    : (categoryTools[0]?.id ?? "Organize PDF");

  const activeDef = useMemo(
    () => PDF_TOOLS.find((t) => t.id === effectiveToolName) ?? categoryTools[0],
    [effectiveToolName, categoryTools],
  );

  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const pdfRoutedFiles = useMediaStore((s) => s.pdfRoutedFiles);
  const setPdfRoutedFiles = useMediaStore((s) => s.setPdfRoutedFiles);
  const settings = useSettingsStore((s) => s.settings);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);

  const [files, setFiles] = useState<string[]>([]);
  const [pageSlots, setPageSlots] = useState<Array<string | null>>([]);
  const [pageSources, setPageSources] = useState<PdfPageSource[]>([]);
  const [loadingPages, setLoadingPages] = useState(false);
  const [activePage, setActivePage] = useState(0);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [viewMode, setViewMode] = useState<"single" | "grid">("single");
  const [zoom, setZoom] = useState(100);
  const [dragging, setDragging] = useState(false);

  const previewSeqRef = useRef(0);
  const loadedChunksRef = useRef<Set<number>>(new Set());
  const inFlightChunksRef = useRef<Set<number>>(new Set());
  const pageSourcesRef = useRef<PdfPageSource[]>([]);

  // Tool parameters
  const [rotateDegrees, setRotateDegrees] = useState("90");
  const [cropMargin, setCropMargin] = useState(18);
  const [splitMode, setSplitMode] = useState("individual");
  const [password, setPassword] = useState("");
  const [watermarkText, setWatermarkText] = useState("CONFIDENTIAL");
  const [signerName, setSignerName] = useState("");
  const [signPosition, setSignPosition] = useState("bottom-right");
  const [compressionLevel, setCompressionLevel] = useState("balanced");
  const [ocrLang, setOcrLang] = useState("eng");
  const [renderDpi, setRenderDpi] = useState("150");
  const [imageFormat, setImageFormat] = useState("jpg");
  const [redactTerms, setRedactTerms] = useState("");
  const [htmlUrl, setHtmlUrl] = useState("");
  const [targetLang, setTargetLang] = useState("Spanish");
  const [sourceLang, setSourceLang] = useState("en");

  const ensureChunkLoaded = useCallback(
    async (pageIdx0: number, seq: number) => {
      if (seq !== previewSeqRef.current) return;
      const chunkIdx = Math.floor(Math.max(0, pageIdx0) / PREVIEW_CHUNK_SIZE);
      if (
        loadedChunksRef.current.has(chunkIdx) ||
        inFlightChunksRef.current.has(chunkIdx)
      ) {
        return;
      }
      const sources = pageSourcesRef.current;
      const total = sources.reduce((sum, s) => sum + s.count, 0);
      if (total === 0) return;

      const globalStart = chunkIdx * PREVIEW_CHUNK_SIZE;
      const globalEnd = Math.min(total - 1, globalStart + PREVIEW_CHUNK_SIZE - 1);
      if (globalStart > globalEnd) return;

      inFlightChunksRef.current.add(chunkIdx);
      try {
        const renderedMap = new Map<number, string>();
        for (const src of sources) {
          const srcEnd = src.startOffset + src.count - 1;
          const overlapStart = Math.max(globalStart, src.startOffset);
          const overlapEnd = Math.min(globalEnd, srcEnd);
          if (overlapStart > overlapEnd) continue;

          const localStart = overlapStart - src.startOffset;
          const localEnd = overlapEnd - src.startOffset + 1;
          const imgs = await tauriApi.renderPdfPageRange(
            src.path,
            localStart,
            localEnd,
            1.0,
          );
          if (seq !== previewSeqRef.current) return;
          imgs.forEach((img, offset) => {
            renderedMap.set(overlapStart + offset, img);
          });
        }

        if (seq !== previewSeqRef.current) return;
        loadedChunksRef.current.add(chunkIdx);
        setPageSlots((prev) => {
          const next = [...prev];
          renderedMap.forEach((val, idx) => {
            if (idx >= 0 && idx < next.length) next[idx] = val;
          });
          return next;
        });
      } catch {
        // leave null placeholders if a chunk fails
      } finally {
        inFlightChunksRef.current.delete(chunkIdx);
      }
    },
    [],
  );

  const loadPdfPreview = useCallback(
    async (targetPaths: string[]) => {
      const seq = ++previewSeqRef.current;
      loadedChunksRef.current.clear();
      inFlightChunksRef.current.clear();
      pageSourcesRef.current = [];

      const pdfPaths = targetPaths.filter((p) => p.toLowerCase().endsWith(".pdf"));
      if (pdfPaths.length === 0) {
        setPageSources([]);
        setPageSlots([]);
        setSelectedPages([]);
        setActivePage(0);
        setLoadingPages(false);
        return;
      }

      const inspectPaths =
        activeDef.id === "Organize PDF" ? pdfPaths : [pdfPaths[0]];

      setLoadingPages(true);
      try {
        const sources: PdfPageSource[] = [];
        let offset = 0;
        for (const p of inspectPaths) {
          const info = await tauriApi.getPdfInfo(p);
          if (seq !== previewSeqRef.current) return;
          const rawCount = Number(info?.pages ?? info?.page_count ?? 0);
          const count = Number.isFinite(rawCount) && rawCount > 0 ? rawCount : 0;
          if (count > 0) {
            sources.push({ path: p, count, startOffset: offset });
            offset += count;
          }
        }

        if (seq !== previewSeqRef.current) return;
        pageSourcesRef.current = sources;
        setPageSources(sources);
        setPageSlots(Array<string | null>(offset).fill(null));
        setActivePage(0);
        setSelectedPages(Array.from({ length: offset }, (_, i) => i + 1));

        if (offset > 0) {
          await ensureChunkLoaded(0, seq);
        }
      } catch {
        if (seq === previewSeqRef.current) {
          pageSourcesRef.current = [];
          setPageSources([]);
          setPageSlots([]);
          setSelectedPages([]);
        }
      } finally {
        if (seq === previewSeqRef.current) {
          setLoadingPages(false);
        }
      }
    },
    [activeDef.id, ensureChunkLoaded],
  );

  const applySelectedFiles = useCallback(
    (nextFiles: string[], preservePreviewIfSameFirst = false) => {
      setFiles(nextFiles);
      if (!preservePreviewIfSameFirst || activeDef.id === "Organize PDF") {
        void loadPdfPreview(nextFiles);
      }
    },
    [activeDef.id, loadPdfPreview],
  );

  useEffect(() => {
    if (pdfRoutedFiles.length === 0) return;
    const routed = [...pdfRoutedFiles];
    setPdfRoutedFiles([]);
    void Promise.resolve().then(() => {
      applySelectedFiles(routed);
    });
  }, [pdfRoutedFiles, setPdfRoutedFiles, applySelectedFiles]);

  useEffect(() => {
    const onNativeDrop = (e: Event) => {
      if (isRunning || activeDef.needsUrl) return;
      const paths = (e as CustomEvent<{ paths?: string[] }>).detail?.paths ?? [];
      if (paths.length === 0) return;
      if (activeDef.multiFile) {
        const merged = Array.from(new Set([...files, ...paths]));
        applySelectedFiles(merged, files.length > 0);
      } else {
        applySelectedFiles([paths[0]]);
      }
    };
    window.addEventListener("anedikit:native-drop", onNativeDrop);
    return () => window.removeEventListener("anedikit:native-drop", onNativeDrop);
  }, [
    isRunning,
    activeDef.needsUrl,
    activeDef.multiFile,
    files,
    applySelectedFiles,
  ]);

  const handlePickFiles = async () => {
    const mode = activeDef.filterMode ?? "pdf";
    if (activeDef.multiFile) {
      const picked = await tauriApi.pickFiles(mode);
      if (picked?.length) {
        const next = [...files, ...picked.filter((p) => !files.includes(p))];
        applySelectedFiles(next, files.length > 0 && pageSlots.length > 0);
      }
    } else {
      const picked = await tauriApi.pickFile(mode);
      if (picked) {
        applySelectedFiles([picked]);
      }
    }
  };

  const handleRemoveFile = (idx: number) => {
    const next = files.filter((_, i) => i !== idx);
    applySelectedFiles(next);
  };

  const totalPages = pageSlots.length;

  const selectionMode: "all" | "subset" | "none" = useMemo(() => {
    if (totalPages === 0) return "all";
    if (selectedPages.length === 0) return "none";
    if (selectedPages.length === totalPages) return "all";
    return "subset";
  }, [selectedPages.length, totalPages]);

  const pageSpec = useMemo(() => {
    if (selectedPages.length === 0 || selectedPages.length === totalPages) {
      return "";
    }
    return [...selectedPages].sort((a, b) => a - b).join(",");
  }, [selectedPages, totalPages]);

  const togglePageSelection = useCallback((pageNum: number) => {
    setSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum],
    );
  }, []);

  const handleVisibleSlot = useCallback(
    (idx: number) => {
      void ensureChunkLoaded(idx, previewSeqRef.current);
    },
    [ensureChunkLoaded],
  );

  const selectPreset = (mode: "all" | "odd" | "even" | "clear") => {
    if (mode === "clear") {
      setSelectedPages([]);
      return;
    }
    const all = Array.from({ length: totalPages }, (_, i) => i + 1);
    if (mode === "all") setSelectedPages(all);
    else if (mode === "odd") setSelectedPages(all.filter((n) => n % 2 === 1));
    else setSelectedPages(all.filter((n) => n % 2 === 0));
  };

  const rawOutDir = outputDirByTool[toolId];
  const effectiveOutDir =
    rawOutDir !== undefined && rawOutDir.trim() !== ""
      ? rawOutDir.trim()
      : getSmartOutputDirForTool(toolId, settings.outputDir);

  const validationError = useMemo(() => {
    if (activeDef.needsUrl) {
      if (!htmlUrl.trim()) return "Enter a webpage URL";
      return null;
    }
    if (files.length === 0) return "Open at least one file";
    if (activeDef.id === "Compare PDF" && files.length < 2) {
      return "Select at least two PDF files to compare";
    }
    if (activeDef.id === "Protect PDF" && !password.trim()) {
      return "Enter a password to protect the PDF";
    }
    if (activeDef.needsRedact && !redactTerms.trim()) {
      return "Enter text terms to redact";
    }
    if (activeDef.needsPages && totalPages > 0) {
      if (selectedPages.length === 0) {
        return "Select at least one page";
      }
      if (activeDef.id === "Remove Pages" && selectedPages.length >= totalPages) {
        return "Leave at least one remaining page";
      }
    }
    return null;
  }, [
    activeDef,
    htmlUrl,
    files.length,
    password,
    redactTerms,
    totalPages,
    selectedPages.length,
  ]);

  const handleExecute = async () => {
    if (!canAcquireForegroundJob()) return;
    if (validationError) return;

    const expectedDest = estimatePdfExpectedDestination(
      activeDef.id,
      files,
      effectiveOutDir,
      htmlUrl,
      splitMode,
    );

    const overwriteCheck = await checkOverwriteBeforeRun(
      expectedDest ? [expectedDest] : [],
      settings.promptOverwrite,
      false,
    );
    if (!overwriteCheck.proceed) return;

    clearLogs();
    const jobId = createJobId();
    const started = startJob(toolId, expectedDest, jobId);
    if (!started) return;

    const payload = {
      tool: activeDef.id,
      files,
      output_dir: effectiveOutDir,
      pages: activeDef.needsRedact ? redactTerms : pageSpec,
      selection_mode: selectionMode,
      split_mode: splitMode,
      rotate_degrees: Number(rotateDegrees),
      crop_margin: cropMargin,
      password,
      watermark: watermarkText,
      signature_text: watermarkText,
      signer_name: signerName,
      sign_position: signPosition,
      compression_level: compressionLevel,
      ocr_language: ocrLang,
      render_dpi: Number(renderDpi),
      image_format: imageFormat,
      url: htmlUrl,
      target_lang: targetLang,
      source_lang: sourceLang,
      overwrite: overwriteCheck.overwriteAllowed || !settings.promptOverwrite,
    };

    try {
      await tauriApi.executeImageAi("pdf_tool", JSON.stringify(payload), jobId);
      await waitForJobFinish(jobId);
    } catch (err) {
      const msg = String(err);
      cancelPendingJobWaiter(jobId, msg);
      useJobStore.getState().appendLog(`Error: ${msg}`);
      useJobStore.getState().finishJob({
        job_id: jobId,
        success: false,
        exit_code: -1,
        message: msg,
      });
    }
  };

  useJobExecutor({
    canExecute: validationError === null,
    disabledReason: validationError ?? undefined,
    actionLabel: `Run ${activeDef.name}`,
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelJob().catch(() => {}),
  });

  const currentPageSrc = pageSlots[activePage] ?? null;
  const previewRotation = activeDef.needsRotate ? Number(rotateDegrees) : 0;
  const previewKey = pageSources.map((s) => `${s.path}:${s.count}`).join("|") || "pdf";

  const stampPositionClass =
    signPosition === "bottom-left"
      ? "items-end justify-start p-3"
      : signPosition === "top-right"
        ? "items-start justify-end p-3"
        : signPosition === "bottom-right"
          ? "items-end justify-end p-3"
          : "items-center justify-center p-3";

  const stampPreviewLabel =
    activeDef.needsSign && signerName.trim()
      ? `${watermarkText} — ${signerName.trim()}`
      : watermarkText;

  return (
    <div className="flex flex-col gap-3">
      <fieldset disabled={isRunning} className="contents">
        {/* Top Studio Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-52">
              <SelectField
                id="pdf-op-select"
                label=""
                value={effectiveToolName}
                onValueChange={(nextTool) => {
                  setSelectedToolName(nextTool);
                  if (nextTool === "Organize PDF" && files.length > 1) {
                    void loadPdfPreview(files);
                  }
                }}
                options={categoryTools.map((t) => ({ value: t.id, label: t.name }))}
              />
            </div>

            {!activeDef.needsUrl && (
              <Button size="default" onClick={handlePickFiles} disabled={loadingPages}>
                {activeDef.multiFile ? (
                  <>
                    <RiAddLine data-icon="inline-start" />
                    Add Files
                  </>
                ) : (
                  <>
                    <RiFolderOpenLine data-icon="inline-start" />
                    {loadingPages ? "Inspecting..." : "Open File"}
                  </>
                )}
              </Button>
            )}
          </div>

          {totalPages > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <Button
                variant={viewMode === "single" ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label="Document View"
                aria-pressed={viewMode === "single"}
                onClick={() => setViewMode("single")}
                title="Document View"
              >
                <RiLayoutColumnLine />
              </Button>
              <Button
                variant={viewMode === "grid" ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label="Page Grid View"
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
                title="Page Grid View"
              >
                <RiGridLine />
              </Button>
              <Separator orientation="vertical" className="mx-1 h-5" />
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Zoom Out"
                onClick={() => setZoom((z) => Math.max(50, z - 25))}
                title="Zoom Out"
              >
                <RiZoomOutLine />
              </Button>
              <span className="w-10 text-center text-xs text-muted-foreground">
                {zoom}%
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Zoom In"
                onClick={() => setZoom((z) => Math.min(200, z + 25))}
                title="Zoom In"
              >
                <RiZoomInLine />
              </Button>
            </div>
          )}
        </div>

        {/* File Strip */}
        {files.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {files.map((f, idx) => {
              const name = f.split(/[/\\]/).pop() || f;
              return (
                <Badge key={`${f}-${idx}`} variant="secondary" className="gap-1 pr-1" title={f}>
                  <RiFilePdf2Line className="size-3" />
                  <span className="max-w-48 truncate">{name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    title={`Remove ${name}`}
                    onClick={() => handleRemoveFile(idx)}
                    className="rounded hover:bg-muted"
                  >
                    <RiCloseLine className="size-3" />
                  </button>
                </Badge>
              );
            })}
          </div>
        )}

        {/* Split-Pane Studio Workspace (Thumbnail Rail + Interactive Canvas / Grid) */}
        {totalPages === 0 && !activeDef.needsUrl && (
          <button
            type="button"
            onClick={handlePickFiles}
            disabled={loadingPages}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const dropped = Array.from(e.dataTransfer.files)
                .map((f) => (f as File & { path?: string }).path)
                .filter((p): p is string => Boolean(p));
              if (dropped.length) {
                applySelectedFiles(dropped);
              }
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-10 text-center transition-colors hover:border-primary/60 hover:bg-accent/30",
              dragging && "border-primary bg-primary/10",
            )}
          >
            <RiUploadCloud2Line className="size-8 text-muted-foreground" />
            <span className="text-xs font-medium">
              {loadingPages
                ? "Inspecting PDF pages..."
                : activeDef.filterMode === "image"
                  ? "Drop image files here, or click to add"
                  : activeDef.filterMode === "all"
                    ? "Drop documents here, or click to open"
                    : "Drop PDF files here, or click to open"}
            </span>
            <span className="text-[11px] text-muted-foreground">
              Interactive page thumbnails, crop guides, rotation preview, and batch tools
            </span>
          </button>
        )}

        {totalPages > 0 && (
          <div className="flex h-80 min-h-0 gap-2 overflow-hidden rounded-md border bg-muted/20">
            {/* Left Thumbnail Rail */}
            <ScrollArea className="w-28 shrink-0 border-r bg-background/60 p-1.5">
              <div className="flex flex-col gap-1.5">
                {pageSlots.map((src, idx) => (
                  <ThumbnailItem
                    key={`${previewKey}:${idx}`}
                    src={src}
                    index={idx}
                    active={activePage === idx}
                    selected={selectedPages.includes(idx + 1)}
                    onVisible={handleVisibleSlot}
                    onClick={(i) => {
                      setActivePage(i);
                      void ensureChunkLoaded(i, previewSeqRef.current);
                      if (viewMode === "grid") togglePageSelection(i + 1);
                    }}
                  />
                ))}
              </div>
            </ScrollArea>

            {/* Center Canvas or Grid */}
            <ScrollArea className="flex-1 p-3">
              {viewMode === "single" ? (
                <div className="flex min-h-full flex-col items-center justify-center gap-2">
                  <div
                    className="relative overflow-hidden rounded border bg-white shadow-md transition-transform duration-150"
                    style={{
                      width: `${Math.round((zoom / 100) * 280)}px`,
                      transform: `rotate(${previewRotation}deg)`,
                    }}
                  >
                    {currentPageSrc ? (
                      <img
                        src={toAssetUrl(currentPageSrc)}
                        alt={`Page ${activePage + 1}`}
                        className="h-auto w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-64 w-full items-center justify-center bg-muted/40 text-xs text-muted-foreground">
                        Rendering Page {activePage + 1}...
                      </div>
                    )}
                    {activeDef.needsCrop && (
                      <div
                        className="pointer-events-none absolute border-2 border-dashed border-primary/80"
                        style={{
                          inset: `${Math.min(40, cropMargin / 2)}px`,
                        }}
                      />
                    )}
                    {(activeDef.needsWatermark || activeDef.needsSign) &&
                      stampPreviewLabel && (
                        <div
                          className={cn(
                            "pointer-events-none absolute inset-0 flex",
                            stampPositionClass,
                          )}
                        >
                          <span className="text-center text-sm font-semibold tracking-wide text-black/45">
                            {stampPreviewLabel}
                          </span>
                        </div>
                      )}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    Page {activePage + 1} of {totalPages}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
                  {pageSlots.map((src, idx) => (
                    <GridPageTile
                      key={`${previewKey}:${idx}`}
                      src={src}
                      index={idx}
                      selected={selectedPages.includes(idx + 1)}
                      onToggle={togglePageSelection}
                      onVisible={handleVisibleSlot}
                    />
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        {/* Page Selection Bar */}
        {activeDef.needsPages && totalPages > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              Selected: {selectedPages.length} / {totalPages} pages
            </span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="xs" onClick={() => selectPreset("all")}>
                All
              </Button>
              <Button variant="outline" size="xs" onClick={() => selectPreset("odd")}>
                Odd
              </Button>
              <Button variant="outline" size="xs" onClick={() => selectPreset("even")}>
                Even
              </Button>
              <Button variant="ghost" size="xs" onClick={() => selectPreset("clear")}>
                Clear
              </Button>
            </div>
          </div>
        )}

        {/* Context-Aware Tool Parameters */}
        <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeDef.id === "Split PDF" && (
            <SelectField
              id="pdf-split-mode"
              label="Split Mode"
              value={splitMode}
              onValueChange={setSplitMode}
              options={[
                { value: "individual", label: "One PDF per Page" },
                { value: "combined", label: "Selected Pages into Single PDF" },
              ]}
            />
          )}

          {activeDef.needsRotate && (
            <SelectField
              id="pdf-rotate-deg"
              label="Rotation Angle"
              value={rotateDegrees}
              onValueChange={setRotateDegrees}
              options={[
                { value: "90", label: "90° Clockwise" },
                { value: "180", label: "180° Flip" },
                { value: "270", label: "90° Counter-Clockwise" },
              ]}
            />
          )}

          {activeDef.needsCrop && (
            <SliderField
              id="pdf-crop-margin"
              label="Crop Margin"
              value={cropMargin}
              min={0}
              max={72}
              step={2}
              unit=" pt"
              onValueChange={setCropMargin}
            />
          )}

          {activeDef.needsPassword && (
            <InputField
              id="pdf-password"
              label="PDF Password"
              type="password"
              value={password}
              onChange={setPassword}
              placeholder="Enter password..."
            />
          )}

          {(activeDef.needsWatermark || activeDef.needsSign) && (
            <>
              <InputField
                id="pdf-watermark"
                label={activeDef.needsSign ? "Signature Text" : "Stamp / Watermark"}
                value={watermarkText}
                onChange={setWatermarkText}
              />
              {activeDef.needsSign && (
                <InputField
                  id="pdf-signer"
                  label="Signer Name"
                  value={signerName}
                  onChange={setSignerName}
                  placeholder="Optional"
                />
              )}
              <SelectField
                id="pdf-stamp-pos"
                label="Position"
                value={signPosition}
                onValueChange={setSignPosition}
                options={[
                  { value: "center", label: "Center" },
                  { value: "bottom-right", label: "Bottom Right" },
                  { value: "bottom-left", label: "Bottom Left" },
                  { value: "top-right", label: "Top Right" },
                ]}
              />
            </>
          )}

          {activeDef.needsCompress && (
            <SelectField
              id="pdf-compress-lvl"
              label="Compression Level"
              value={compressionLevel}
              onValueChange={setCompressionLevel}
              options={[
                { value: "balanced", label: "Balanced (Recommended)" },
                { value: "quality", label: "High Quality" },
              ]}
            />
          )}

          {activeDef.needsOcr && (
            <InputField
              id="pdf-ocr-lang"
              label="Tesseract Language"
              value={ocrLang}
              onChange={setOcrLang}
              placeholder="eng"
            />
          )}

          {activeDef.needsImageExport && (
            <>
              <SelectField
                id="pdf-img-dpi"
                label="Render DPI"
                value={renderDpi}
                onValueChange={setRenderDpi}
                options={[
                  { value: "72", label: "72 DPI (Web)" },
                  { value: "150", label: "150 DPI (Standard)" },
                  { value: "300", label: "300 DPI (Print)" },
                ]}
              />
              <SelectField
                id="pdf-img-fmt"
                label="Image Format"
                value={imageFormat}
                onValueChange={setImageFormat}
                options={[
                  { value: "jpg", label: "JPG" },
                  { value: "png", label: "PNG" },
                ]}
              />
            </>
          )}

          {activeDef.needsRedact && (
            <InputField
              id="pdf-redact-terms"
              label="Text to Redact (comma-separated)"
              value={redactTerms}
              onChange={setRedactTerms}
              placeholder="SSN, Confidential, ..."
            />
          )}

          {activeDef.needsUrl && (
            <InputField
              id="pdf-html-url"
              label="Webpage URL"
              value={htmlUrl}
              onChange={setHtmlUrl}
              placeholder="https://example.com"
            />
          )}

          {activeDef.id === "Translate PDF" && (
            <>
              <SelectField
                id="pdf-source-lang"
                label="Source Language"
                value={sourceLang}
                onValueChange={setSourceLang}
                options={[
                  { value: "en", label: "English" },
                  { value: "es", label: "Spanish" },
                  { value: "fr", label: "French" },
                  { value: "de", label: "German" },
                ]}
              />
              <SelectField
                id="pdf-target-lang"
                label="Target Language"
                value={targetLang}
                onValueChange={setTargetLang}
                options={[
                  { value: "Spanish", label: "Spanish" },
                  { value: "French", label: "French" },
                  { value: "German", label: "German" },
                  { value: "Portuguese", label: "Portuguese" },
                  { value: "Italian", label: "Italian" },
                  { value: "Chinese", label: "Chinese" },
                  { value: "Japanese", label: "Japanese" },
                  { value: "Hindi", label: "Hindi" },
                  { value: "English", label: "English" },
                ]}
              />
            </>
          )}
        </FieldGroup>

        {activeDef.id === "AI Summarizer" && (
          <p className="text-[11px] text-muted-foreground">
            Extracts the leading key sentences from the document locally into Markdown.
          </p>
        )}
      </fieldset>

      <Separator />
      <OutputTargetCard />
      <LogDrawer />
    </div>
  );
}
