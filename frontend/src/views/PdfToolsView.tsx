import { memo, useEffect, useMemo, useState } from "react";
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
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi, toAssetUrl } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { cn } from "@/lib/utils";

interface PdfToolsViewProps {
  toolId: string;
}

const ThumbnailItem = memo(function ThumbnailItem({
  src,
  index,
  active,
  selected,
  onClick,
}: {
  src: string;
  index: number;
  active: boolean;
  selected: boolean;
  onClick: (idx: number) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onClick(index)}
      className={cn(
        "group relative flex flex-col items-center gap-1 rounded-md border p-1 transition-colors",
        active
          ? "border-primary bg-primary/10"
          : "border-transparent hover:border-border hover:bg-accent/40",
      )}
    >
      <img
        src={toAssetUrl(src)}
        alt={`Page ${index + 1}`}
        className="h-24 w-full rounded-sm object-contain bg-white"
        loading="lazy"
      />
      <div className="flex w-full items-center justify-between px-0.5 text-[10px]">
        <span className="text-muted-foreground">{index + 1}</span>
        {selected && <span className="size-1.5 rounded-full bg-primary" />}
      </div>
    </button>
  );
});

export function PdfToolsView({ toolId }: PdfToolsViewProps) {
  const categoryTools = useMemo(() => getPdfToolsForCategory(toolId), [toolId]);
  const [selectedToolName, setSelectedToolName] = useState(
    () => categoryTools[0]?.id ?? "Organize PDF",
  );

  useEffect(() => {
    if (!categoryTools.some((t) => t.id === selectedToolName)) {
      setSelectedToolName(categoryTools[0]?.id ?? "Organize PDF");
    }
  }, [categoryTools, selectedToolName]);

  const activeDef = useMemo(
    () => PDF_TOOLS.find((t) => t.id === selectedToolName) ?? categoryTools[0],
    [selectedToolName, categoryTools],
  );

  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const settings = useSettingsStore((s) => s.settings);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);

  const [files, setFiles] = useState<string[]>([]);
  const [pages, setPages] = useState<string[]>([]);
  const [loadingPages, setLoadingPages] = useState(false);
  const [activePage, setActivePage] = useState(0);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [viewMode, setViewMode] = useState<"single" | "grid">("single");
  const [zoom, setZoom] = useState(100);
  const [dragging, setDragging] = useState(false);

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

  const loadPdfPreview = async (path: string) => {
    if (!path.toLowerCase().endsWith(".pdf")) {
      setPages([]);
      return;
    }
    setLoadingPages(true);
    try {
      const rendered = await tauriApi.renderPdfPages(path);
      setPages(rendered);
      setActivePage(0);
      setSelectedPages(rendered.map((_, i) => i + 1));
    } catch {
      setPages([]);
    } finally {
      setLoadingPages(false);
    }
  };

  const handlePickFiles = async () => {
    const mode = activeDef.filterMode ?? "pdf";
    if (activeDef.multiFile) {
      const picked = await tauriApi.pickFiles(mode);
      if (picked?.length) {
        const next = [...files, ...picked.filter((p) => !files.includes(p))];
        setFiles(next);
        if (next[0] && pages.length === 0) {
          loadPdfPreview(next[0]);
        }
      }
    } else {
      const picked = await tauriApi.pickFile(mode);
      if (picked) {
        setFiles([picked]);
        loadPdfPreview(picked);
      }
    }
  };

  const pageSpec = useMemo(() => {
    if (selectedPages.length === 0 || selectedPages.length === pages.length) {
      return "";
    }
    return [...selectedPages].sort((a, b) => a - b).join(",");
  }, [selectedPages, pages.length]);

  const togglePageSelection = (pageNum: number) => {
    setSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum],
    );
  };

  const selectPreset = (mode: "all" | "odd" | "even" | "clear") => {
    if (mode === "clear") {
      setSelectedPages([]);
      return;
    }
    const all = pages.map((_, i) => i + 1);
    if (mode === "all") setSelectedPages(all);
    else if (mode === "odd") setSelectedPages(all.filter((n) => n % 2 === 1));
    else setSelectedPages(all.filter((n) => n % 2 === 0));
  };

  const handleExecute = async () => {
    if (!activeDef.needsUrl && files.length === 0) return;
    clearLogs();
    startJob(toolId);

    const payload = {
      tool: activeDef.id,
      files,
      output_dir:
        outputDirByTool[toolId] ||
        getSmartOutputDirForTool(toolId, settings.outputDir),
      pages: activeDef.needsRedact ? redactTerms : pageSpec,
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
    };

    try {
      await tauriApi.executeImageAi("pdf_tool", JSON.stringify(payload));
    } catch (err) {
      useJobStore.getState().appendLog(`Error: ${String(err)}`);
      useJobStore.getState().finishJob({
        success: false,
        exit_code: -1,
        message: String(err),
      });
    }
  };

  useJobExecutor({
    canExecute: Boolean(activeDef.needsUrl ? htmlUrl.trim() : files.length > 0),
    disabledReason: activeDef.needsUrl
      ? "Enter a webpage URL"
      : "Open at least one file",
    actionLabel: `Run ${activeDef.name}`,
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelJob().catch(() => {}),
  });

  const currentPageSrc = pages[activePage];
  const previewRotation = activeDef.needsRotate ? Number(rotateDegrees) : 0;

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
                value={selectedToolName}
                onValueChange={setSelectedToolName}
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
                    {loadingPages ? "Rendering..." : "Open File"}
                  </>
                )}
              </Button>
            )}
          </div>

          {pages.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <Button
                variant={viewMode === "single" ? "secondary" : "ghost"}
                size="icon-sm"
                onClick={() => setViewMode("single")}
                title="Document View"
              >
                <RiLayoutColumnLine />
              </Button>
              <Button
                variant={viewMode === "grid" ? "secondary" : "ghost"}
                size="icon-sm"
                onClick={() => setViewMode("grid")}
                title="Page Grid View"
              >
                <RiGridLine />
              </Button>
              <Separator orientation="vertical" className="mx-1 h-5" />
              <Button
                variant="ghost"
                size="icon-sm"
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
            {files.map((f, idx) => (
              <Badge key={`${f}-${idx}`} variant="secondary" className="gap-1 pr-1">
                <RiFilePdf2Line className="size-3" />
                <span className="max-w-48 truncate">{f.split(/[/\\]/).pop()}</span>
                <button
                  type="button"
                  onClick={() => setFiles(files.filter((_, i) => i !== idx))}
                  className="rounded hover:bg-muted"
                >
                  <RiCloseLine className="size-3" />
                </button>
              </Badge>
            ))}
          </div>
        )}

        {/* Split-Pane Studio Workspace (Thumbnail Rail + Interactive Canvas / Grid) */}
        {pages.length === 0 && !activeDef.needsUrl && (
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
                setFiles(dropped);
                if (dropped[0]) void loadPdfPreview(dropped[0]);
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
                ? "Rendering PDF pages..."
                : "Drop PDF files here, or click to open"}
            </span>
            <span className="text-[11px] text-muted-foreground">
              Interactive page thumbnails, crop guides, rotation preview, and batch tools
            </span>
          </button>
        )}

        {pages.length > 0 && (
          <div className="flex h-80 min-h-0 gap-2 overflow-hidden rounded-md border bg-muted/20">
            {/* Left Thumbnail Rail */}
            <ScrollArea className="w-28 shrink-0 border-r bg-background/60 p-1.5">
              <div className="flex flex-col gap-1.5">
                {pages.map((src, idx) => (
                  <ThumbnailItem
                    key={src}
                    src={src}
                    index={idx}
                    active={activePage === idx}
                    selected={selectedPages.includes(idx + 1)}
                    onClick={(i) => {
                      setActivePage(i);
                      if (viewMode === "grid") togglePageSelection(i + 1);
                    }}
                  />
                ))}
              </div>
            </ScrollArea>

            {/* Center Canvas or Grid */}
            <ScrollArea className="flex-1 p-3">
              {viewMode === "single" && currentPageSrc ? (
                <div className="flex min-h-full flex-col items-center justify-center gap-2">
                  <div
                    className="relative overflow-hidden rounded border bg-white shadow-md transition-transform duration-150"
                    style={{
                      width: `${Math.round((zoom / 100) * 280)}px`,
                      transform: `rotate(${previewRotation}deg)`,
                    }}
                  >
                    <img
                      src={toAssetUrl(currentPageSrc)}
                      alt={`Page ${activePage + 1}`}
                      className="h-auto w-full object-contain"
                    />
                    {activeDef.needsCrop && (
                      <div
                        className="pointer-events-none absolute border-2 border-dashed border-primary/80"
                        style={{
                          inset: `${Math.min(40, cropMargin / 2)}px`,
                        }}
                      />
                    )}
                    {(activeDef.needsWatermark || activeDef.needsSign) && watermarkText && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <span className="rotate-[-25deg] text-lg font-bold tracking-widest text-black/25">
                          {watermarkText}
                        </span>
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    Page {activePage + 1} of {pages.length}
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
                  {pages.map((src, idx) => {
                    const isSel = selectedPages.includes(idx + 1);
                    return (
                      <button
                        key={src}
                        type="button"
                        onClick={() => togglePageSelection(idx + 1)}
                        className={cn(
                          "relative flex flex-col items-center gap-1 rounded-md border p-1.5 transition-all",
                          isSel
                            ? "border-primary bg-primary/10 ring-1 ring-primary"
                            : "opacity-60 hover:opacity-100",
                        )}
                      >
                        <img
                          src={toAssetUrl(src)}
                          alt={`Page ${idx + 1}`}
                          className="h-28 w-full rounded-sm bg-white object-contain"
                          loading="lazy"
                        />
                        <span className="text-[11px] font-medium">Page {idx + 1}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        {/* Page Selection Bar */}
        {activeDef.needsPages && pages.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              Selected: {selectedPages.length} / {pages.length} pages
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
        </FieldGroup>
      </fieldset>

      <Separator />
      <OutputTargetCard />
      <LogDrawer />
    </div>
  );
}
