import type { SelectOptionGroup } from "@/components/ui/FormControls";

export const BROWSER_COOKIE_GROUPS: SelectOptionGroup[] = [
  {
    label: "Popular Browsers",
    options: [
      { value: "chrome", label: "Google Chrome" },
      { value: "edge", label: "Microsoft Edge" },
      { value: "firefox", label: "Mozilla Firefox" },
      { value: "brave", label: "Brave" },
      { value: "opera", label: "Opera" },
      { value: "vivaldi", label: "Vivaldi" },
      { value: "chromium", label: "Chromium" },
      { value: "whale", label: "Naver Whale" },
      { value: "safari", label: "Safari (macOS)" },
    ],
  },
  {
    label: "Firefox Forks",
    options: [
      { value: "waterfox", label: "Waterfox" },
      { value: "librewolf", label: "LibreWolf" },
      { value: "zen", label: "Zen Browser" },
      { value: "floorp", label: "Floorp" },
      { value: "mullvad", label: "Mullvad Browser" },
    ],
  },
  {
    label: "Chromium Forks",
    options: [
      { value: "opera_gx", label: "Opera GX" },
      { value: "thorium", label: "Thorium" },
      { value: "helium", label: "Helium" },
      { value: "supermium", label: "Supermium" },
      { value: "yandex", label: "Yandex Browser" },
      { value: "arc", label: "Arc" },
    ],
  },
];

export const SETTINGS_BROWSER_COOKIE_GROUPS: SelectOptionGroup[] = [
  {
    options: [{ value: "none", label: "None" }],
  },
  ...BROWSER_COOKIE_GROUPS,
];

const BROWSER_COOKIE_LABELS = new Map<string, string>(
  SETTINGS_BROWSER_COOKIE_GROUPS.flatMap((group) =>
    group.options.map((opt) => [opt.value, opt.label] as const),
  ),
);

export function getBrowserCookieLabel(value: string): string {
  return BROWSER_COOKIE_LABELS.get(value) ?? value;
}
