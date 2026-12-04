import { useState } from "react";
import { RiCheckLine, RiFileCopyLine, RiRestartLine, RiUploadLine } from "@remixicon/react";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SliderField, SwitchField } from "@/components/ui/FormControls";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useSettingsStore } from "@/stores/useSettingsStore";

interface ThemeBuilderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const COLOR_TOKENS = [
  { key: "accentColor", label: "Accent / Primary", fallback: "#0ea5e9" },
  { key: "backgroundColor", label: "Background", fallback: "#141619" },
  { key: "sidebarColor", label: "Sidebar", fallback: "#181b20" },
  { key: "cardColor", label: "Surface / Card", fallback: "#1b1e23" },
  { key: "accentSurfaceColor", label: "Hover Surface", fallback: "#242931" },
  { key: "foregroundColor", label: "Text", fallback: "#f4f6f8" },
  { key: "borderColor", label: "Border", fallback: "#2a2f38" },
] as const;

export function ThemeBuilderModal({
  open,
  onOpenChange,
}: ThemeBuilderModalProps) {
  const themeSettings = useSettingsStore((s) => s.theme);
  const updateTheme = useSettingsStore((s) => s.updateTheme);
  const resetTheme = useSettingsStore((s) => s.resetTheme);
  const { setTheme } = useTheme();
  const [copied, setCopied] = useState(false);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(themeSettings, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // ignore
    }
  };

  const handleImportJson = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object") {
        if (parsed.mode === "dark" || parsed.mode === "light") {
          setTheme(parsed.mode);
        }
        updateTheme({ ...parsed, presetId: "custom" });
      }
    } catch {
      // ignore invalid JSON
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Custom Theme Builder</DialogTitle>
          <DialogDescription>
            Customize colors, corner radius, and acrylic glass surfaces with live preview.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Base Polarity
            </span>
            <ToggleGroup
              value={[themeSettings.mode]}
              onValueChange={(vals) => {
                const mode = vals[0];
                if (mode === "dark" || mode === "light") {
                  setTheme(mode);
                  updateTheme({ mode, presetId: "custom" });
                }
              }}
            >
              <ToggleGroupItem value="dark" size="sm">
                Dark
              </ToggleGroupItem>
              <ToggleGroupItem value="light" size="sm">
                Light
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {COLOR_TOKENS.map(({ key, label, fallback }) => {
              const val = (themeSettings[key] as string | undefined) || fallback;
              return (
                <label
                  key={key}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs hover:border-primary/40 hover:bg-accent/30"
                >
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{label}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {val}
                    </span>
                  </div>
                  <input
                    type="color"
                    value={val}
                    onChange={(e) =>
                      updateTheme({ [key]: e.target.value, presetId: "custom" })
                    }
                    className="size-6 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SliderField
              id="tb-radius"
              label="Corner Radius"
              value={Math.round((themeSettings.radiusRem ?? 0.25) * 16)}
              min={0}
              max={20}
              step={2}
              unit="px"
              onValueChange={(px) =>
                updateTheme({ radiusRem: px / 16, presetId: "custom" })
              }
            />
            <SliderField
              id="tb-blur-radius"
              label="Backdrop Blur"
              value={themeSettings.blurRadius ?? 6}
              min={4}
              max={32}
              step={2}
              unit="px"
              onValueChange={(v) => updateTheme({ blurRadius: v })}
            />
            <SliderField
              id="tb-glass-opacity"
              label="Glass Opacity"
              value={themeSettings.glassOpacity ?? 55}
              min={20}
              max={95}
              step={5}
              unit="%"
              onValueChange={(v) => updateTheme({ glassOpacity: v })}
            />
          </div>

          <SwitchField
            id="tb-acrylic"
            label="Acrylic Sidebar & Glass"
            description="Enable Windows acrylic transparency on sidebar and overlays."
            checked={themeSettings.blurEnabled}
            onCheckedChange={(v) => updateTheme({ blurEnabled: v })}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={handleCopyJson}>
                {copied ? (
                  <>
                    <RiCheckLine data-icon="inline-start" />
                    Copied JSON
                  </>
                ) : (
                  <>
                    <RiFileCopyLine data-icon="inline-start" />
                    Export JSON
                  </>
                )}
              </Button>
              <Button variant="outline" size="sm" onClick={handleImportJson}>
                <RiUploadLine data-icon="inline-start" />
                Paste JSON
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setTheme("dark");
                  resetTheme();
                }}
              >
                <RiRestartLine data-icon="inline-start" />
                Reset
              </Button>
            </div>
            <Button size="sm" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
