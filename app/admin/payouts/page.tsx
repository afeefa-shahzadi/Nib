import { redirect } from "next/navigation"
import { Banknote } from "lucide-react"
import { getMyRole } from "@/actions/content/profile"
import { listPendingPayouts } from "@/actions/admin/payouts"
import { PayoutQueue } from "./payout-queue"

export default async function PayoutsPage() {
  const { primary } = await getMyRole()
  if (primary !== "admin") redirect("/")

  const payouts = await listPendingPayouts()

  return (
    <div className="mx-auto w-full max-w-350 p-6 md:p-8">
      <header className="mb-6">
        <p className="mb-2 inline-flex items-center gap-2 text-xs tracking-[0.2em] text-muted-foreground uppercase">
          <Banknote className="size-3.5" /> Admin
        </p>
        <h1 className="font-display text-3xl tracking-tight">Payout queue</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Pay each creator out-of-band to their destination, then record the
          result here. Marking failed returns the funds to their balance.
        </p>
      </header>
      <PayoutQueue payouts={payouts} />
    </div>
  )
}
