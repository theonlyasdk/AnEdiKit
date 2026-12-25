import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  RiApps2Line,
  RiArrowDownSLine,
  RiArrowRightSLine,
  RiCloseLine,
  RiPushpinFill,
  RiPushpinLine,
  RiSearchLine,
  RiSettings3Line,
} from "@remixicon/react";
import { Input } from "@/components/ui/input";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { TOOL_ICONS } from "@/config/toolIcons";
import { TOOL_METADATA } from "@core/tool_metadata.js";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useSettingsStore } from "@/stores/useSettingsStore";

const FAVORITES_KEY = "anedikit:sidebar:favorites";

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const NAV_GROUPS = [
  {
    label: "Overview",
    items: [
      { id: "all_tools", label: "Dashboard" },
      { id: "media_presets", label: "Presets Hub" },
    ],
  },
  {
    label: "Downloader",
    items: [
      { id: "ytdlp_audio", label: "Download Audio" },
      { id: "ytdlp_video", label: "Download Video" },
      { id: "ytdlp_playlist", label: "Playlist" },
      { id: "ytdlp_subtitles", label: "Subtitles" },
    ],
  },
  {
    label: "Video & Audio",
    items: [
      { id: "convert", label: "Convert Video" },
      { id: "compress", label: "Compress Video" },
      { id: "trim", label: "Trim & Cut" },
      { id: "speed_motion", label: "Speed & Motion" },
      { id: "aspect_crop", label: "Aspect & Crop" },
      { id: "stabilize", label: "Stabilize" },
      { id: "loop_duration", label: "Loop Duration" },
      { id: "normalize", label: "Normalize Audio" },
      { id: "mute_replace", label: "Mute / Replace" },
      { id: "gif_frames", label: "GIF & Frames" },
      { id: "extract_audio", label: "Extract Audio" },
      { id: "compress_audio", label: "Compress Audio" },
      { id: "audio_tags", label: "Audio Tags" },
      { id: "merge", label: "Merge Streams" },
      { id: "custom", label: "Custom FFmpeg" },
    ],
  },
  {
    label: "Image & AI",
    items: [
      { id: "bg_remover", label: "BG Remover" },
      { id: "ai_upscaler", label: "AI Upscaler" },
      { id: "vectorizer", label: "SVG Vectorizer" },
      { id: "restore_denoise", label: "Restore & Denoise" },
      { id: "icon_generator", label: "Icon Generator" },
      { id: "metadata_cleaner", label: "Metadata Cleaner" },
    ],
  },
  {
    label: "PDF Suite",
    items: [
      { id: "pdf_organize", label: "Organize PDF" },
      { id: "pdf_optimize", label: "Optimize PDF" },
      { id: "pdf_to", label: "Convert to PDF" },
      { id: "pdf_from", label: "Convert from PDF" },
      { id: "pdf_edit", label: "Edit PDF" },
      { id: "pdf_security", label: "PDF Security" },
      { id: "pdf_intelligence", label: "PDF Intelligence" },
    ],
  },
];

const ALL_ITEM_MAP = new Map(
  NAV_GROUPS.flatMap((g) => g.items.map((i) => [i.id, i] as const)),
);

export function AppSidebar() {
  const activeTool = useNavigationStore((s) => s.activeTool);
  const setActiveTool = useNavigationStore((s) => s.setActiveTool);
  const enableUserKits = useSettingsStore((s) => s.settings.enableUserKits);
  const useSystemTitlebar = useSettingsStore(
    (s) => s.settings.useSystemTitlebar,
  );
  const blurEnabled = useSettingsStore((s) => s.theme.blurEnabled);
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const pendingPinRef = useRef<{ id: string; rect: DOMRect } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useLayoutEffect(() => {
    const pending = pendingPinRef.current;
    if (!pending) return;
    pendingPinRef.current = null;

    const target = document.querySelector<HTMLElement>(
      `[data-pin-target="${CSS.escape(pending.id)}"]`,
    );
    if (!target) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (prefersReducedMotion) {
      target.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 200,
        easing: "ease",
      });
      return;
    }

    const targetRect = target.getBoundingClientRect();
    const dx = pending.rect.left - targetRect.left;
    const dy = pending.rect.top - targetRect.top;

    target.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)`, opacity: 0.7 },
        { transform: "translate(0, 0)", opacity: 1 },
      ],
      {
        duration: 250,
        easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      },
    );
  }, [favorites]);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleGroup = (label: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const filteredGroups = useMemo(() => {
    const baseGroups = enableUserKits
      ? [
          ...NAV_GROUPS,
          { label: "Extensions", items: [{ id: "kit_ide", label: "User Kits IDE" }] },
        ]
      : NAV_GROUPS;

    const favItems = favorites
      .map((id) => ALL_ITEM_MAP.get(id))
      .filter((x): x is { id: string; label: string } => Boolean(x));

    const withFavs =
      favItems.length > 0
        ? [{ label: "Pinned", items: favItems }, ...baseGroups]
        : baseGroups;

    const q = query.trim().toLowerCase();
    if (!q) return withFavs;
    return withFavs
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          const meta = TOOL_METADATA[item.id];
          return (
            item.label.toLowerCase().includes(q) ||
            meta?.title?.toLowerCase().includes(q) ||
            meta?.desc?.toLowerCase().includes(q)
          );
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [query, enableUserKits, favorites]);

  return (
    <Sidebar
      collapsible="icon"
      className={
        useSystemTitlebar
          ? blurEnabled
            ? "backdrop-blur-md"
            : undefined
          : blurEnabled
            ? "top-10 h-[calc(100svh-2.5rem)] backdrop-blur-md"
            : "top-10 h-[calc(100svh-2.5rem)]"
      }
    >
      <SidebarHeader className="max-h-14 overflow-hidden p-2 opacity-100 transition-[max-height,opacity,padding] duration-200 ease-linear group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:max-h-0 group-data-[collapsible=icon]:py-0 group-data-[collapsible=icon]:opacity-0">
        <div className="relative flex items-center">
          <RiSearchLine className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
          <Input
            ref={searchInputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tools..."
            className="pr-7 pl-8"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              title="Clear filter"
            >
              <RiCloseLine className="size-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none absolute right-2 inline-flex h-5 shrink-0 items-center justify-center rounded border bg-background/60 px-1.5 font-mono text-[10px] leading-none text-muted-foreground">
              /
            </kbd>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent className="scroll-fade-y">
        {filteredGroups.map((group, idx) => {
          const isCollapsed = !query && Boolean(collapsedGroups[group.label]);
          return (
            <div key={group.label} className="contents">
              {idx > 0 && (
                <div className="mx-2.5 my-0.5 hidden h-px shrink-0 bg-sidebar-border group-data-[collapsible=icon]:block" />
              )}
              <SidebarGroup className="group-data-[collapsible=icon]:py-1">
                <SidebarGroupLabel
                onClick={() => toggleGroup(group.label)}
                className="cursor-pointer justify-between select-none hover:text-foreground"
              >
                <span>{group.label}</span>
                {isCollapsed ? (
                  <RiArrowRightSLine className="size-3.5" />
                ) : (
                  <RiArrowDownSLine className="size-3.5" />
                )}
              </SidebarGroupLabel>
              {!isCollapsed && (
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.items.map((item) => {
                      const Icon = TOOL_ICONS[item.id] ?? RiApps2Line;
                      const isFav = favorites.includes(item.id);
                      return (
                        <SidebarMenuItem
                          key={`${group.label}-${item.id}`}
                          data-pin-target={
                            group.label === "Pinned" ? item.id : undefined
                          }
                        >
                          <SidebarMenuButton
                            isActive={activeTool === item.id}
                            onClick={() => setActiveTool(item.id)}
                            tooltip={TOOL_METADATA[item.id]?.title ?? item.label}
                          >
                            <Icon />
                            <span>{item.label}</span>
                          </SidebarMenuButton>
                          {item.id !== "all_tools" && item.id !== "settings" && (
                            <SidebarMenuAction
                              showOnHover={!isFav}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!isFav) {
                                  const row = e.currentTarget.closest(
                                    '[data-slot="sidebar-menu-item"]',
                                  );
                                  if (row) {
                                    pendingPinRef.current = {
                                      id: item.id,
                                      rect: row.getBoundingClientRect(),
                                    };
                                  }
                                }
                                toggleFavorite(item.id);
                              }}
                              title={isFav ? "Unpin tool" : "Pin to top"}
                            >
                              {isFav ? (
                                <RiPushpinFill className="text-primary" />
                              ) : (
                                <RiPushpinLine />
                              )}
                            </SidebarMenuAction>
                          )}
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              )}
              </SidebarGroup>
            </div>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="h-12 justify-center border-t px-2 py-0">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              isActive={activeTool === "settings"}
              onClick={() => setActiveTool("settings")}
              tooltip="Settings & Defaults (Ctrl+,)"
            >
              <RiSettings3Line />
              <span>Settings</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
