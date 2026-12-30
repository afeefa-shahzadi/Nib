export const AUTOSAVE_MS = 3000
/** Someone who never pauses still gets saved this often. */
export const AUTOSAVE_MAX_MS = 10_000

/** How long to wait before saving, given when the oldest unsaved edit was made. */
export function autosaveDelay(dirtySince: number, now: number): number {
  return Math.min(AUTOSAVE_MS, Math.max(0, dirtySince + AUTOSAVE_MAX_MS - now))
}

// Serializes block autosaves and fences them around a version restore.
// A save queued before the restore holds the pre-restore blocks; posting it
// after the restore would prune every restored row. beginRestore() waits for
// the save already in flight, drops anything still queued (generation bump),
// and pauses new saves until endRestore().
export function createSaveQueue() {
  let chain: Promise<void> = Promise.resolve()
  let gen = 0
  let paused = false
  return {
    get paused() {
      return paused
    },
    enqueue(run: () => Promise<void>): Promise<void> {
      const mine = gen
      chain = chain
        .then(() => (mine === gen && !paused ? run() : undefined))
        .catch(() => {})
      return chain
    },
    async beginRestore() {
      paused = true
      gen++
      await chain
    },
    endRestore() {
      paused = false
    },
    /** Resolves once every save queued so far has settled. */
    idle(): Promise<void> {
      return chain
    },
  }
}

export type SaveStatus = { label: string; tone: "busy" | "ok" | "warn" | "error" }

/** What the header says about saving. Never claims a save that didn't reach the server. */
export function saveStatus(s: { saving: boolean; offline: boolean; failed: boolean; savedAgo: string }): SaveStatus {
  if (s.saving) return { label: "Saving…", tone: "busy" }
  if (s.offline) return { label: "Offline · changes kept here until you reconnect", tone: "warn" }
  if (s.failed) return { label: "Couldn't save", tone: "error" }
  if (s.savedAgo === "—") return { label: "No changes yet", tone: "ok" }
  return { label: `Saved · ${s.savedAgo}`, tone: "ok" }
}
