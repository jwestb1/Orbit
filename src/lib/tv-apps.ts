import type { HomeAssistant } from "custom-card-helpers";
import { DEFAULT_APPS } from "../const";
import type { AppShortcut, OrbitRemoteCardConfig } from "../types";
import type { ResolvedBox } from "./box-resolver";
import { detectPlatform, findTvMediaPlayer } from "./device-platform";

const ICONS = new Map(DEFAULT_APPS.map((app) => [app.name.toLowerCase(), app.icon]));

const samsungApp = (name: string, id: string): AppShortcut => ({
  name,
  icon: iconFor(name),
  package: id,
});

// Most Samsung TVs from recent years don't report their installed apps (Home
// Assistant then only lists "TV" and "HDMI"), so these are offered instead.
// IDs are the 2020+ ones from
// https://tavicu.github.io/homebridge-samsung-tizen/extra/applications.html
// — older TVs, where some differ, generally do report their own list.
export const SAMSUNG_APPS: AppShortcut[] = [
  samsungApp("YouTube", "111299001912"),
  samsungApp("Netflix", "3201907018807"),
  samsungApp("Prime Video", "3201910019365"),
  samsungApp("Disney+", "3202204027038"),
  samsungApp("Hulu", "3201601007625"),
  samsungApp("Max", "3202301029760"),
  samsungApp("Peacock", "3202006020991"),
  samsungApp("Paramount+", "3202110025305"),
  samsungApp("Apple TV", "3201807016597"),
  samsungApp("Spotify", "3201606009684"),
  samsungApp("Tubi", "3201504001965"),
  samsungApp("Pluto TV", "3201808016802"),
  samsungApp("Plex", "3201512006963"),
  samsungApp("Twitch", "3202203026841"),
];

const SAMSUNG_INPUTS = ["TV", "HDMI"];

function iconFor(name: string): string {
  const key = name.toLowerCase();
  if (key.startsWith("hdmi")) return "mdi:hdmi-port";
  if (key === "tv" || key === "live tv") return "mdi:television-classic";
  return ICONS.get(key) ?? "mdi:apps";
}

export function sourceList(hass: HomeAssistant | undefined, mediaPlayer?: string): string[] {
  const list = mediaPlayer ? hass?.states?.[mediaPlayer]?.attributes?.source_list : undefined;
  return Array.isArray(list) ? list.filter((s): s is string => typeof s === "string") : [];
}

// Built-in shortcuts for a device: the fixed Android catalog, or whatever
// apps/inputs a Samsung or LG TV itself reports.
export function defaultAppsFor(hass: HomeAssistant | undefined, entityId: string): AppShortcut[] {
  const platform = detectPlatform(hass, entityId);
  if (platform === "androidtv_remote") return DEFAULT_APPS;

  const player = findTvMediaPlayer(hass, entityId);
  if (!player) return [];
  const sources = sourceList(hass, player);
  const known = platform === "samsungtv" ? SAMSUNG_APPS : [];
  // A reported app that's also in the catalog keeps the catalog's id, so a
  // saved shortcut still matches when the TV stops reporting its app list.
  const reported = sources.map(
    (name) =>
      known.find((app) => app.name.toLowerCase() === name.toLowerCase()) ?? {
        name,
        icon: iconFor(name),
        package: name,
      }
  );
  const reportsApps = sources.some((s) => !SAMSUNG_INPUTS.includes(s));
  return reportsApps ? reported : [...reported, ...known];
}

// Shortcuts before any per-user customization. The card-wide `apps` list holds
// Android package ids, so in switcher mode it isn't applied to other TVs.
export function configuredAppsFor(
  hass: HomeAssistant | undefined,
  config: OrbitRemoteCardConfig,
  box: ResolvedBox
): AppShortcut[] {
  if (box.apps) return box.apps;
  const isAndroid = detectPlatform(hass, box.remote_entity) === "androidtv_remote";
  return (isAndroid ? config.apps : undefined) ?? defaultAppsFor(hass, box.remote_entity);
}

// The entry in the TV's source list a shortcut refers to, if any. Also matches
// by name, so a shortcut written for an Android box works on an LG/Samsung TV.
export function matchSource(app: AppShortcut, sources: string[]): string | undefined {
  if (sources.includes(app.package)) return app.package;
  const name = app.name.trim().toLowerCase();
  return sources.find((s) => s.toLowerCase() === name);
}
