import { describe, expect, it, vi } from "vitest";
import type { HomeAssistant } from "custom-card-helpers";
import { DEFAULT_APPS, KEYCODE } from "../const";
import { detectPlatform, findTvMediaPlayer, isItemSupported } from "./device-platform";
import { HaService } from "./ha-service";
import { configuredAppsFor, defaultAppsFor } from "./tv-apps";

const SAMSUNG = "remote.samsung";
const LG = "media_player.lg";
const ANDROID = "remote.shield";

function entity(entity_id: string, platform: string, device_id: string) {
  return { entity_id, platform, device_id };
}

function setup(sources: string[] = ["TV", "HDMI"], state = "on") {
  const callService = vi.fn().mockResolvedValue(undefined);
  const hass = {
    callService,
    entities: {
      [SAMSUNG]: entity(SAMSUNG, "samsungtv", "s"),
      "media_player.other": entity("media_player.other", "dlna_dmr", "s"),
      "media_player.samsung": entity("media_player.samsung", "samsungtv", "s"),
      [LG]: entity(LG, "webostv", "l"),
      [ANDROID]: entity(ANDROID, "androidtv_remote", "a"),
    },
    states: {
      [SAMSUNG]: { state, attributes: {} },
      "media_player.samsung": { state, attributes: { source_list: sources } },
      [LG]: { state, attributes: { source_list: sources } },
    },
  } as unknown as HomeAssistant;
  return { hass, callService };
}

const app = (name: string, pkg: string) => ({ name, icon: "mdi:apps", package: pkg });

describe("platform detection", () => {
  it("reads the platform from the entity registry", () => {
    const { hass } = setup();
    expect(detectPlatform(hass, SAMSUNG)).toBe("samsungtv");
    expect(detectPlatform(hass, LG)).toBe("webostv");
    expect(detectPlatform(hass, ANDROID)).toBe("androidtv_remote");
  });

  it("falls back by domain when the registry has no entry", () => {
    expect(detectPlatform(undefined, "remote.x")).toBe("androidtv_remote");
    expect(detectPlatform(undefined, "media_player.x")).toBe("webostv");
  });

  it("finds the TV's own media player, not another integration's", () => {
    const { hass } = setup();
    expect(findTvMediaPlayer(hass, SAMSUNG)).toBe("media_player.samsung");
    expect(findTvMediaPlayer(hass, LG)).toBe(LG);
  });

  it("hides text input only on Samsung", () => {
    expect(isItemSupported("samsungtv", "keyboard")).toBe(false);
    expect(isItemSupported("webostv", "keyboard")).toBe(true);
  });
});

describe("HaService on Samsung and LG", () => {
  it("translates keys, dropping hold_secs", () => {
    const { hass, callService } = setup();
    new HaService(hass, SAMSUNG).sendCommand(KEYCODE.BACK, 0.5);
    expect(callService).toHaveBeenLastCalledWith(
      "remote", "send_command", { command: "KEY_RETURN" }, { entity_id: SAMSUNG }
    );
    new HaService(hass, LG).sendCommand(KEYCODE.DPAD_CENTER, 0.5);
    expect(callService).toHaveBeenLastCalledWith(
      "webostv", "button", { button: "ENTER" }, { entity_id: LG }
    );
  });

  // Every key the card can send must reach the TV as something.
  it.each([SAMSUNG, LG])("handles every button on the card for %s", (id) => {
    const keys = [
      "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT", "DPAD_CENTER", "BACK", "HOME", "POWER",
      "VOLUME_UP", "VOLUME_DOWN", "VOLUME_MUTE", "MEDIA_REWIND", "MEDIA_PLAY_PAUSE",
      "MEDIA_FAST_FORWARD",
    ];
    for (const key of keys) {
      const { hass, callService } = setup();
      new HaService(hass, id).sendCommand(key);
      expect(callService, key).toHaveBeenCalledTimes(1);
    }
  });

  it.each([
    ["on", "turn_off"],
    ["playing", "turn_off"],
    ["off", "turn_on"],
  ])("power while %s calls %s", (state, service) => {
    const { hass, callService } = setup([], state);
    new HaService(hass, LG).sendCommand(KEYCODE.POWER);
    expect(callService).toHaveBeenCalledWith("media_player", service, {}, { entity_id: LG });
    new HaService(hass, SAMSUNG).sendCommand(KEYCODE.POWER);
    expect(callService).toHaveBeenLastCalledWith("remote", service, {}, { entity_id: SAMSUNG });
  });

  it("types text through webOS's IME service", () => {
    const { hass, callService } = setup();
    new HaService(hass, LG).sendText("hello");
    expect(callService).toHaveBeenCalledWith(
      "webostv",
      "command",
      { command: "com.webos.service.ime/insertText", payload: { text: "hello", replace: 0 } },
      { entity_id: LG }
    );
  });

  it("launches a listed app as a source, matching an Android shortcut by name", () => {
    const { hass, callService } = setup(["Netflix", "HDMI 1"]);
    new HaService(hass, LG).launchShortcut(app("Netflix", "com.netflix.ninja"));
    expect(callService).toHaveBeenCalledWith(
      "media_player", "select_source", { source: "Netflix" }, { entity_id: LG }
    );
  });

  it("launches an unlisted app by id", () => {
    const { hass, callService } = setup();
    new HaService(hass, SAMSUNG).launchShortcut(app("YouTube", "111299001912"));
    expect(callService).toHaveBeenLastCalledWith(
      "media_player",
      "play_media",
      { media_content_id: "111299001912", media_content_type: "app" },
      { entity_id: "media_player.samsung" }
    );
    new HaService(hass, LG).launchShortcut(app("Custom", "com.example.app"));
    expect(callService).toHaveBeenLastCalledWith(
      "webostv",
      "command",
      { command: "system.launcher/launch", payload: { id: "com.example.app" } },
      { entity_id: LG }
    );
  });
});

describe("app catalogs", () => {
  it("adds the built-in Samsung apps when the TV only reports inputs", () => {
    const names = defaultAppsFor(setup().hass, SAMSUNG).map((a) => a.name);
    expect(names.slice(0, 2)).toEqual(["TV", "HDMI"]);
    expect(names).toContain("YouTube");
  });

  it("uses the TV's own list when it reports apps, with stable ids", () => {
    const apps = defaultAppsFor(setup(["TV", "HDMI", "Netflix", "Foo"]).hass, SAMSUNG);
    expect(apps.map((a) => a.package)).toEqual(["TV", "HDMI", "3201907018807", "Foo"]);
  });

  it("applies the card-wide Android app list only to Android boxes", () => {
    const { hass } = setup(["HDMI 1"]);
    const apps = [app("Custom", "com.custom")];
    const config = { type: "x", apps };
    const box = (remote_entity: string) => ({ id: "x", name: "x", remote_entity });
    expect(configuredAppsFor(hass, config, box(ANDROID))).toBe(apps);
    expect(configuredAppsFor(hass, { type: "x" }, box(ANDROID))).toBe(DEFAULT_APPS);
    expect(configuredAppsFor(hass, config, box(LG)).map((a) => a.name)).toEqual(["HDMI 1"]);
  });
});
