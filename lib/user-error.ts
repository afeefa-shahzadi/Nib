// Production builds replace the message of anything a server action throws, but pass an error's own
// `digest` through untouched. UserError puts its text there; errorText() reads it back.
// Only for text written for people: never pass a provider, database or config message.
const PREFIX = "NIB_MESSAGE;"

export class UserError extends Error {
  digest: string
  constructor(message: string) {
    super(message)
    this.digest = PREFIX + message
  }
}

const digestOf = (e: unknown) => {
  const d = (e as { digest?: unknown } | null | undefined)?.digest
  return typeof d === "string" ? d : ""
}

export const isUserError = (e: unknown) => digestOf(e).startsWith(PREFIX)

export function errorText(e: unknown, fallback = "Something went wrong. Please try again."): string {
  const digest = digestOf(e)
  // A digest without the prefix is a masked server error, so its message is no use to anyone.
  const text = isUserError(e) ? digest.slice(PREFIX.length) : digest ? "" : (e as Error | undefined)?.message
  // What Chrome, Safari and Firefox say when the connection drops.
  if (!digest && text && /^(Failed to fetch|Load failed|NetworkError\b.*|network error)\.?$/i.test(text))
    return "Couldn't reach Nib. Check your connection and try again."
  if (text === "Unauthorized" || text === "Not authorized") return "You can't do that. You may need to sign in again."
  return text || fallback
}
