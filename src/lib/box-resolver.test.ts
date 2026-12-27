import { describe, expect, it } from "vitest";
import { removeBoxAt, resolveActiveBox, resolveBoxes } from "./box-resolver";
import type { OrbitRemoteCardConfig } from "../types";

function config(overrides: Partial<OrbitRemoteCardConfig> = {}): OrbitRemoteCardConfig {
  return { type: "custom:orbit-remote-card", ...overrides };
}

describe("resolveBoxes", () => {
  it("resolves a single synthetic box from the top-level fields when boxes is absent", () => {
    const boxes = resolveBoxes(
      config({ remote_entity: "remote.living_room", media_player_entity: "media_player.living_room" })
    );
    expect(boxes).toEqual([
      {
        id: "remote.living_room",
        name: "remote.living_room",
        remote_entity: "remote.living_room",
        media_player_entity: "media_player.living_room",
        apps: undefined,
      },
    ]);
  });

  it("returns an empty list when neither remote_entity nor boxes is set", () => {
    expect(resolveBoxes(config())).toEqual([]);
  });

  it("resolves each entry in boxes, defaulting id/name to remote_entity", () => {
    const boxes = resolveBoxes(
      config({
        boxes: [
          { remote_entity: "remote.living_room" },
          { id: "bedroom", name: "Bedroom", remote_entity: "remote.bedroom_box" },
        ],
      })
    );
    expect(boxes).toEqual([
      {
        id: "remote.living_room",
        name: "remote.living_room",
        remote_entity: "remote.living_room",
        media_player_entity: undefined,
        apps: undefined,
      },
      {
        id: "bedroom",
        name: "Bedroom",
        remote_entity: "remote.bedroom_box",
        media_player_entity: undefined,
        apps: undefined,
      },
    ]);
  });

  it("filters out box entries without a remote_entity yet (e.g. a row just added in the editor)", () => {
    const boxes = resolveBoxes(
      config({
        boxes: [{ remote_entity: "remote.living_room" }, { remote_entity: "" }],
      })
    );
    expect(boxes).toEqual([
      {
        id: "remote.living_room",
        name: "remote.living_room",
        remote_entity: "remote.living_room",
        media_player_entity: undefined,
        apps: undefined,
      },
    ]);
  });

  it("prefers boxes over the top-level single-box fields when both are present", () => {
    const boxes = resolveBoxes(
      config({
        remote_entity: "remote.ignored",
        boxes: [{ remote_entity: "remote.living_room" }],
      })
    );
    expect(boxes).toEqual([
      {
        id: "remote.living_room",
        name: "remote.living_room",
        remote_entity: "remote.living_room",
        media_player_entity: undefined,
        apps: undefined,
      },
    ]);
  });
});

describe("orbit mode", () => {
  const orbitBoxes = [
    { box_id: "1", name: "Den", remote_entity_id: "remote.den", media_player_entity_id: null },
    {
      box_id: "2",
      name: "Lounge",
      remote_entity_id: "media_player.lg",
      media_player_entity_id: "media_player.lg",
    },
  ];

  it("lists the integration's devices instead of the card's own", () => {
    const boxes = resolveBoxes(
      config({ mode: "orbit", remote_entity: "remote.a", boxes: [{ remote_entity: "remote.b" }] }),
      orbitBoxes
    );
    expect(boxes.map((b) => [b.id, b.name])).toEqual([
      ["remote.den", "Den"],
      ["media_player.lg", "Lounge"],
    ]);
    expect(boxes[0].media_player_entity).toBeUndefined();
  });

  it("is empty until loaded, and ignored in other modes", () => {
    expect(resolveBoxes(config({ mode: "orbit", remote_entity: "remote.a" }))).toEqual([]);
    expect(resolveBoxes(config({ remote_entity: "remote.a" }), orbitBoxes)).toHaveLength(1);
  });
});

describe("explicit mode", () => {
  it("shows only the single device when the switcher is off but boxes are kept", () => {
    const boxes = resolveBoxes(
      config({ mode: "single", remote_entity: "remote.a", boxes: [{ remote_entity: "remote.b" }] })
    );
    expect(boxes.map((b) => b.id)).toEqual(["remote.a"]);
  });
});

describe("removeBoxAt", () => {
  it("removes just that box, and a default_box pointing at it", () => {
    const next = removeBoxAt(
      config({
        boxes: [{ id: "a", remote_entity: "remote.a" }, { id: "b", remote_entity: "remote.b" }],
        default_box: "a",
      }),
      0
    );
    expect(resolveBoxes(next).map((b) => b.id)).toEqual(["b"]);
    expect(next.default_box).toBeUndefined();
  });

  it("doesn't bring back the pre-switcher entity when the last box is removed", () => {
    const next = removeBoxAt(
      config({ remote_entity: "remote.a", boxes: [{ remote_entity: "remote.a" }] }),
      0
    );
    expect(resolveBoxes(next)).toEqual([]);
  });
});

describe("resolveActiveBox", () => {
  const boxes = resolveBoxes(
    config({
      boxes: [
        { id: "living_room", remote_entity: "remote.living_room" },
        { id: "bedroom", remote_entity: "remote.bedroom" },
      ],
    })
  );

  it("returns the box matching preferredId when it exists", () => {
    expect(resolveActiveBox(boxes, config(), "bedroom")?.id).toBe("bedroom");
  });

  it("falls back to default_box when preferredId is absent or stale", () => {
    expect(resolveActiveBox(boxes, config({ default_box: "bedroom" }))?.id).toBe("bedroom");
    expect(resolveActiveBox(boxes, config({ default_box: "bedroom" }), "removed_box")?.id).toBe(
      "bedroom"
    );
  });

  it("falls back to the first box when neither preferredId nor default_box match", () => {
    expect(resolveActiveBox(boxes, config())?.id).toBe("living_room");
  });

  it("returns undefined when there are no boxes", () => {
    expect(resolveActiveBox([], config())).toBeUndefined();
  });
});
