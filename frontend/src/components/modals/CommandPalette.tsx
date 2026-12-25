import { useMemo, useState } from "react";
import {
  RiApps2Line,
  RiMoonLine,
  RiPaletteLine,
  RiPlayFill,
  RiSearchLine,
  RiSunLine,
  RiToolsLine,
} from "@remixicon/react";
import { useTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TOOL_ICONS } from "@/config/toolIcons";
import { applyThemeModePatch, resolveColorMode } from "@/lib/themeEngine";
import { useJobStore } from "@/stores/useJobStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { TOOL_METADATA, TOOL_ORDER } from "@core/tool_metadata.js";
import { cn } from "@/lib/utils";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenToolsManager?: () => void;
}

interface PaletteItem {
  key: string;
  title: string;
  desc: string;
  category: "Tool" | "Action" | "Theme";
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onOpenToolsManager,
}: CommandPaletteProps) {
  const setActiveTool = useNavigationStore((s) => s.setActiveTool);
  const executor = useJobStore((s) => s.executor);
  const isRunning = useJobStore((s) => s.isRunning);
  const { setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setQuery("");
      setActiveIdx(0);
    }
    onOpenChange(nextOpen);
  };

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      ...(!isRunning && executor?.canExecute
        ? [
            {
              key: "act-run",
              title: executor.actionLabel || "Run Active Tool",
              desc: "Execute the currently configured job (Ctrl+Enter)",
              category: "Action" as const,
              icon: RiPlayFill,
              run: () => executor.onExecute(),
            },
          ]
        : []),
      ...(onOpenToolsManager
        ? [
            {
              key: "act-tools",
              title: "Open System Tools Manager",
              desc: "Inspect, install, or update FFmpeg, yt-dlp, and Deno",
              category: "Action" as const,
              icon: RiToolsLine,
              run: () => onOpenToolsManager(),
            },
          ]
        : []),
      {
        key: "theme-dark",
        title: "Switch to Dark Theme",
        desc: "Apply dark color mode",
        category: "Theme",
        icon: RiMoonLine,
        run: () => {
          setTheme("dark");
          const current = useSettingsStore.getState().theme;
          useSettingsStore
            .getState()
            .updateTheme(applyThemeModePatch(current, "dark"));
        },
      },
      {
        key: "theme-light",
        title: "Switch to Light Theme",
        desc: "Apply light color mode",
        category: "Theme",
        icon: RiSunLine,
        run: () => {
          setTheme("light");
          const current = useSettingsStore.getState().theme;
          useSettingsStore
            .getState()
            .updateTheme(applyThemeModePatch(current, "light"));
        },
      },
      {
        key: "theme-system",
        title: "Use System Theme",
        desc: "Follow OS light/dark preference",
        category: "Theme",
        icon: RiPaletteLine,
        run: () => {
          setTheme("system");
          const resolved = resolveColorMode("system");
          const current = useSettingsStore.getState().theme;
          useSettingsStore
            .getState()
            .updateTheme(applyThemeModePatch(current, resolved));
        },
      },
    ];

    const tools: PaletteItem[] = TOOL_ORDER.map((id) => ({
      id,
      meta: TOOL_METADATA[id],
    }))
      .filter((x) => x.meta)
      .map(({ id, meta }) => ({
        key: `tool-${id}`,
        title: meta.title,
        desc: meta.desc,
        category: "Tool" as const,
        icon: TOOL_ICONS[id] ?? RiApps2Line,
        run: () => setActiveTool(id),
      }));

    const all = [...actions, ...tools];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.desc.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );
  }, [query, executor, isRunning, onOpenToolsManager, setTheme, setActiveTool]);

  const handleRun = (item: PaletteItem) => {
    handleOpenChange(false);
    item.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && items[activeIdx]) {
      e.preventDefault();
      handleRun(items[activeIdx]);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        disableAnimation
        showCloseButton={false}
        className="top-1.5 w-full translate-y-0 gap-2 overflow-hidden bg-popover/90 px-2.5 pt-2.5 pb-0 shadow-2xl backdrop-blur-md sm:max-w-lg"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Command Palette</DialogTitle>
        </DialogHeader>

        <div className="relative flex w-full min-w-0 items-center">
          <RiSearchLine className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Jump to tool, theme, or action..."
            className="w-full pl-8"
          />
        </div>

        <ScrollArea className="scroll-fade-y h-72 w-full min-w-0">
          <div className="flex w-full min-w-0 flex-col gap-0.5 pr-2 pb-3">
            {items.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No matching commands.
              </div>
            ) : (
              items.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleRun(item)}
                    className={cn(
                      "flex w-full min-w-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors",
                      idx === activeIdx
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-accent/50",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-primary" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{item.title}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
                        {item.desc}
                      </span>
                    </div>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      {item.category}
                    </Badge>
                  </button>
                );
              })
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
