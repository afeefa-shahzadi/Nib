"use client"
import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { getReaderPreferences, setReaderPreferences } from "@/actions/preferences"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { errorText } from "@/lib/user-error"

/** The weekly email, and the topics that fill it. */
export function DigestAndTopics({ emailsOn }: { emailsOn: boolean }) {
  const q = useQuery({ queryKey: ["reader-preferences"], queryFn: () => getReaderPreferences() })
  const [saving, setSaving] = useState(false)
  const topics = q.data?.topics ?? []
  return (
    <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="min-w-0">
        <Label htmlFor="set-digest" className="text-base">Weekly digest</Label>
        <p className="mt-1 text-sm text-muted-foreground">
          One email a week with new pieces from writers you follow and your topics{topics.length ? ` (${topics.join(", ")})` : ""}. The first one comes within a day.
          {!emailsOn && " Turn on Emails from Nib to use this."}
        </p>
        <Button asChild variant="link" className="min-h-11 px-0">
          <Link href="/feed?topics=edit">{topics.length ? "Change your topics" : "Choose your topics"}</Link>
        </Button>
      </div>
      <Switch
        id="set-digest"
        className="shrink-0"
        checked={emailsOn && (q.data?.weeklyDigest ?? false)}
        disabled={!q.data || saving || !emailsOn}
        onCheckedChange={async (on) => {
          setSaving(true)
          try {
            await setReaderPreferences({ weeklyDigest: on })
            await q.refetch()
            toast.success(on ? "Weekly digest on" : "Weekly digest off")
          } catch (e) {
            toast.error(errorText(e))
          } finally {
            setSaving(false)
          }
        }}
      />
    </div>
  )
}
