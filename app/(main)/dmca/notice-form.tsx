"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { fileDmcaNotice } from "@/actions/dmca"
import type { NoticeInput } from "@/lib/dmca/validate"

export function NoticeForm({ noticeType }: { noticeType: "dmca" | "grievance" }) {
  const [pending, start] = useTransition()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState<string | null>(null)

  if (done)
    return (
      <div className="hairline rounded-lg p-6">
        <p className="text-sm">
          Your notice was received. Reference: <code>{done}</code>. We review every
          notice before any action is taken.
        </p>
      </div>
    )

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const input: NoticeInput & { website?: string } = {
      notice_type: noticeType,
      target_content_object_id: String(f.get("target_content_object_id") ?? ""),
      complainant_name: String(f.get("complainant_name") ?? ""),
      complainant_email: String(f.get("complainant_email") ?? ""),
      complainant_address: String(f.get("complainant_address") ?? ""),
      complainant_role: String(f.get("complainant_role") ?? "owner") as "owner" | "agent",
      work_identification: String(f.get("work_identification") ?? ""),
      infringing_urls: String(f.get("infringing_urls") ?? "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      good_faith_statement: f.get("good_faith_statement") === "on",
      accuracy_statement: f.get("accuracy_statement") === "on",
      signature: String(f.get("signature") ?? ""),
      website: String(f.get("website") ?? ""), // honeypot
    }
    start(async () => {
      const res = await fileDmcaNotice(input)
      if (res.success) {
        setErrors({})
        setDone(res.reference ?? "received")
      } else if (res.errors) {
        setErrors(res.errors)
        toast.error("Please correct the highlighted fields.")
      } else {
        toast.error(res.error ?? "Could not file your notice.")
      }
    })
  }

  const err = (k: string) =>
    errors[k] && <p className="mt-1 text-xs text-destructive">{errors[k]}</p>

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* honeypot: visually hidden, bots fill it */}
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="hidden"
        aria-hidden="true"
      />

      <label className="block text-sm">
        Content URL(s) being reported
        <textarea
          name="infringing_urls"
          required
          className="hairline mt-1 w-full rounded-md p-2"
          rows={2}
          placeholder="One URL per line"
        />
        {err("infringing_urls")}
      </label>
      <label className="block text-sm">
        The content object ID (from the piece URL or page), if known
        <input name="target_content_object_id" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("target_content_object_id")}
      </label>
      <label className="block text-sm">
        The copyrighted work you own
        <textarea name="work_identification" required className="hairline mt-1 w-full rounded-md p-2" rows={2} />
        {err("work_identification")}
      </label>
      <label className="block text-sm">
        Your full legal name
        <input name="complainant_name" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("complainant_name")}
      </label>
      <label className="block text-sm">
        Contact email
        <input name="complainant_email" type="email" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("complainant_email")}
      </label>
      <label className="block text-sm">
        Contact mailing address
        <input name="complainant_address" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("complainant_address")}
      </label>
      <label className="block text-sm">
        You are the
        <select name="complainant_role" className="hairline mt-1 w-full rounded-md p-2">
          <option value="owner">copyright owner</option>
          <option value="agent">authorized agent of the owner</option>
        </select>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="good_faith_statement" className="mt-1" />
        <span>
          I have a good-faith belief that the use is not authorized by the owner, its
          agent, or the law.{" "}
          {errors.good_faith_statement && <span className="text-destructive">(required)</span>}
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="accuracy_statement" className="mt-1" />
        <span>
          The information in this notice is accurate, and under penalty of perjury I am
          the owner or authorized to act for the owner.{" "}
          {errors.accuracy_statement && <span className="text-destructive">(required)</span>}
        </span>
      </label>
      <label className="block text-sm">
        Electronic signature (type your full name)
        <input name="signature" required className="hairline mt-1 w-full rounded-md p-2" />
        {err("signature")}
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Submitting…" : "Submit notice"}
      </Button>
    </form>
  )
}
