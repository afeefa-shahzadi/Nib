export async function register() {
  if (process.env.NODE_ENV !== "production") return
  const { checkEnv } = await import("@/lib/env-check")
  for (const line of checkEnv()) console.warn("[env] " + line)
}
