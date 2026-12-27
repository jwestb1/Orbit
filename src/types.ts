import type { LovelaceCardConfig } from "custom-card-helpers";
import type { LayoutItem } from "./lib/button-layout";
import type { CardThemeId } from "./lib/card-themes";

export interface AppShortcut {
  name: string;
  icon: string;
  // Android package id. Always required: it's what `current_activity`
  // reports, so it's how the "Now on:" label matches an app, and it's the
  // stable identity of a shortcut in the picker/storage. On a Samsung or LG
  // TV this is instead the app's id, or its name in the TV's source list.
  package: string;
  // Optional deep link (e.g. "https://www.netflix.com/title", "plex://")
  // sent as the `activity` instead of the package id. Strongly preferred:
  // androidtvremote2 turns a bare package id into a Play Store
  // "market://launch?id=" link, and a Google Play Store change broke that
  // route for many apps (see lib/app-launch-target.ts).
  link?: string;
}

export interface TrackpadConfig {
  sensitivity?: number;
  tap_action?: string;
  two_finger_tap_action?: string;
  long_press_action?: string;
}

// One box in switcher mode. `id` is a stable key for tab selection and
// personal-override storage; falls back to `remote_entity` when omitted, so
// hand-authored YAML doesn't need to invent one.
export interface BoxConfig {
  id?: string;
  name?: string;
  // The entity commands are sent to: remote.* for Android TV and Samsung,
  // media_player.* for LG (webostv has no remote entity).
  remote_entity: string;
  media_player_entity?: string;
  apps?: AppShortcut[];
}

export interface OrbitRemoteCardConfig extends LovelaceCardConfig {
  type: string;
  // Inferred from `boxes` presence when omitted: "switcher" if non-empty,
  // otherwise "single". "orbit" fills the switcher from the devices added in
  // the Orbit integration, ignoring both config shapes below.
  mode?: "single" | "switcher" | "orbit";
  // Single-box shape — required when `boxes` is absent (enforced in
  // setConfig, not the type, since the two shapes are mutually exclusive).
  remote_entity?: string;
  media_player_entity?: string;
  apps?: AppShortcut[];
  // Switcher shape.
  boxes?: BoxConfig[];
  default_box?: string;
  trackpad?: TrackpadConfig;
  haptics?: boolean;
  theme?: "auto" | "light" | "dark";
  // Traces every command Orbit sends (and Home Assistant's accept/reject of
  // it) to Settings > System > Logs via system_log.write — see ha-service.ts.
  diagnostic_logging?: boolean;
}

export type RemoteDirection = "SHORT" | "START_LONG" | "END_LONG";

// Sound bar that Orbit re-selects an input on, via the sound bar's own Home
// Assistant media_player entity (HDMI-CEC can't be driven from the card).
export interface SoundbarSettings {
  entity: string;
  source: string;
  // Re-send `source` a few seconds after the box turns on, to undo the
  // sound bar hopping inputs during the CEC power-on handshake.
  autoSwitch?: boolean;
}

export interface UiSettingsOverride {
  sensitivity?: number;
  buttonLayout?: LayoutItem[];
  theme?: CardThemeId;
  soundbar?: SoundbarSettings;
}
