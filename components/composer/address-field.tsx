"use client"

import { useState } from "react"
import { toast } from "sonner"
import { setPieceSlug } from "@/actions/content/pieces/creator/address"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { errorText } from "@/lib/user-error"

// Saved on its own button, not with the rest: every change of a live piece's address is a real one.
export function AddressField({
  pieceId, slug, handle, published, onSaved,
}: { pieceId: string; slug: string; handle: string; published: boolean; onSaved: () => void }) {
  const [value, setValue] = useState(slug)
  const [seen, setSeen] = useState(slug)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (seen !== slug) {
    setSeen(slug)
    setValue(slug)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      setValue((await setPieceSlug(pieceId, value)).slug)
      toast.success("Address changed.")
      onSaved()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <Label htmlFor="piece-address" className="mb-1 text-xs font-normal text-muted-foreground">Web address</Label>
      <div className="flex gap-2">
        <Input
          id="piece-address"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            e.preventDefault()
            if (!busy && value.trim() && value !== slug) void save()
          }}
          maxLength={80}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? "piece-address-error" : "piece-address-help"}
          className="min-h-11 min-w-0 flex-1"
        />
        <Button variant="outline" className="min-h-11" onClick={save} disabled={busy || !value.trim() || value === slug}>
          {busy ? "Saving…" : "Change"}
        </Button>
      </div>
      {error && <p id="piece-address-error" role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
      <p id="piece-address-help" className="mt-1 text-xs wrap-anywhere text-muted-foreground">
        /u/{handle}/{slug}. {published ? "Links to the old address keep working." : "Leave it and Nib makes one from the title when you publish."}
      </p>
    </div>
  )
}
