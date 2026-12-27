import { LitElement, html, css } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { HomeAssistant } from "custom-card-helpers";
import { HaService } from "../lib/ha-service";
import type { SoundbarSettings, UiSettingsOverride } from "../types";
import { saveUiSettings, clearUiSettings } from "../lib/ui-settings-storage";
import { clearOverride } from "../lib/app-shortcuts-storage";
import { debounce } from "../lib/debounce";
import { dialogSectionStyles } from "../lib/shared-styles";
import { AUTOSAVE_DEBOUNCE_MS, DEFAULT_TRACKPAD_SENSITIVITY_PX } from "../const";
import { CARD_THEMES, type CardThemeId } from "../lib/card-themes";

// Lets the user tune scroll speed and jump into the card's layout edit mode
// straight from the live dashboard, without entering dashboard edit mode.
// Slider edits apply live and auto-save (debounced) to the user's HA
// account — no explicit Save step. Mirrors orbit-app-picker-dialog's shape.
@customElement("orbit-settings-dialog")
export class OrbitSettingsDialog extends LitElement {
  @property({ attribute: false }) hass!: HomeAssistant;
  @property({ type: Boolean }) open = false;
  @property({ attribute: false }) remoteEntity!: string;
  @property({ type: Number }) sensitivity = DEFAULT_TRACKPAD_SENSITIVITY_PX;
  @property() theme: CardThemeId = "default";
  @property({ attribute: false }) baseSettings: UiSettingsOverride | null = null;
  @property({ attribute: false }) soundbar: SoundbarSettings | null = null;

  @state() private _draftSensitivity = DEFAULT_TRACKPAD_SENSITIVITY_PX;
  @state() private _draftTheme: CardThemeId = "default";
  @state() private _draftSoundbar: SoundbarSettings | null = null;
  @state() private _saving = false;
  @state() private _error: string | null = null;

  private _debouncedSave = debounce(() => {
    void this._commitSave();
  }, AUTOSAVE_DEBOUNCE_MS);

  protected updated(changed: Map<string, unknown>): void {
    // Only re-seed on the closed->open transition, so an in-flight prop
    // update while the dialog is open doesn't clobber unsaved edits.
    if (changed.has("open") && this.open) {
      this._draftSensitivity = this.sensitivity;
      this._draftTheme = this.theme;
      this._draftSoundbar = this.soundbar;
      this._saving = false;
      this._error = null;
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._debouncedSave.cancel();
  }

  private _notifyChanged(): void {
    this.dispatchEvent(
      new CustomEvent("settings-changed", {
        detail: { settings: { sensitivity: this._draftSensitivity } },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _notifyThemeChanged(): void {
    this.dispatchEvent(
      new CustomEvent("settings-changed", {
        detail: { settings: { theme: this._draftTheme } },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _notifySoundbarChanged(): void {
    this.dispatchEvent(
      new CustomEvent("settings-changed", {
        detail: { settings: { soundbar: this._draftSoundbar ?? undefined } },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _soundbarSources(): string[] {
    const entity = this._draftSoundbar?.entity;
    const list = entity ? this.hass.states[entity]?.attributes?.source_list : undefined;
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === "string") : [];
  }

  private _updateSoundbar(patch: Partial<SoundbarSettings>): void {
    const current = this._draftSoundbar ?? { entity: "", source: "" };
    const next = { ...current, ...patch };
    // A different sound bar has a different source list, so a stale source
    // would silently fail to match anything.
    if (patch.entity !== undefined && patch.entity !== current.entity) next.source = "";
    this._draftSoundbar = next.entity ? next : null;
    this._notifySoundbarChanged();
    this._debouncedSave();
  }

  private _sendSoundbarSource = (): void => {
    const sb = this._draftSoundbar;
    if (!sb?.entity || !sb.source) return;
    new HaService(this.hass, this.remoteEntity).selectSource(sb.entity, sb.source);
  };

  private _close = (): void => {
    this._debouncedSave.flush();
    this.dispatchEvent(new CustomEvent("settings-closed", { bubbles: true, composed: true }));
  };

  private async _commitSave(): Promise<void> {
    this._saving = true;
    this._error = null;
    const next: UiSettingsOverride = {
      ...this.baseSettings,
      sensitivity: this._draftSensitivity,
      theme: this._draftTheme,
    };
    if (this._draftSoundbar?.entity) next.soundbar = this._draftSoundbar;
    else delete next.soundbar;
    const ok = await saveUiSettings(this.hass, this.remoteEntity, next);
    this._saving = false;
    if (!ok) {
      this._error = "Couldn't save settings — check your connection and try again.";
    }
  }

  private _reset = async (): Promise<void> => {
    this._debouncedSave.cancel();
    this._draftSensitivity = DEFAULT_TRACKPAD_SENSITIVITY_PX;
    this._draftTheme = "default";
    this._draftSoundbar = null;
    this._notifySoundbarChanged();
    this._notifyChanged();
    this._notifyThemeChanged();
    this._saving = true;
    this._error = null;
    const ok = await clearUiSettings(this.hass, this.remoteEntity);
    this._saving = false;
    if (!ok) {
      this._error = "Couldn't reset settings — check your connection and try again.";
    }
  };

  private _openAppPicker = (): void => {
    this.dispatchEvent(new CustomEvent("open-app-picker", { bubbles: true, composed: true }));
    this._close();
  };

  // Separate from _reset() (display settings) so one click never resets
  // more than the user asked for — app shortcuts and trackpad/D-pad sizing
  // are independent customizations with independent reset actions.
  private _resetApps = async (): Promise<void> => {
    this.dispatchEvent(new CustomEvent("apps-reset", { bubbles: true, composed: true }));
    this._saving = true;
    this._error = null;
    const ok = await clearOverride(this.hass, this.remoteEntity);
    this._saving = false;
    if (!ok) {
      this._error = "Couldn't reset app shortcuts — check your connection and try again.";
    }
  };

  // Hands off to orbit-remote-card.ts, which closes this dialog and jumps
  // back to the main card view in the wiggle/drag-and-drop edit mode.
  private _editLayout = (): void => {
    this._debouncedSave.flush();
    this.dispatchEvent(new CustomEvent("edit-layout-requested", { bubbles: true, composed: true }));
    this.dispatchEvent(new CustomEvent("settings-closed", { bubbles: true, composed: true }));
  };

  private _sensitivityChanged = (e: Event): void => {
    this._draftSensitivity = Number((e.target as HTMLInputElement).value);
    this._notifyChanged();
    this._debouncedSave();
  };

  private _themeChanged = (theme: CardThemeId): void => {
    this._draftTheme = theme;
    this._notifyThemeChanged();
    this._debouncedSave();
  };

  render() {
    if (!this.open) return html``;

    return html`
      <ha-dialog open .heading=${"Settings"} @closed=${this._close}>
        <div class="content">
          <div class="section">
            <div class="section-title">Layout</div>
            <div class="button-row">
              <mwc-button @click=${this._editLayout}>Resize &amp; reorder buttons…</mwc-button>
            </div>
            <p class="hint">Drag to reorder, drag a corner to resize. Nothing can overlap.</p>
          </div>

          <div class="section">
            <div class="section-title">Theme</div>
            <div class="swatch-row">
              <button
                type="button"
                class="swatch"
                aria-label="Default"
                aria-pressed=${this._draftTheme === "default"}
                title="Default"
                @click=${() => this._themeChanged("default")}
              ></button>
              ${CARD_THEMES.map(
                (t) => html`
                  <button
                    type="button"
                    class="swatch"
                    aria-label=${t.name}
                    aria-pressed=${this._draftTheme === t.id}
                    title=${t.name}
                    style="--sw-bg:${t.bg};--sw-accent:${t.accent}"
                    @click=${() => this._themeChanged(t.id)}
                  ></button>
                `
              )}
            </div>
            <p class="hint">
              ${CARD_THEMES.find((t) => t.id === this._draftTheme)?.name ?? "Default (matches your Home Assistant theme)"}
            </p>
          </div>

          <div class="section">
            <div class="section-title">Scroll speed</div>
            <div class="slider-row">
              <input
                type="range"
                min="3"
                max="24"
                step="1"
                .value=${String(this._draftSensitivity)}
                @input=${this._sensitivityChanged}
              />
              <span class="slider-value">${this._draftSensitivity}px</span>
            </div>
            <p class="hint">Lower = faster/more sensitive. Higher = slower/more precise.</p>
          </div>

          <div class="section">
            <div class="section-title">App shortcuts</div>
            <div class="button-row">
              <mwc-button @click=${this._openAppPicker}>Customize…</mwc-button>
              <mwc-button @click=${this._resetApps}>Reset to default</mwc-button>
            </div>
          </div>

          <div class="section">
            <div class="section-title">Sound bar</div>
            <ha-entity-picker
              .hass=${this.hass}
              .value=${this._draftSoundbar?.entity ?? ""}
              .includeDomains=${["media_player"]}
              allow-custom-entity
              @value-changed=${(e: CustomEvent<{ value: string }>) =>
                this._updateSoundbar({ entity: e.detail.value ?? "" })}
            ></ha-entity-picker>
            ${this._draftSoundbar?.entity
              ? html`
                  <div class="slider-row">
                    <select
                      class="source-select"
                      @change=${(e: Event) =>
                        this._updateSoundbar({ source: (e.target as HTMLSelectElement).value })}
                    >
                      <option value="" ?selected=${!this._draftSoundbar.source}>Choose input…</option>
                      ${this._soundbarSources().map(
                        (s) =>
                          html`<option value=${s} ?selected=${s === this._draftSoundbar?.source}>${s}</option>`
                      )}
                    </select>
                    <mwc-button
                      ?disabled=${!this._draftSoundbar.source}
                      @click=${this._sendSoundbarSource}
                      >Send now</mwc-button
                    >
                  </div>
                  <label class="toggle-row">
                    <input
                      type="checkbox"
                      .checked=${this._draftSoundbar.autoSwitch === true}
                      @change=${(e: Event) =>
                        this._updateSoundbar({ autoSwitch: (e.target as HTMLInputElement).checked })}
                    />
                    Re-select this input when the box turns on
                  </label>
                `
              : ""}
            <p class="hint">
              Sent through the sound bar's own Home Assistant integration (e.g. SmartThings or
              Samsung), not HDMI-CEC. Auto-switch only runs while a dashboard with this card is open.
            </p>
          </div>

          <div class="status">
            <p class="hint">${this._saving ? "Saving…" : "Synced to your Home Assistant account."}</p>
            ${this._error ? html`<p class="hint error">${this._error}</p>` : ""}
          </div>
        </div>
        <mwc-button slot="secondaryAction" @click=${this._reset}>Reset display settings</mwc-button>
        <mwc-button slot="primaryAction" @click=${this._close}>Close</mwc-button>
      </ha-dialog>
    `;
  }

  static styles = [
    dialogSectionStyles,
    css`
      .content {
        display: flex;
        flex-direction: column;
        gap: 20px;
        min-width: 280px;
      }
      .swatch-row {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }
      .swatch {
        all: unset;
        box-sizing: border-box;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        cursor: pointer;
        background: linear-gradient(135deg, var(--sw-bg, var(--card-background-color)) 50%, var(--sw-accent, var(--divider-color)) 50%);
        border: 1px solid var(--divider-color);
        -webkit-tap-highlight-color: transparent;
      }
      .swatch[aria-pressed="true"] {
        box-shadow: 0 0 0 2px var(--card-background-color), 0 0 0 4px var(--primary-color);
      }
      .slider-row {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .slider-row input[type="range"] {
        flex: 1;
      }
      .slider-value {
        min-width: 3.5em;
        text-align: right;
        color: var(--secondary-text-color);
      }
      .source-select {
        flex: 1;
        min-width: 0;
        padding: 8px;
        border-radius: 8px;
        border: 1px solid var(--divider-color);
        background: var(--card-background-color);
        color: var(--primary-text-color);
      }
      .toggle-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .button-row {
        display: flex;
        gap: 8px;
      }
      .button-row mwc-button {
        background: var(--secondary-background-color, rgba(0, 0, 0, 0.06));
        border-radius: 8px;
      }
      .status {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding-top: 12px;
        border-top: 1px solid var(--divider-color);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "orbit-settings-dialog": OrbitSettingsDialog;
  }
}
