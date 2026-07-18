/* eslint-disable @typescript-eslint/no-explicit-any */
"use server"

import { createAdminClient } from "@/lib/supabase/server"
import { checkRateLimit } from "@/lib/rate-limit.server"

const ALLOWED_LANGUAGES = [
  "python",
  "javascript",
  "typescript",
  "rust",
  "go",
  "c",
  "cpp",
  "java",
  "ruby",
  "sqlite3",
]

// Piston runs as a separate container (sandboxes untrusted user code); it must
// never share a process with this app. Point PISTON_API_URL at wherever it's
// deployed (default: local docker on :2000). When the box is reachable over the
// public internet, set PISTON_AUTH_TOKEN to a shared secret and configure Piston
// to require it — so only this app can hit /execute.
const PISTON_BASE_URL = process.env.PISTON_API_URL ?? "http://localhost:2000"
const PISTON_API_URL = `${PISTON_BASE_URL.replace(/\/$/, "")}/api/v2/execute`
const PISTON_AUTH_TOKEN = process.env.PISTON_AUTH_TOKEN

async function fetchWithRetry(url: string, options: RequestInit, retries = 3, backoffMs = 1000): Promise<Response> {
  let attempt = 0;
  while (attempt < retries) {
    const response = await fetch(url, options);
    // If rate limited (429), wait and retry
    if (response.status === 429) {
      attempt++;
      if (attempt === retries) throw new Error("Rate limit exceeded. Please try again later.");
      await new Promise(resolve => setTimeout(resolve, backoffMs * Math.pow(2, attempt - 1)));
      continue;
    }
    if (!response.ok) {
      throw new Error(`API error: ${response.statusText}`);
    }
    return response;
  }
  throw new Error("Failed after retries");
}

export async function executeCode(language: string, codeOrFiles: string | { name?: string; content: string }[]) {
  try {
    // Gate: a "use server" action is a public endpoint. Without this, anyone
    // could drive our Piston box with arbitrary code. Require a signed-in user
    // and cap runs per user (Piston is the expensive external resource).
    const {
      data: { user },
    } = await (await createAdminClient()).auth.getUser()
    if (!user) return { success: false, error: "Sign in to run code." }
    const rl = await checkRateLimit("code_exec", user.id, 30, 60)
    if (!rl.ok)
      return { success: false, error: "Too many runs. Please wait a moment." }

    // Map common languages to Piston API identifiers
    let mappedLang = language.toLowerCase();
    if (mappedLang === "js") mappedLang = "javascript";
    if (mappedLang === "ts") mappedLang = "typescript";
    if (mappedLang === "py") mappedLang = "python";
    if (mappedLang === "c++") mappedLang = "cpp";
    if (mappedLang === "sql") mappedLang = "sqlite3";

    if (!ALLOWED_LANGUAGES.includes(mappedLang)) {
      return { success: false, error: `Language '${language}' is not supported for execution.` };
    }

    const filesPayload = typeof codeOrFiles === "string" 
      ? [{ content: codeOrFiles }]
      : codeOrFiles.map(f => ({ name: f.name || undefined, content: f.content }));

    // Piston API requires version, but passing "*" usually picks the latest installed
    const payload = {
      language: mappedLang,
      version: "*",
      files: filesPayload,
      // We pass an empty string to stdin to avoid hanging programs
      stdin: "",
    };

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (PISTON_AUTH_TOKEN) headers.Authorization = `Bearer ${PISTON_AUTH_TOKEN}`;

    const response = await fetchWithRetry(PISTON_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (data.run) {
      return {
        success: true,
        output: data.run.stdout,
        error: data.run.stderr,
        signal: data.run.signal,
        code: data.run.code,
      };
    } else if (data.compile && data.compile.code !== 0) {
      return {
        success: true,
        output: "",
        error: data.compile.stderr || data.compile.stdout, // Compilation error
      };
    } else {
      return { success: false, error: "Invalid response from execution engine." };
    }
  } catch (error: any) {
    console.error("Code execution failed:", error);
    const msg = error instanceof Error ? error.message : "Execution failed.";
    return { success: false, error: msg };
  }
}
