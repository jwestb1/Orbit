import type { HomeAssistant } from "custom-card-helpers";
import type { LayoutItemId } from "./button-layout";
import { KEYCODE, type KeyCode } from "../const";

// The Home Assistant integration a device is controlled through. Values match
// the integration's own domain, i.e. an entity's registry `platform`.
export type DevicePlatform = "androidtv_remote" | "samsungtv" | "webostv";

function registryEntry(hass: HomeAssistant | undefined, entityId: string) {
  return hass?.entities?.[entityId];
}

// Detected from the entity registry rather than configured, so existing cards
// and hand-written YAML need no new field. Anything unrecognised keeps the
// original Android TV behavior — except a bare media_player, which can only be
// an LG TV: that integration has no remote.* entity.
export function detectPlatform(hass: HomeAssistant | undefined, entityId: string): DevicePlatform {
  const platform = registryEntry(hass, entityId)?.platform;
  if (platform === "samsungtv" || platform === "webostv") return platform;
  return entityId.startsWith("media_player.") ? "webostv" : "androidtv_remote";
}

// The TV's own media_player entity, which is where Samsung/LG apps and inputs
// are listed and launched. Deliberately separate from the card's configured
// `media_player_entity`, which may be a sound bar used only for volume.
export function findTvMediaPlayer(
  hass: HomeAssistant | undefined,
  entityId: string
): string | undefined {
  if (entityId.startsWith("media_player.")) return entityId;
  const entry = registryEntry(hass, entityId);
  if (!entry?.device_id) return undefined;
  return Object.values(hass?.entities ?? {}).find(
    (e) =>
      e.device_id === entry.device_id &&
      e.platform === entry.platform &&
      e.entity_id.startsWith("media_player.")
  )?.entity_id;
}

// media_player entities report playing/paused/idle as well as on, so "is it
// on" has to be "is it anything but off".
export function isPoweredOn(state: string | undefined): boolean {
  return !!state && !["off", "standby", "unavailable", "unknown"].includes(state);
}

// Home Assistant's samsungtv integration has no way to type text.
export function isItemSupported(platform: DevicePlatform, id: LayoutItemId): boolean {
  return !(platform === "samsungtv" && id === "keyboard");
}

// Power and Samsung's play/pause are absent on purpose: neither is a plain key
// press — see HaService.
export const SAMSUNG_KEYS: Partial<Record<KeyCode, string>> = {
  [KEYCODE.DPAD_UP]: "KEY_UP",
  [KEYCODE.DPAD_DOWN]: "KEY_DOWN",
  [KEYCODE.DPAD_LEFT]: "KEY_LEFT",
  [KEYCODE.DPAD_RIGHT]: "KEY_RIGHT",
  [KEYCODE.DPAD_CENTER]: "KEY_ENTER",
  [KEYCODE.BACK]: "KEY_RETURN",
  [KEYCODE.HOME]: "KEY_HOME",
  [KEYCODE.VOLUME_UP]: "KEY_VOLUP",
  [KEYCODE.VOLUME_DOWN]: "KEY_VOLDOWN",
  [KEYCODE.VOLUME_MUTE]: "KEY_MUTE",
  [KEYCODE.MEDIA_REWIND]: "KEY_REWIND",
  [KEYCODE.MEDIA_FAST_FORWARD]: "KEY_FF",
};

export const WEBOS_BUTTONS: Partial<Record<KeyCode, string>> = {
  [KEYCODE.DPAD_UP]: "UP",
  [KEYCODE.DPAD_DOWN]: "DOWN",
  [KEYCODE.DPAD_LEFT]: "LEFT",
  [KEYCODE.DPAD_RIGHT]: "RIGHT",
  [KEYCODE.DPAD_CENTER]: "ENTER",
  [KEYCODE.BACK]: "BACK",
  [KEYCODE.HOME]: "HOME",
  [KEYCODE.VOLUME_UP]: "VOLUMEUP",
  [KEYCODE.VOLUME_DOWN]: "VOLUMEDOWN",
  [KEYCODE.VOLUME_MUTE]: "MUTE",
  [KEYCODE.MEDIA_REWIND]: "REWIND",
  [KEYCODE.MEDIA_FAST_FORWARD]: "FASTFORWARD",
};
