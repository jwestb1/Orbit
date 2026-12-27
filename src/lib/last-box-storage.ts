// The device last picked in "orbit" mode. Kept in this browser rather than
// synced to the user's account, so a bedroom tablet and a phone can each stay
// on their own TV.
const KEY = "orbit-remote-card.last-box";

export function loadLastBox(): string | undefined {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveLastBox(id: string): void {
  try {
    globalThis.localStorage?.setItem(KEY, id);
  } catch {
    // Storage blocked or full: the choice just isn't remembered.
  }
}
