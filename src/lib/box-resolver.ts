import type { AppShortcut, BoxConfig, OrbitRemoteCardConfig } from "../types";
import type { OrbitBox } from "./orbit-backend";

export interface ResolvedBox {
  id: string;
  name: string;
  remote_entity: string;
  media_player_entity?: string;
  apps?: AppShortcut[];
}

function toResolvedBox(box: BoxConfig): ResolvedBox {
  return {
    id: box.id ?? box.remote_entity,
    name: box.name ?? box.remote_entity,
    remote_entity: box.remote_entity,
    media_player_entity: box.media_player_entity,
    apps: box.apps,
  };
}

// Normalizes both card-config shapes (single box vs. switcher `boxes[]`)
// into one list, so the rest of the card only ever deals with "a list of
// boxes" plus "which one is active" — never the two config shapes directly.
// `orbitBoxes` is only used in "orbit" mode; null means not loaded.
export function resolveBoxes(
  config: OrbitRemoteCardConfig,
  orbitBoxes: OrbitBox[] | null = null
): ResolvedBox[] {
  if (config.mode === "orbit") {
    // Identified by entity rather than Orbit's own box_id, so `default_box`
    // is writable by hand and removing then re-adding a TV changes nothing.
    return (orbitBoxes ?? []).map((box) =>
      toResolvedBox({
        name: box.name,
        remote_entity: box.remote_entity_id,
        media_player_entity: box.media_player_entity_id ?? undefined,
      })
    );
  }
  // An explicit mode wins over whatever the other shape left behind: the
  // editor keeps both, so without this a removed last box would fall back to
  // the old single-box entity, and turning the switcher off would do nothing.
  const useBoxes =
    config.mode === "switcher"
      ? !!config.boxes
      : !!config.boxes?.length && !(config.mode === "single" && config.remote_entity);
  if (config.boxes && useBoxes) {
    // Drop entries still missing a `remote_entity` — e.g. a row just added
    // in the editor before an entity has been picked yet. Treating them as
    // "not a box yet" (rather than an invalid config) lets the card fall
    // through to the placeholder below instead of hard-erroring mid-edit.
    return config.boxes.filter((box) => !!box.remote_entity).map(toResolvedBox);
  }
  if (!config.remote_entity) return [];
  return [
    {
      id: config.remote_entity,
      name: config.remote_entity,
      remote_entity: config.remote_entity,
      media_player_entity: config.media_player_entity,
      apps: config.apps,
    },
  ];
}

// Config with the box at `index` removed. `mode` is pinned to "switcher" so that
// removing the last one leaves an empty card, not the pre-switcher entity.
export function removeBoxAt(config: OrbitRemoteCardConfig, index: number): OrbitRemoteCardConfig {
  const removed = config.boxes?.[index];
  if (!removed) return config;
  const next: OrbitRemoteCardConfig = {
    ...config,
    mode: "switcher",
    boxes: config.boxes?.filter((_, i) => i !== index),
  };
  if (next.default_box === (removed.id ?? removed.remote_entity)) delete next.default_box;
  return next;
}

// Prefers `preferredId` (e.g. the current tab selection) if it still exists
// in `boxes` — so switching config out from under an open card doesn't jump
// the active tab unless the selected box was actually removed — then
// `config.default_box`, then the first box.
export function resolveActiveBox(
  boxes: ResolvedBox[],
  config: OrbitRemoteCardConfig,
  preferredId?: string
): ResolvedBox | undefined {
  if (preferredId) {
    const preferred = boxes.find((b) => b.id === preferredId);
    if (preferred) return preferred;
  }
  if (config.default_box) {
    const byDefault = boxes.find((b) => b.id === config.default_box);
    if (byDefault) return byDefault;
  }
  return boxes[0];
}
