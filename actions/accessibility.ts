"use server"
import { createAdminClient } from "@/lib/supabase/server"
import { generateText } from "ai"
import { createMistral } from "@ai-sdk/mistral"

export async function verifyDisabilityDocuments(args: {
  documentUrl: string
  photoUrl: string
  type: "visual" | "cognitive" | "hearing" | "motor"
}) {
  const supabaseAdmin = await createAdminClient()
  const {
    data: { user },
  } = await supabaseAdmin.auth.getUser()

  if (!user) throw new Error("Unauthorized")

  // Use Mistral's pixtral model for vision
  const aiModel = createMistral({ apiKey: process.env.MISTRAL_API_KEY })("pixtral-large-latest")

  try {
    const { text } = await generateText({
      model: aiModel,
      system: `You are an AI document verification assistant.
Your job is to verify whether the provided documents prove that the user has a ${args.type} impairment.
The user provides an original document (medical certificate, accessible parking permit, etc.) and a full picture of themselves.
Evaluate the documents.
Return ONLY a JSON object with two keys: "valid" (boolean) and "reason" (string explaining why). Do not include markdown formatting.`,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: `Verify these documents for ${args.type} impairment:` },
            { type: "image", image: args.documentUrl },
            { type: "image", image: args.photoUrl },
          ],
        },
      ],
    })

    const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/g, "").trim()
    const result = JSON.parse(cleaned)

    if (result.valid) {
      const fieldName = `disability_${args.type}`
      await supabaseAdmin.from("profiles").update({
        [fieldName]: true
      }).eq("id", user.id)
    }

    return { success: true, valid: result.valid, reason: result.reason }
  } catch (error) {
    console.error("[server] AI Verification Error:", error)
    return { success: false, error: "Failed to process verification." }
  }
}

async function getMyDisabilityFlags() {
  const supabaseAdmin = await createAdminClient()
  const { data: _auth } = await supabaseAdmin.auth.getUser()
  if (!_auth?.user) return null

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("plan, disability_visual, disability_cognitive, disability_hearing, disability_motor")
    .eq("id", _auth.user.id)
    .maybeSingle()

  return profile
}

export async function canUsePremiumVoice() {
  const flags = await getMyDisabilityFlags()
  if (!flags) return false
  return flags.plan === "studio" || flags.plan === "org" || flags.disability_visual === true
}

export async function canUseAISummary() {
  const flags = await getMyDisabilityFlags()
  if (!flags) return false
  return flags.plan === "studio" || flags.plan === "org" || flags.disability_cognitive === true
}

export async function canUseFreeTranscription() {
  const flags = await getMyDisabilityFlags()
  if (!flags) return false
  return flags.plan === "studio" || flags.plan === "org" || flags.disability_hearing === true
}

export async function canUseFreeDictation() {
  const flags = await getMyDisabilityFlags()
  if (!flags) return false
  return flags.plan === "studio" || flags.plan === "org" || flags.disability_motor === true
}

export async function generateTranscript(audioUrl: string) {
  void audioUrl // Stub parameter for Video/Audio transcription logic
  const hasAccess = await canUseFreeTranscription()
  if (!hasAccess) throw new Error("Requires Premium plan or Hearing Impairment verification.")
  
  // In a real implementation, this would send audioUrl to an STT API (e.g. Whisper)
  return { text: "[Transcript generated successfully. This is a stubbed response.]" }
}
