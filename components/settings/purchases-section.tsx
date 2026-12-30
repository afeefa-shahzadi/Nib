"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { listMyPurchases } from "@/actions/purchases"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { CONTACT_EMAIL } from "@/lib/brand"
import { formatPaiseExact } from "@/lib/tax"
import { errorText } from "@/lib/user-error"

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })

const refundMail = (paymentId: string | null, title: string) =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Refund request")}&body=${encodeURIComponent(
    `Payment ID: ${paymentId ?? "not shown"}\nBought: ${title}\nWhat went wrong: `
  )}`

export function PurchasesSection() {
  const q = useQuery({ queryKey: ["my-purchases"], queryFn: () => listMyPurchases() })
  return (
    <section aria-labelledby="settings-title">
      <h2 id="settings-title" className="font-display text-2xl text-foreground">Purchases</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Tips, pieces, bundles and membership payments. Read the{" "}
        <Link href="/terms#refunds-and-cancellations" className="font-medium text-primary underline underline-offset-4">refund policy</Link>.
        Studio and Reader Pass payments aren&apos;t listed here yet; email us if you need those.
      </p>
      {q.isLoading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading"><Spinner /></div>
      ) : q.isError ? (
        <div className="py-8">
          <p role="alert" className="text-sm text-destructive">{errorText(q.error, "Couldn't load your purchases.")}</p>
          <Button variant="outline" className="mt-4 min-h-11" onClick={() => q.refetch()}>Try again</Button>
        </div>
      ) : !q.data?.length ? (
        <p className="mt-4 border-y border-border py-12 text-muted-foreground">You haven&apos;t bought anything yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {q.data.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
              <div className="min-w-0 text-sm">
                {p.href ? (
                  <Link href={p.href} className="inline-flex min-h-11 items-center text-base font-medium wrap-anywhere hover:underline">{p.title}</Link>
                ) : (
                  <p className="text-base font-medium wrap-anywhere">{p.title}</p>
                )}
                <p className="text-muted-foreground">
                  {day(p.date)}
                  {p.kind !== "tip" && p.kind !== "membership" && p.writer && ` · ${p.writer.display_name ?? p.writer.handle}`}
                </p>
                {p.paymentId && <p className="text-muted-foreground wrap-anywhere">Payment ID {p.paymentId}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-x-4 sm:flex-col sm:items-end">
                <span className="text-base font-medium tabular-nums">{formatPaiseExact(p.amountPaise)}</span>
                {p.refunded ? (
                  <Badge variant="secondary">Refunded</Badge>
                ) : (
                  <Button asChild variant="link" className="min-h-11 px-0">
                    <a href={refundMail(p.paymentId, p.title)} aria-label={`Ask for a refund for ${p.title}`}>Ask for a refund</a>
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
