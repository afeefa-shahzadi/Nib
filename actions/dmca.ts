"use server"

import { createServiceRoleClient } from "@/lib/supabase/server"
import { checkRateLimit } from "@/lib/rate-limit.server"
import { validateNotice, type NoticeInput } from "@/lib/dmca/validate"

// Public: a rightsholder (usually not a signed-in user) files a copyright notice
// or an India grievance. This NEVER disables content — it queues for an admin.
// ponytail: rate-limited by complainant email only (no request IP in a server
// action); honeypot + admin-gated disable cover the rest. Add IP limiting via a
// route handler only if email-rotation flooding becomes real.
export async function fileDmcaNotice(input: NoticeInput & { website?: string }) {
  // Honeypot: a hidden field real users never fill. Pretend success for bots.
  if (input.website && input.website.trim()) return { success: true, reference: null }

  const v = validateNotice(input)
  if (!v.ok) return { success: false, errors: v.errors }

  const email = input.complainant_email.trim().toLowerCase()
  const rl = await checkRateLimit("dmca_notice", email, 5, 86400)
  if (!rl.ok) return { success: false, error: "Too many notices filed. Please try again later." }

  const svc = await createServiceRoleClient()
  const { data, error } = await svc
    .from("dmca_notices")
    .insert({
      notice_type: input.notice_type,
      target_content_object_id: input.target_content_object_id,
      complainant_name: input.complainant_name.trim(),
      complainant_email: email,
      complainant_address: input.complainant_address.trim(),
      complainant_role: input.complainant_role,
      work_identification: input.work_identification.trim(),
      infringing_urls: input.infringing_urls.map((u) => u.trim()).filter(Boolean),
      good_faith_statement: input.good_faith_statement,
      accuracy_statement: input.accuracy_statement,
      signature: input.signature.trim(),
      status: "received",
    })
    .select("id")
    .single()

  if (error) {
    console.error("[server] fileDmcaNotice failed:", error)
    return { success: false, error: "Could not file your notice. Please try again." }
  }
  return { success: true, reference: data.id as string }
}
