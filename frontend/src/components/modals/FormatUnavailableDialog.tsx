import { useEffect, useState } from "react";
import {
  RiAlertLine,
  RiCookieLine,
  RiDownloadLine,
  RiFileListLine,
  RiLoader4Line,
  RiRefreshLine,
  RiSparklingLine,
  RiTerminalLine,
  RiToolsLine,
  RiTv2Line,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BROWSER_COOKIE_GROUPS,
  getBrowserCookieLabel,
} from "@/lib/browserCookies";
import { tauriApi } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import {
  buildFormatListExtraArgs,
  buildRetryYtdlpArgs,
  type FormatUnavailableContext,
} from "@/lib/ytdlpFormatError";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolsStore } from "@/stores/useToolsStore";
import type { YtdlpFormatEntry, YtdlpFormatsResult } from "@/types/tauri";

const PROBE_CLIENT_OPTIONS = [
  { value: "default", label: "Default Client" },
  { value: "tv_safari", label: "TV / Safari" },
  { value: "current", label: "Current Client" },
] as const;

interface FormatUnavailableDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: FormatUnavailableContext;
  baseArgs: string[];
  isAudioTool: boolean;
  onRetryWithArgs: (nextArgs: string[]) => void;
}

export function FormatUnavailableDialog({
  open,
  onOpenChange,
  context,
  baseArgs,
  isAudioTool,
  onRetryWithArgs,
}: FormatUnavailableDialogProps) {
  const versions = useToolsStore((s) => s.versions);
  const updatingTool = useToolsStore((s) => s.updatingTool);
  const progressState = useToolsStore((s) => s.progressState);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const [activeTab, setActiveTab] = useState<"recover" | "inspect">("recover");
  const [selectedBrowser, setSelectedBrowser] = useState<string>(() =>
    context.cookiesBrowser !== "none" ? context.cookiesBrowser : "chrome",
  );
  const [saveCookiesToSettings, setSaveCookiesToSettings] = useState(false);
  const [probeClientMode, setProbeClientMode] = useState<
    "current" | "default" | "tv_safari"
  >(context.isYoutube ? "default" : "current");
  const [probeWithCookies, setProbeWithCookies] = useState(
    context.cookiesBrowser !== "none",
  );
  const [listingFormats, setListingFormats] = useState(false);
  const [formatsResult, setFormatsResult] = useState<YtdlpFormatsResult | null>(
    null,
  );
  const [formatsError, setFormatsError] = useState<string | null>(null);
  const [showRawOutput, setShowRawOutput] = useState(false);
  const [toolActionError, setToolActionError] = useState<string | null>(null);
  const [runningToolRecovery, setRunningToolRecovery] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (Object.keys(versions).length === 0) {
      void useToolsStore.getState().loadVersions(false);
    }
  }, [open, versions]);

  const busyWithTools = runningToolRecovery || updatingTool !== null;
  const playableFormats =
    formatsResult?.formats.filter((f) => !f.is_storyboard) ?? [];
  const storyboardCount =
    formatsResult?.formats.filter((f) => f.is_storyboard).length ?? 0;

  const triggerRetry = (nextArgs: string[]) => {
    onOpenChange(false);
    onRetryWithArgs(nextArgs);
  };

  const handleInstallToolsAndRetry = async () => {
    setToolActionError(null);
    setRunningToolRecovery(true);
    try {
      const store = useToolsStore.getState();
      const targets: Array<"deno" | "ytdlp"> = [];
      if (context.denoStatus === "missing") targets.push("deno");
      if (context.ytdlpOutdated) targets.push("ytdlp");
      if (targets.length === 0) targets.push("deno");

      await store.updateBatch(targets);
      const err = useToolsStore.getState().errorMsg;
      if (err) {
        setToolActionError(err);
        return;
      }
      const nextArgs = buildRetryYtdlpArgs(baseArgs, {
        playerClient: context.isYoutube ? "default" : undefined,
      });
      triggerRetry(nextArgs);
    } catch (err) {
      setToolActionError(String(err));
    } finally {
      setRunningToolRecovery(false);
    }
  };

  const handleRetryCookies = () => {
    if (saveCookiesToSettings) {
      updateSettings({ ytdlpCookies: selectedBrowser });
    }
    const nextArgs = buildRetryYtdlpArgs(baseArgs, {
      cookiesBrowser: selectedBrowser,
      playerClient:
        context.isYoutube && context.hasForcedClient ? "default" : undefined,
    });
    triggerRetry(nextArgs);
  };

  const handleListFormats = async () => {
    setListingFormats(true);
    setFormatsError(null);
    try {
      const extraArgs = buildFormatListExtraArgs({
        baseArgs,
        clientMode: probeClientMode,
        cookiesBrowser: probeWithCookies ? selectedBrowser : "none",
      });
      const res = await tauriApi.listYtdlpFormats(
        context.failedVideoUrl,
        extraArgs,
      );
      setFormatsResult(res);
    } catch (err) {
      setFormatsError(String(err));
    } finally {
      setListingFormats(false);
    }
  };

  const handleUseSpecificFormat = (entry: YtdlpFormatEntry) => {
    const formatExpr =
      !isAudioTool && entry.is_video_only
        ? `${entry.id}+ba/${entry.id}`
        : entry.id;
    const playerClientOverride =
      probeClientMode === "default"
        ? "default"
        : probeClientMode === "tv_safari"
          ? "tv,web_safari"
          : undefined;
    const nextArgs = buildRetryYtdlpArgs(baseArgs, {
      formatId: formatExpr,
      playerClient: playerClientOverride,
      cookiesBrowser: probeWithCookies ? selectedBrowser : undefined,
    });
    triggerRetry(nextArgs);
  };

  const subtitle = context.onlyImagesAvailable
    ? "YouTube only exposed storyboard images for the current session/client."
    : context.isSabrIssue
      ? "YouTube skipped HTTPS streams due to SABR streaming restrictions on this client."
      : context.failedItemCount > 1
        ? `yt-dlp could not find a matching stream for ${context.failedItemCount} items.`
        : "No stream matched your requested format or client settings.";

  const showDenoInstallCard = context.denoStatus === "missing";
  const showYtdlpUpdateCard = !showDenoInstallCard && context.ytdlpOutdated;
  const defaultClientIsPrimary =
    context.isYoutube && context.hasForcedClient && !showDenoInstallCard;
  const browserLabel = getBrowserCookieLabel(selectedBrowser);
  const probeClientLabel =
    PROBE_CLIENT_OPTIONS.find((c) => c.value === probeClientMode)?.label ??
    probeClientMode;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-start gap-2.5 pr-6">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-500">
              <RiAlertLine className="size-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle>Requested Format Not Available</DialogTitle>
              <DialogDescription className="mt-1">
                {subtitle}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            if (value === "recover" || value === "inspect") {
              setActiveTab(value);
            }
          }}
          className="gap-3"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="recover">Quick Recovery</TabsTrigger>
            <TabsTrigger value="inspect">
              <span>Inspect Formats</span>
              {formatsResult && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                  {playableFormats.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="recover" className="flex flex-col gap-3">
            {(showDenoInstallCard || showYtdlpUpdateCard) && (
              <div className="flex flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                      <RiToolsLine className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        <span>
                          {showDenoInstallCard
                            ? "Deno JS Runtime Missing"
                            : "yt-dlp Update Available"}
                        </span>
                        <Badge
                          variant="outline"
                          className="border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        >
                          Recommended
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {showDenoInstallCard
                          ? "Required by modern YouTube extraction to unlock audio and video streams."
                          : "Updating yt-dlp often resolves recent YouTube format and SABR changes."}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    disabled={busyWithTools}
                    onClick={() => void handleInstallToolsAndRetry()}
                    className="shrink-0"
                  >
                    {busyWithTools ? (
                      <>
                        <RiLoader4Line className="size-4 animate-spin" />
                        <span>
                          {updatingTool
                            ? `${Math.round(progressState?.pct ?? 0)}%`
                            : "Installing..."}
                        </span>
                      </>
                    ) : (
                      <>
                        <RiDownloadLine data-icon="inline-start" />
                        <span>
                          {showDenoInstallCard && context.ytdlpOutdated
                            ? "Install & Update"
                            : showDenoInstallCard
                              ? "Install Deno"
                              : "Update yt-dlp"}
                        </span>
                      </>
                    )}
                  </Button>
                </div>
                {toolActionError && (
                  <p className="pl-9.5 text-xs text-destructive">
                    {toolActionError}
                  </p>
                )}
              </div>
            )}

            <div className="divide-y overflow-hidden rounded-lg border bg-card">
              {context.isYoutube && context.hasForcedClient && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-md",
                        defaultClientIsPrimary
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      <RiRefreshLine className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                        <span>Default Client</span>
                        {defaultClientIsPrimary && (
                          <Badge variant="secondary">Recommended</Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Let yt-dlp choose its built-in client chain automatically.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={defaultClientIsPrimary ? "default" : "outline"}
                    disabled={busyWithTools}
                    onClick={() =>
                      triggerRetry(
                        buildRetryYtdlpArgs(baseArgs, {
                          playerClient: "default",
                        }),
                      )
                    }
                    className="min-w-32 shrink-0 justify-center"
                  >
                    <RiRefreshLine data-icon="inline-start" />
                    Retry Default
                  </Button>
                </div>
              )}

              {context.isYoutube && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <RiTv2Line className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        TV / Safari Client
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Switch player clients to work around SABR-only restrictions.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyWithTools}
                    onClick={() =>
                      triggerRetry(
                        buildRetryYtdlpArgs(baseArgs, {
                          playerClient: "tv,web_safari",
                        }),
                      )
                    }
                    className="min-w-32 shrink-0 justify-center"
                  >
                    <RiRefreshLine data-icon="inline-start" />
                    Try TV / Safari
                  </Button>
                </div>
              )}

              <div className="flex flex-col gap-2 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <RiCookieLine className="size-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        Browser Cookies
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Use a signed-in browser session for restricted streams.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyWithTools}
                    onClick={handleRetryCookies}
                    className="min-w-32 shrink-0 justify-center"
                  >
                    Retry Cookies
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-3 pl-9.5">
                  <Select
                    value={selectedBrowser}
                    onValueChange={(v) => {
                      if (v) setSelectedBrowser(v);
                    }}
                  >
                    <SelectTrigger size="sm" className="w-40">
                      <SelectValue>{browserLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {BROWSER_COOKIE_GROUPS.map((group) => (
                        <SelectGroup key={group.label}>
                          {group.label && (
                            <SelectLabel>{group.label}</SelectLabel>
                          )}
                          {group.options.map((b) => (
                            <SelectItem key={b.value} value={b.value}>
                              {b.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                    <Checkbox
                      checked={saveCookiesToSettings}
                      onCheckedChange={(v) =>
                        setSaveCookiesToSettings(Boolean(v))
                      }
                    />
                    <span>Save to Settings</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <RiSparklingLine className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium">Best Available</div>
                    <p className="text-xs text-muted-foreground">
                      Relax codec and resolution limits to download any stream.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyWithTools}
                  onClick={() =>
                    triggerRetry(
                      buildRetryYtdlpArgs(baseArgs, {
                        relaxFormat: true,
                        playerClient:
                          context.isYoutube && context.hasForcedClient
                            ? "default"
                            : undefined,
                      }),
                    )
                  }
                  className="min-w-32 shrink-0 justify-center"
                >
                  Best Available
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="inspect" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2.5">
                {context.isYoutube && (
                  <Select
                    value={probeClientMode}
                    onValueChange={(v) => {
                      if (
                        v === "default" ||
                        v === "tv_safari" ||
                        v === "current"
                      ) {
                        setProbeClientMode(v);
                      }
                    }}
                  >
                    <SelectTrigger size="sm" className="w-36 text-xs">
                      <SelectValue>{probeClientLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {PROBE_CLIENT_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                  <Checkbox
                    checked={probeWithCookies}
                    onCheckedChange={(v) => setProbeWithCookies(Boolean(v))}
                  />
                  <span>Use Cookies</span>
                </label>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={listingFormats || busyWithTools}
                onClick={() => void handleListFormats()}
              >
                {listingFormats ? (
                  <>
                    <RiLoader4Line className="size-3.5 animate-spin" />
                    <span>Checking...</span>
                  </>
                ) : (
                  <>
                    <RiFileListLine data-icon="inline-start" />
                    <span>
                      {formatsResult ? "Re-check Formats" : "List Formats"}
                    </span>
                  </>
                )}
              </Button>
            </div>

            {formatsError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {formatsError}
              </div>
            )}

            {!formatsResult && !formatsError && (
              <div className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-4 py-6 text-center text-xs text-muted-foreground">
                <RiFileListLine className="size-5 opacity-50" />
                <span>
                  Probe available audio and video streams for this URL and pick
                  a specific format ID to download.
                </span>
              </div>
            )}

            {formatsResult && (
              <div className="flex flex-col gap-2.5">
                {formatsResult.error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  >
                    {formatsResult.error}
                  </div>
                )}

                {playableFormats.length > 0 ? (
                  <div className="max-h-56 divide-y overflow-y-auto rounded-lg border bg-card">
                    {playableFormats.map((entry) => (
                      <div
                        key={`${entry.id}-${entry.ext}-${entry.resolution}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Badge
                            variant="outline"
                            className="shrink-0 font-mono"
                          >
                            {entry.id}
                          </Badge>
                          <Badge variant="secondary" className="shrink-0">
                            {entry.ext}
                          </Badge>
                          <span className="shrink-0 font-medium">
                            {entry.resolution || "—"}
                          </span>
                          <span
                            className="truncate text-muted-foreground"
                            title={entry.note}
                          >
                            {entry.note}
                          </span>
                        </div>
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => handleUseSpecificFormat(entry)}
                          className="shrink-0"
                        >
                          Download
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300">
                    {storyboardCount > 0
                      ? `Only ${storyboardCount} storyboard image format(s) were returned with "${probeClientLabel}"${probeWithCookies ? ` + ${browserLabel} cookies` : ""}. Try switching client, enabling cookies, or installing Deno.`
                      : "No downloadable formats were found for this client configuration."}
                  </div>
                )}

                {formatsResult.raw_output && (
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowRawOutput((s) => !s)}
                      className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <RiTerminalLine className="size-3.5" />
                      <span>
                        {showRawOutput
                          ? "Hide raw --list-formats output"
                          : "Show raw --list-formats output"}
                      </span>
                    </button>
                    {showRawOutput && (
                      <pre className="max-h-40 overflow-auto rounded-lg border bg-muted/30 p-2.5 font-mono text-[11px] leading-relaxed text-muted-foreground">
                        {formatsResult.raw_output}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Dismiss
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
