import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  RiApps2Line,
  RiCheckLine,
  RiCloseLine,
  RiDownloadLine,
  RiPlayFill,
  RiSearchLine,
  RiUploadLine,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  exportCustomPresetBundle,
  filterHubPresets,
  importCustomPresetBundle,
  listHubPresets,
  PRESET_HUB_CATEGORIES,
  type HubPresetItem,
  type MediaPresetCategory,
} from "@/config/mediaPresetsHub";
import { TOOL_ICONS } from "@/config/toolIcons";
import { loadCustomPresets, saveCustomPresets } from "@/config/toolPresets";
import { cn } from "@/lib/utils";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";
import { TOOL_METADATA } from "@core/tool_metadata.js";

export function MediaPresetsHubView() {
  const setActiveTool = useNavigationStore((s) => s.setActiveTool);
  const setToolParams = useToolParamsStore((s) => s.setToolParams);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [refreshTick, setRefreshTick] = useState(0);
  const [category, setCategory] = useState<MediaPresetCategory>("all");
  const [selectedToolId, setSelectedToolId] = useState<string>("");
  const [query, setQuery] = useState("");
  const [statusMessage, setStatusMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const allItems = useMemo(() => {
    void refreshTick;
    return listHubPresets();
  }, [refreshTick]);

  const toolOptions = useMemo(() => {
    const ids = Array.from(new Set(allItems.map((item) => item.toolId)));
    return ids.map((id) => ({
      id,
      title: TOOL_METADATA[id]?.title ?? id,
    }));
  }, [allItems]);

  const filteredItems = useMemo(
    () =>
      filterHubPresets(allItems, {
        category,
        query,
        toolId: selectedToolId || undefined,
      }),
    [allItems, category, query, selectedToolId],
  );

  const customCount = useMemo(
    () => allItems.filter((item) => item.source === "custom").length,
    [allItems],
  );

  const handleApplyPreset = (item: HubPresetItem) => {
    setToolParams(item.toolId, item.values);
    setActiveTool(item.toolId);
  };

  const handleRemoveCustomPreset = (item: HubPresetItem) => {
    if (item.source !== "custom") return;
    const remaining = loadCustomPresets(item.toolId).filter(
      (p) => p.id !== item.id,
    );
    saveCustomPresets(item.toolId, remaining);
    setRefreshTick((t) => t + 1);
    setStatusMessage({
      kind: "success",
      text: `Removed custom preset "${item.label}".`,
    });
  };

  const handleExportBundle = () => {
    const bundle = exportCustomPresetBundle();
    const exportedCount = Object.values(bundle.presets).reduce(
      (acc, list) => acc + list.length,
      0,
    );
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `anedikit-presets-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMessage({
      kind: "success",
      text:
        exportedCount > 0
          ? `Exported ${exportedCount} custom preset(s).`
          : "Exported an empty preset bundle (no custom presets saved yet).",
    });
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const raw = await file.text();
      const result = importCustomPresetBundle(raw);
      setRefreshTick((t) => t + 1);
      setStatusMessage({
        kind: "success",
        text:
          result.importedCount > 0
            ? `Imported ${result.importedCount} preset(s) across ${result.toolsUpdated.length} tool(s).`
            : "Bundle was valid, but contained no presets to import.",
      });
    } catch (err) {
      setStatusMessage({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to import preset bundle.",
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <RiSearchLine className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search presets, codecs, targets..."
              className="h-8 pr-7 pl-8 text-xs"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                title="Clear search"
              >
                <RiCloseLine className="size-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="Filter by tool"
            value={selectedToolId}
            onChange={(e) => setSelectedToolId(e.target.value)}
            className="h-8 rounded-md border bg-background px-2.5 text-xs outline-none focus:border-primary"
          >
            <option value="">All Tools</option>
            {toolOptions.map((tool) => (
              <option key={tool.id} value={tool.id}>
                {tool.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFileChange}
            className="hidden"
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="gap-1.5 text-xs"
          >
            <RiUploadLine className="size-3.5" />
            Import Bundle
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportBundle}
            className="gap-1.5 text-xs"
          >
            <RiDownloadLine className="size-3.5" />
            Export Custom ({customCount})
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {PRESET_HUB_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={cn(
                "cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                active
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-muted/20 text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              {cat.label}
            </button>
          );
        })}
        <span className="ml-auto text-xs text-muted-foreground">
          {filteredItems.length} preset{filteredItems.length === 1 ? "" : "s"}
        </span>
      </div>

      {statusMessage && (
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs",
            statusMessage.kind === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-primary/30 bg-primary/10 text-foreground",
          )}
        >
          <span className="flex items-center gap-1.5">
            {statusMessage.kind === "success" && (
              <RiCheckLine className="size-3.5 text-primary" />
            )}
            {statusMessage.text}
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="rounded p-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Dismiss message"
          >
            <RiCloseLine className="size-3.5" />
          </button>
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed py-10 text-center">
          <p className="text-sm font-medium">No matching presets</p>
          <p className="text-xs text-muted-foreground">
            Try clearing your search or switching preset categories.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => {
            const Icon = TOOL_ICONS[item.toolId] ?? RiApps2Line;
            const toolTitle = TOOL_METADATA[item.toolId]?.title ?? item.toolId;
            const paramEntries = Object.entries(item.values).slice(0, 4);
            return (
              <div
                key={`${item.source}:${item.toolId}:${item.id}`}
                className="flex flex-col justify-between gap-3 rounded-lg border bg-muted/20 p-3 transition-colors hover:border-primary/40"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="flex size-7 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-primary">
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">
                          {item.label}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {toolTitle}
                        </div>
                      </div>
                    </div>
                    <Badge
                      variant={item.source === "custom" ? "default" : "secondary"}
                      className="shrink-0 text-[10px]"
                    >
                      {item.source === "custom" ? "Custom" : item.category}
                    </Badge>
                  </div>

                  <p className="text-xs leading-snug text-muted-foreground">
                    {item.description}
                  </p>

                  {paramEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {paramEntries.map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded border bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                        >
                          {k}={String(v)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t pt-2">
                  <Button
                    size="sm"
                    onClick={() => handleApplyPreset(item)}
                    className="h-7 flex-1 gap-1.5 text-xs"
                  >
                    <RiPlayFill className="size-3.5" />
                    Apply to Tool
                  </Button>
                  {item.source === "custom" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveCustomPreset(item)}
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                      title="Delete custom preset"
                    >
                      <RiCloseLine className="size-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
