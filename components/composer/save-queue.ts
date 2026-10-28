// Serializes block autosaves and fences them around a version restore.
// A save queued before the restore holds the pre-restore blocks; posting it
// after the restore would prune every restored row. beginRestore() waits for
// the save already in flight, drops anything still queued (generation bump),
// and pauses new saves until endRestore().
// onResume runs when the restore ends, so edits made during it get saved
// without waiting for the next keystroke.
export function createSaveQueue(onResume?: () => void) {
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
      onResume?.()
    },
    /** Resolves once every save queued so far has settled. */
    idle(): Promise<void> {
      return chain
    },
  }
}
