"use server"
import { createAdminClient } from "@/lib/supabase/server"
import { generateText, type ModelMessage } from "ai"
import { createOpenAI } from "@ai-sdk/openai"
import { createAnthropic } from "@ai-sdk/anthropic"
import { createGoogleGenerativeAI } from "@ai-sdk/google"
import { createMistral } from "@ai-sdk/mistral"
import { checkRateLimit } from "@/lib/rate-limit.server"

const DEFAULT_MODEL = "mistral-small-latest"

async function callAI(
  messages: { role: string; content: string }[],
  options?: {
    model?: string
    apiKey?: string
    provider?: string
  }
) {
  const provider = options?.provider || "mistral"
  const modelName = options?.model || ""
  const key = options?.apiKey || process.env.MISTRAL_API_KEY

  if (!key && provider !== "ollama")
    throw new Error("AI is not configured. Add an API key.")

  let aiModel

  switch (provider) {
    case "openai":
      aiModel = createOpenAI({ apiKey: key })(modelName || "gpt-4o")
      break
    case "anthropic":
      aiModel = createAnthropic({ apiKey: key })(
        modelName || "claude-3-5-sonnet-20240620"
      )
      break
    case "google":
      aiModel = createGoogleGenerativeAI({ apiKey: key })(
        modelName || "gemini-1.5-pro"
      )
      break
    case "openrouter":
      aiModel = createOpenAI({
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: key,
      })(modelName || "meta-llama/llama-3-8b-instruct")
      break
    case "ollama":
      aiModel = createOpenAI({
        baseURL: "http://localhost:11434/v1",
        apiKey: "ollama",
      })(modelName || "llama3")
      break
    case "nvidia":
      aiModel = createOpenAI({
        baseURL: "https://integrate.api.nvidia.com/v1",
        apiKey: key,
      })(modelName || "meta/llama3-70b-instruct")
      break
    case "mistral":
    default:
      aiModel = createMistral({ apiKey: key })(modelName || DEFAULT_MODEL)
      break
  }

  try {
    const { text, usage } = await generateText({
      model: aiModel,
      messages: messages as ModelMessage[],
    })

    if (typeof text !== "string") throw new Error("AI returned no content")
    return { text: text.trim(), tokens: usage.totalTokens }
  } catch (error) {
    if (error && typeof error === "object") {
      const status =
        (error as Record<string, unknown>).statusCode ||
        (error as Record<string, unknown>).status
      if (status === 429) {
        throw new Error("AI rate limit hit. Try again in a minute.")
      }
      if (status === 402) {
        throw new Error(
          "AI credits exhausted. Add credits in Settings → Workspace → Usage."
        )
      }
    }
    throw error
  }
}

type Mode = "skim" | "standard" | "expert" | "teach" | "debate"

const MODE_INSTRUCTION: Record<Mode, string> = {
  skim: "Produce a highly condensed, high-signal summary of the text in 1–2 sentences. Exclude all filler, jargon, and secondary details. Focus strictly on the primary thesis, core claim, and key takeaway to maximize scanning velocity for busy readers.",
  standard:
    "Rewrite the source content as a single, beautifully structured, and highly readable paragraph. Use plain, elegant language that minimizes cognitive load while maintaining the full essence of the message. Avoid jargon, optimize flow, and present the ideas with outstanding clarity.",
  expert:
    "Rewrite the text to elevate its analytical depth for an expert-level audience in 2–4 sentences. Utilize precise, industry-standard terminology, articulate subtle conceptual nuances, and include a concrete reference cue, historical precedent, or logical citation to support the argument.",
  teach:
    "Structure this block as an engaging pedagogical beat. First, lead with the essential key takeaway in bold. Second, provide a crystal-clear, intuitive explanation of the concept using a relatable analogy or step-by-step logic. Finally, conclude with a single, thought-provoking 'check-for-understanding' question to help solidify learning.",
  debate:
    "Synthesize the source content into a balanced, intellectually stimulating dialectic prompt. Articulate the strongest, steel-manned counter-argument to the text's core claim (2-3 sentences), followed immediately by a robust defense or synthesis that addresses the critique (2-3 sentences). Highlight the fundamental tension.",
}

export async function generateModeVariant(_args: { data?: unknown } = {}) {
  const supabaseAdmin = await createAdminClient()
  const {
    data: { user },
  } = await supabaseAdmin.auth.getUser()
  if (!user) throw new Error("Unauthorized")

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("byok_api_key, byok_provider, byok_model")
    .eq("id", user.id)
    .single()
  const apiKey = profile?.byok_api_key
  const provider = profile?.byok_provider
  const model = profile?.byok_model

  if (!apiKey && provider !== "ollama") {
    const preCheck = await checkRateLimit("ai_tokens", user.id, 50000, 86400, 0)
    if (!preCheck.ok)
      throw new Error(
        "Free AI daily token limit reached. Add your API key in Settings."
      )
  }

  const __handler = async ({
    data,
  }: {
    data: {
      blockType?: string
      blockId?: string
      mode: "skim" | "standard" | "expert" | "teach" | "debate"
      source: string
    }
  }) => {
    const { text, tokens } = await callAI(
      [
        {
          role: "system",
          content:
            "You are Mycelium's advanced editorial intelligence. Your task is to rewrite a single content block to match the specified reading mode instructions. Output ONLY the rewritten block content. Do not include introductory text, explanations, markdown code blocks, metadata, or commentary.",
        },
        {
          role: "user",
          content: `Block type: ${data.blockType ?? "paragraph"}\nTarget mode: ${data.mode}\nInstruction: ${MODE_INSTRUCTION[data.mode]}\n\nSource:\n${data.source}`,
        },
      ],
      {
        model: model || undefined,
        apiKey: apiKey || undefined,
        provider: provider || undefined,
      }
    )

    if (!apiKey && provider !== "ollama") {
      await checkRateLimit("ai_tokens", user.id, 50000, 86400, tokens)
    }

    if (data.blockId) {
      const { error } = await supabaseAdmin.from("ai_variants").insert({
        block_id: data.blockId,
        mode: data.mode,
        prompt: MODE_INSTRUCTION[data.mode],
        generated_text: { text },
        status: "pending",
      })
      if (error) {
        console.error("[server] Failed to save variant:", error)
      }
    }

    return { text }
  }
  return await __handler({
    data: _args?.data as {
      blockType?: string
      blockId?: string
      mode: "skim" | "standard" | "expert" | "teach" | "debate"
      source: string
    },
  })
}

export async function suggestPieceMeta(_args: { data?: unknown } = {}) {
  const supabaseAdmin = await createAdminClient()
  const {
    data: { user },
  } = await supabaseAdmin.auth.getUser()
  if (!user) throw new Error("Unauthorized")

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("byok_api_key, byok_provider, byok_model")
    .eq("id", user.id)
    .single()
  const apiKey = profile?.byok_api_key
  const provider = profile?.byok_provider
  const model = profile?.byok_model

  if (!apiKey && provider !== "ollama") {
    const preCheck = await checkRateLimit("ai_tokens", user.id, 50000, 86400, 0)
    if (!preCheck.ok)
      throw new Error(
        "Free AI daily token limit reached. Add your API key in Settings."
      )
  }

  const __handler = async ({
    data,
  }: {
    data: {
      title?: string
      blocksText: string
    }
  }) => {
    const { text, tokens } = await callAI(
      [
        {
          role: "system",
          content:
            'You are a high-level content analyst. Read the provided text and synthesize it. You must return ONLY a valid, minified JSON object containing exactly three keys: "summary" (a high-level, scannable overview, strictly under 160 characters), "thesis" (the core underlying argument, strictly under 240 characters), and "tags" (a single comma-separated string of 3-5 highly relevant, lowercase keywords). Do not wrap the JSON in markdown fences, and do not provide any explanation or preamble.',
        },
        {
          role: "user",
          content: `Title: ${data.title ?? "(untitled)"}\n\nContent:\n${data.blocksText}`,
        },
      ],
      {
        model: model || undefined,
        apiKey: apiKey || undefined,
        provider: provider || undefined,
      }
    )

    if (!apiKey && provider !== "ollama") {
      await checkRateLimit("ai_tokens", user.id, 50000, 86400, tokens)
    }

    try {
      const cleaned = text
        .replace(/^```(?:json)?/i, "")
        .replace(/```$/g, "")
        .trim()
      const j = JSON.parse(cleaned)
      return {
        summary: String(j.summary ?? "").slice(0, 300),
        thesis: String(j.thesis ?? "").slice(0, 600),
        tags: String(j.tags ?? "").slice(0, 200),
      }
    } catch {
      return { summary: text.slice(0, 300), thesis: "", tags: "" }
    }
  }
  return await __handler({
    data: _args?.data as {
      title?: string
      blocksText: string
    },
  })
}

export async function suggestCounterThesis(_args: { data?: unknown } = {}) {
  const supabaseAdmin = await createAdminClient()
  const {
    data: { user },
  } = await supabaseAdmin.auth.getUser()
  if (!user) throw new Error("Unauthorized")

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("byok_api_key, byok_provider, byok_model")
    .eq("id", user.id)
    .single()
  const apiKey = profile?.byok_api_key
  const provider = profile?.byok_provider
  const model = profile?.byok_model

  if (!apiKey && provider !== "ollama") {
    const preCheck = await checkRateLimit("ai_tokens", user.id, 50000, 86400, 0)
    if (!preCheck.ok)
      throw new Error(
        "Free AI daily token limit reached. Add your API key in Settings."
      )
  }

  const __handler = async ({
    data,
  }: {
    data: {
      thesis: string
    }
  }) => {
    const { text, tokens } = await callAI(
      [
        {
          role: "system",
          content:
            "You are an objective intellectual sparring partner. Generate a sharp, fair-minded, and intellectually rigorous counter-thesis (1–2 sentences) that challenges the core assumptions of the provided claim. Return ONLY the counter-thesis text without any introduction or commentary.",
        },
        { role: "user", content: data.thesis },
      ],
      {
        model: model || undefined,
        apiKey: apiKey || undefined,
        provider: provider || undefined,
      }
    )

    if (!apiKey && provider !== "ollama") {
      await checkRateLimit("ai_tokens", user.id, 50000, 86400, tokens)
    }

    return { text }
  }
  return await __handler({
    data: _args?.data as {
      thesis: string
    },
  })
}
