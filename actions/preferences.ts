"use server"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { cleanTopics } from "@/lib/topics"
import { UserError } from "@/lib/user-error"

async function me() {
  const { data } = await (await createClient()).auth.getUser()
  return data?.user?.id ?? null
}

export async function getReaderPreferences(): Promise<{ topics: string[]; weeklyDigest: boolean }> {
  const userId = await me()
  if (!userId) return { topics: [], weeklyDigest: false }
  const db = await createAdminClient()
  const { data } = await db.from("reader_preferences").select("topics, weekly_digest").eq("user_id", userId).maybeSingle()
  return { topics: data?.topics ?? [], weeklyDigest: data?.weekly_digest ?? false }
}

export async function setReaderPreferences(prefs: { topics?: string[]; weeklyDigest?: boolean }) {
  const userId = await me()
  if (!userId) throw new UserError("Sign in first.")
  const row = {
    user_id: userId,
    updated_at: new Date().toISOString(),
    ...(prefs.topics !== undefined ? { topics: cleanTopics(prefs.topics) } : {}),
    ...(typeof prefs.weeklyDigest === "boolean" ? { weekly_digest: prefs.weeklyDigest } : {}),
  }
  const { error } = await (await createAdminClient()).from("reader_preferences").upsert(row, { onConflict: "user_id" })
  if (error) {
    console.error("[preferences]", error)
    throw new UserError("Couldn't save. Try again.")
  }
  return { ok: true }
}
