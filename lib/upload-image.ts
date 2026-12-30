import { supabase } from "@/lib/supabase/client"
import { UserError } from "@/lib/user-error"

/** Puts a picture in the signed-in writer's folder and returns its public address. */
export async function uploadImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new UserError("Choose a picture file.")
  if (file.size > 10 * 1024 * 1024) throw new UserError("Choose a picture under 10 MB.")
  const { data } = await supabase.auth.getUser()
  if (!data.user) throw new UserError("Sign in first.")
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"
  const path = `${data.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage.from("post-media").upload(path, file, { cacheControl: "3600", contentType: file.type })
  if (error) throw error
  return supabase.storage.from("post-media").getPublicUrl(path).data.publicUrl
}
