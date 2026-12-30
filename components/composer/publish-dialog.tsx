"use client"
import { useRef, useState } from "react"
import Image from "next/image"
import { useQuery } from "@tanstack/react-query"
import { ImagePlus, Loader2, Mail, TriangleAlert } from "lucide-react"
import { toast } from "sonner"
import { getPublishAudience, sendTestEmail } from "@/actions/newsletter"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { uploadImage } from "@/lib/upload-image"
import { errorText } from "@/lib/user-error"

export type PublishDetails = {
  title: string
  summary: string
  setSummary: (v: string) => void
  tags: string
  setTags: (v: string) => void
  cover: string | null
  setCover: (url: string | null) => void
  membersOnly: boolean
  setMembersOnly: (v: boolean) => void
}

/** The last look before readers see a piece: how it appears, who gets it, and a test email. */
export function PublishDialog({
  open,
  onOpenChange,
  live,
  pieceId,
  warnings,
  details: d,
  onPreview,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  live: boolean
  pieceId: string
  warnings: string[]
  details: PublishDetails
  onPreview: () => void
  onConfirm: () => Promise<void>
}) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<"cover" | "test" | "publish" | null>(null)
  const audience = useQuery({ queryKey: ["publish-audience", pieceId], queryFn: () => getPublishAudience(pieceId), enabled: open && !live })
  const tags = d.tags.split(",").map((t) => t.trim()).filter(Boolean)
  const n = audience.data?.emails

  const during = async (what: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(what)
    try {
      await work()
    } catch (e) {
      toast.error(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => busy !== "publish" && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{live ? "Update the published piece?" : "Publish this piece?"}</DialogTitle>
          <DialogDescription>
            {live
              ? "Readers will see your changes straight away. The current version is kept in History."
              : "It will appear on your profile straight away."}
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 space-y-6 overflow-y-auto px-1 pb-1">
          {warnings.length > 0 && (
            <ul className="space-y-2 text-sm">
              {warnings.map((w) => (
                <li key={w} className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden /> {w}
                </li>
              ))}
            </ul>
          )}

          <section aria-labelledby="publish-look">
            <h3 id="publish-look" className="mb-2 font-sans text-sm font-medium">How it looks</h3>
            <div className="overflow-hidden rounded-lg border">
              {d.cover && <Image src={d.cover} alt="" width={560} height={160} unoptimized className="h-32 w-full border-b object-cover sm:h-40" />}
              <div className="p-4">
                <p className="font-display text-xl leading-snug break-words">{d.title.trim() || "Untitled piece"}</p>
                {d.summary.trim() && <p className="mt-1 line-clamp-2 text-muted-foreground">{d.summary}</p>}
                {tags.length > 0 && <p className="mt-2 text-sm break-words text-muted-foreground">{tags.slice(0, 3).map((t) => `#${t}`).join("  ")}</p>}
              </div>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">The feed, search and emails show the title and summary. The cover shows at the top of the piece.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="min-h-11" disabled={busy !== null} onClick={() => file.current?.click()}>
                {busy === "cover" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
                {busy === "cover" ? "Uploading…" : d.cover ? "Change cover" : "Add a cover"}
              </Button>
              {d.cover && (
                <Button type="button" variant="ghost" className="min-h-11" disabled={busy !== null} onClick={() => d.setCover(null)}>
                  Remove cover
                </Button>
              )}
              <Button type="button" variant="ghost" className="min-h-11" onClick={onPreview}>
                Preview the whole piece
              </Button>
            </div>
            <input
              ref={file}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Cover picture"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ""
                if (f) void during("cover", async () => d.setCover(await uploadImage(f)))
              }}
            />
          </section>

          <div className="space-y-2">
            <Label htmlFor="publish-summary">Summary</Label>
            <Textarea id="publish-summary" rows={2} maxLength={160} value={d.summary} onChange={(e) => d.setSummary(e.target.value)} placeholder="One or two sentences for the feed, search and email" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="publish-tags">Topics</Label>
            <Input id="publish-tags" className="min-h-11" value={d.tags} onChange={(e) => d.setTags(e.target.value)} placeholder="Separated by commas" />
          </div>

          <fieldset>
            <legend className="mb-1 text-sm font-medium">Who can read it</legend>
            <RadioGroup value={d.membersOnly ? "members" : "everyone"} onValueChange={(v) => d.setMembersOnly(v === "members")} className="gap-0">
              {[
                ["everyone", "Everyone", "Anyone can open it and find it in search."],
                ["members", "Members only", "Other people see the title, summary and a prompt to join."],
              ].map(([value, label, help]) => (
                <Label key={value} htmlFor={`publish-${value}`} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 font-normal">
                  <RadioGroupItem id={`publish-${value}`} value={value} className="mt-0.5" />
                  <span>
                    <span className="block text-sm font-medium">{label}</span>
                    <span className="block text-sm text-muted-foreground">{help}</span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
            {live && <p className="text-sm text-muted-foreground">This one applies as soon as you change it.</p>}
          </fieldset>

          {!live && (
            <section aria-labelledby="publish-email">
              <h3 id="publish-email" className="font-sans text-sm font-medium">Email</h3>
              <p role="status" className="mt-1 text-sm text-muted-foreground">
                {audience.isError
                  ? "Followers who get your emails will be sent this piece."
                  : n === undefined
                    ? "Checking who gets an email…"
                    : n === 0
                      ? "Nobody is emailed yet. Followers are, once you have some."
                      : `${n === 1 ? "1 person gets" : `${n} people get`} an email when you publish. It can't be unsent.`}
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-2 min-h-11"
                disabled={busy !== null}
                onClick={() =>
                  during("test", async () => {
                    const r = await sendTestEmail(pieceId, { title: d.title, summary: d.summary })
                    if (r.ok) toast.success(`Test sent to ${r.to}. Its link won't open until you publish.`)
                    else toast.error(r.error)
                  })
                }
              >
                {busy === "test" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Mail className="size-4" aria-hidden />}
                {busy === "test" ? "Sending…" : "Send me a test"}
              </Button>
            </section>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11" disabled={busy === "publish"} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className="min-h-11"
            disabled={busy !== null}
            onClick={() =>
              during("publish", async () => {
                await onConfirm()
                onOpenChange(false)
              })
            }
          >
            {busy === "publish" ? "Working…" : `${live ? "Update" : "Publish"}${warnings.length ? " anyway" : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
