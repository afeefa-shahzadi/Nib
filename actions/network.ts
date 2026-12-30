/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"

import { createAdminClient, createClient } from "@/lib/supabase/server"
import { insertNotifications } from "@/lib/activity-notifications"
import { UserError } from "@/lib/user-error"

const NOTE_MAX = 280
const note = (b: unknown) => (typeof b === "string" ? b.trim().slice(0, NOTE_MAX) : "") || null

async function me() {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser()
  if (!user) throw new UserError("Sign in to recommend writers.")
  return user.id
}

export async function addRecommendation(_args: { data?: any } = {}) {
  const { recommendedId, blurb } = (_args.data ?? {}) as { recommendedId: string; blurb?: string }
  const userId = await me()
  if (userId === recommendedId) throw new UserError("You can't recommend yourself.")
  const supabase = await createAdminClient()

  const { data: target } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", recommendedId)
    .maybeSingle()
  if (!target) throw new UserError("We couldn't find that writer.")

  const { error } = await supabase.from("recommendations").insert({
    recommender_id: userId,
    recommended_id: recommendedId,
    blurb: note(blurb),
  })
  if (error) {
    if (error.code === "23505") throw new UserError("You already recommend this writer.")
    console.error("[server]", error)
    throw new UserError("Request failed. Please try again.")
  }
  // Once per endorsement: a repeat is refused above, so this never repeats.
  await insertNotifications(supabase, [
    { user_id: recommendedId, type: "recommended", payload: { sender_id: userId } },
  ]).catch((e) => console.error("[server]", e))
  return { success: true }
}

export async function updateRecommendationNote(_args: { data?: any } = {}) {
  const { recommendedId, blurb } = (_args.data ?? {}) as { recommendedId: string; blurb?: string }
  const userId = await me()
  const supabase = await createAdminClient()
  const { error } = await supabase
    .from("recommendations")
    .update({ blurb: note(blurb) })
    .eq("recommender_id", userId)
    .eq("recommended_id", recommendedId)
  if (error) {
    console.error("[server]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return { success: true }
}

export async function removeRecommendation(_args: { data?: any } = {}) {
  const { recommendedId } = (_args.data ?? {}) as { recommendedId: string }
  const userId = await me()
  const supabase = await createAdminClient()
  const { error } = await supabase
    .from("recommendations")
    .delete()
    .match({ recommender_id: userId, recommended_id: recommendedId })
  if (error) {
    console.error("[server]", error)
    throw new UserError("Request failed. Please try again.")
  }
  return { success: true }
}

export async function getMyRecommendations() {
  const supabase = await createAdminClient()
  const {
    data: { user },
  } = await (await createClient()).auth.getUser()
  if (!user) throw new UserError("Unauthorized")

  const { data } = await supabase
    .from("recommendations")
    .select(
      `
      id, blurb, created_at,
      profiles:recommended_id(id, display_name, handle, avatar_url, bio)
    `
    )
    .eq("recommender_id", user.id)
    .order("created_at", { ascending: false })

  return data || []
}

export async function getProfileRecommendations(handle: string) {
  const supabase = await createAdminClient()

  // Get user ID from handle
  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("handle", handle)
    .single()

  if (!profile) return []

  const { data } = await supabase
    .from("recommendations")
    .select(
      `
      id, blurb, created_at,
      profiles:recommended_id(id, display_name, handle, avatar_url, bio)
    `
    )
    .eq("recommender_id", profile.id)
    .order("created_at", { ascending: false })

  return data || []
}
