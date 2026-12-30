/** The reader's clap count once the server's count arrives, keeping taps made while it loaded. */
export function mergeClaps({ server, shown, saved, cleared, max }: { server: number; shown: number; saved: number; cleared: boolean; max: number }) {
  return Math.max(0, Math.min(max, (cleared ? 0 : server) + shown - saved))
}
