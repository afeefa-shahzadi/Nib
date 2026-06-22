"use client"

import { useState } from "react"
import { DemoToolbar } from "./demo-toolbar"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Cpu, Check, Key } from "lucide-react"

export function ByokDemo() {
  const [provider, setProvider] = useState("mycelium")
  const [apiKey, setApiKey] = useState("")

  const providers = [
    { id: "mycelium", name: "Mycelium Default", limits: "50k tokens/day" },
    { id: "mistral", name: "Mistral AI", limits: "Unlimited (BYOK)" },
    { id: "openai", name: "OpenAI", limits: "Unlimited (BYOK)" },
    { id: "anthropic", name: "Anthropic", limits: "Unlimited (BYOK)" },
    { id: "ollama", name: "Ollama Local", limits: "Unlimited & Private" },
  ]

  return (
    <div className="overflow-hidden rounded-xl border bg-background shadow-sm">
      <div className="flex items-center justify-between border-b px-6 py-3">
        <h3 className="font-semibold">BYOK Configuration Demo</h3>
        <DemoToolbar
          label="BYOK"
          onReset={() => {
            setProvider("mycelium")
            setApiKey("")
          }}
        />
      </div>
      <div className="p-6">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <h4 className="text-sm font-semibold">Select Provider</h4>
            <div className="grid gap-2">
              {providers.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setProvider(p.id)}
                  className={`flex items-center justify-between rounded-md border p-3 text-left transition-colors ${
                    provider === p.id
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "hover:bg-muted"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Cpu
                      className={`size-4 ${provider === p.id ? "text-primary" : "text-muted-foreground"}`}
                    />
                    <span className="text-sm font-medium">{p.name}</span>
                  </div>
                  {provider === p.id && (
                    <Check className="size-4 text-primary" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
            <h4 className="flex items-center gap-2 text-sm font-semibold">
              <Key className="size-4 text-primary" /> Active Configuration
            </h4>

            <div className="space-y-3">
              <div>
                <Label className="text-xs text-muted-foreground">
                  Rate Limits
                </Label>
                <p className="text-sm font-medium">
                  {providers.find((p) => p.id === provider)?.limits}
                </p>
              </div>

              {provider !== "mycelium" && provider !== "ollama" && (
                <div className="animate-in space-y-1.5 fade-in slide-in-from-top-2">
                  <Label className="text-xs text-muted-foreground">
                    API Key
                  </Label>
                  <Input
                    type="password"
                    placeholder="sk-..."
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    className="h-8 bg-background text-xs"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Your key is stored securely on your own device.
                  </p>
                </div>
              )}

              {provider === "ollama" && (
                <div className="animate-in rounded border border-emerald-500/20 bg-emerald-500/10 p-3 fade-in">
                  <p className="text-xs text-emerald-600 dark:text-emerald-400">
                    Local inference selected. Zero data leaves your device.
                  </p>
                </div>
              )}

              {provider !== "mycelium" &&
                provider !== "ollama" &&
                apiKey.length > 5 && (
                  <div className="animate-in rounded border border-emerald-500/20 bg-emerald-500/10 p-3 fade-in">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <Check className="size-3" /> Connection established
                    </p>
                  </div>
                )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
