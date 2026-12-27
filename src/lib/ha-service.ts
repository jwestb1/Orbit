import type { HomeAssistant } from "custom-card-helpers";
import { KEYCODE, type KeyCode } from "../const";
import type { AppShortcut, RemoteDirection } from "../types";
import { resolveLaunchTarget } from "./app-launch-target";
import {
  SAMSUNG_KEYS,
  WEBOS_BUTTONS,
  detectPlatform,
  findTvMediaPlayer,
  isPoweredOn,
} from "./device-platform";
import { matchSource, sourceList } from "./tv-apps";

// Where diagnostic entries land when a card/box has diagnostic logging
// enabled — Settings > System > Logs. "sent"/"accepted"/"REJECTED" describe
// Home Assistant's own handling of the service call, not the set-top box:
// the Android TV Remote Protocol has no per-command device acknowledgement,
// so this is the ceiling of what we can honestly report.
const DIAGNOSTIC_LOGGER = "custom_components.orbit_card";

// Thin wrapper around hass.callService — keeps each integration's
// service/entity contract (spec §3.3 for androidtv_remote) in one place. The
// rest of the card only speaks Android key codes; they're translated here for
// Samsung and LG TVs.
export class HaService {
  constructor(
    private hass: HomeAssistant,
    private remoteEntity: string,
    private diagnostics?: boolean
  ) {}

  private _log(level: "debug" | "warning", message: string): void {
    if (!this.diagnostics) return;
    // Best-effort: a broken system_log call must never affect the remote.
    void this.hass
      .callService("system_log", "write", { message, level, logger: DIAGNOSTIC_LOGGER })
      .catch(() => {});
  }

  // Foreground app on the box at the moment of the call — read straight off
  // the remote entity's state, so it's always what HA last saw, not a fresh
  // round-trip. Only populated when the androidtv_remote integration has
  // "Enable IME" turned on; otherwise this is "unknown".
  private _currentActivity(): string {
    const activity = this.hass.states?.[this.remoteEntity]?.attributes?.current_activity;
    return typeof activity === "string" && activity ? activity : "unknown";
  }

  private _callService(
    domain: string,
    service: string,
    data: Record<string, unknown>,
    entityId: string
  ): void {
    const label = `${domain}.${service}(${JSON.stringify(data)}) on ${entityId} [current_activity: ${this._currentActivity()}]`;
    this._log("debug", `Orbit sent ${label}`);
    Promise.resolve(this.hass.callService(domain, service, data, { entity_id: entityId }))
      .then(() => this._log("debug", `Home Assistant accepted ${label}`))
      .catch((err: unknown) => {
        const detail = err instanceof Error ? err.message : String(err);
        this._log("warning", `Home Assistant REJECTED ${label}: ${detail}`);
      });
  }

  // `holdSecs` only means something to androidtv_remote; on Samsung/LG a long
  // press is sent as an ordinary one.
  sendCommand(command: string, holdSecs?: number, numRepeats?: number): void {
    const platform = detectPlatform(this.hass, this.remoteEntity);
    if (platform !== "androidtv_remote") {
      this._sendTvKey(platform, command as KeyCode);
      return;
    }
    const data: Record<string, unknown> = { command };
    if (holdSecs !== undefined) data.hold_secs = holdSecs;
    if (numRepeats !== undefined) data.num_repeats = numRepeats;
    this._callService("remote", "send_command", data, this.remoteEntity);
  }

  sendKey(command: string, direction: RemoteDirection = "SHORT"): void {
    if (direction === "START_LONG") {
      this.sendCommand(command, 0.5);
    } else {
      this.sendCommand(command);
    }
  }

  private _sendTvKey(platform: "samsungtv" | "webostv", command: KeyCode): void {
    if (command === KEYCODE.POWER) {
      // Neither integration has a power toggle that also works while the TV
      // is off; turn_on goes through whatever wake method HA has set up.
      const on = isPoweredOn(this.hass.states?.[this.remoteEntity]?.state);
      this._callService(
        this.remoteEntity.split(".")[0],
        on ? "turn_off" : "turn_on",
        {},
        this.remoteEntity
      );
      return;
    }
    if (command === KEYCODE.MEDIA_PLAY_PAUSE) {
      // No toggle key on either brand; the media_player tracks the state.
      const player = findTvMediaPlayer(this.hass, this.remoteEntity);
      if (player) this._callService("media_player", "media_play_pause", {}, player);
      return;
    }
    if (platform === "samsungtv") {
      const key = SAMSUNG_KEYS[command];
      if (key) this._callService("remote", "send_command", { command: key }, this.remoteEntity);
      return;
    }
    const button = WEBOS_BUTTONS[command];
    if (button) this._callService("webostv", "button", { button }, this.remoteEntity);
  }

  sendText(text: string): void {
    if (detectPlatform(this.hass, this.remoteEntity) === "webostv") {
      this._callService(
        "webostv",
        "command",
        { command: "com.webos.service.ime/insertText", payload: { text, replace: 0 } },
        this.remoteEntity
      );
      return;
    }
    this.sendCommand(`text:${text}`);
  }

  launchShortcut(app: AppShortcut): void {
    const platform = detectPlatform(this.hass, this.remoteEntity);
    if (platform === "androidtv_remote") {
      this.launchApp(resolveLaunchTarget(app));
      return;
    }
    const player = findTvMediaPlayer(this.hass, this.remoteEntity);
    if (!player) return;
    const source = matchSource(app, sourceList(this.hass, player));
    if (source) {
      this.selectSource(player, source);
    } else if (platform === "samsungtv") {
      this.playMedia(player, app.package, "app");
    } else {
      this._callService(
        "webostv",
        "command",
        { command: "system.launcher/launch", payload: { id: app.package } },
        player
      );
    }
  }

  launchApp(packageId: string): void {
    this._callService("remote", "turn_on", { activity: packageId }, this.remoteEntity);
  }

  selectSource(mediaPlayerEntity: string, source: string): void {
    this._callService("media_player", "select_source", { source }, mediaPlayerEntity);
  }

  playMedia(mediaPlayerEntity: string, contentId: string, contentType: string): void {
    this._callService(
      "media_player",
      "play_media",
      { media_content_id: contentId, media_content_type: contentType },
      mediaPlayerEntity
    );
  }
}
