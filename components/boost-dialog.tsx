"use client"

import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { createBoostOrder, verifyBoostPayment } from "@/actions/monetization"
import { useRazorpayCheckout } from "@/hooks/use-razorpay-checkout"
import { Rocket } from "lucide-react"
import { toast } from "sonner"
import { useCurrency } from "@/lib/currency"
import { PaymentConsentNote } from "@/components/payment-consent-note"

const PRESETS = [
  { label: "Spark", rupees: 20, hours: 6 },
  { label: "Glow", rupees: 50, hours: 12 },
  { label: "Surge", rupees: 100, hours: 24 },
  { label: "Headline", rupees: 200, hours: 48 },
]

export function BoostDialog({
  contentObjectId,
  pieceTitle,
}: {
  contentObjectId: string
  pieceTitle: string
}) {
  const create = createBoostOrder
  const verify = verifyBoostPayment
  const { openCheckout } = useRazorpayCheckout()
  const { code } = useCurrency()
  const [open, setOpen] = useState(false)
  const [rupees, setRupees] = useState(50)
  const [hours, setHours] = useState(12)
  const [busy, setBusy] = useState(false)

  const annotatorShare = Math.round(rupees * 0.3)

  const launch = async () => {
    setBusy(true)
    try {
      const order = await create({
        data: {
          contentObjectId,
          amountPaise: rupees * 100,
          durationHours: hours,
          currency: code,
        },
      })
      await openCheckout({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "Mycelium · Boost",
        description: `Boost "${pieceTitle}" for ${hours}h`,
        order_id: order.orderId,
        theme: { color: "#10b981" },
        handler: async (r) => {
          try {
            const res = await verify({
              data: {
                razorpay_order_id: r.razorpay_order_id!,
                razorpay_payment_id: r.razorpay_payment_id,
                razorpay_signature: r.razorpay_signature!,
              },
            })
            toast.success(
              `Boost live until ${new Date(res.endsAt).toLocaleString()}`
            )
            setOpen(false)
          } catch (e) {
            toast.error((e as Error).message)
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="gap-2">
          <Rocket className="size-4" /> Boost
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Boost this piece</DialogTitle>
          <DialogDescription>
            Pin to the top of Discover. 70% funds the platform;{" "}
            <span className="font-medium text-foreground">
              30% (₹{annotatorShare})
            </span>{" "}
            goes to the top 3 annotators of this piece.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setRupees(p.rupees)
                setHours(p.hours)
              }}
              className={`rounded-md border p-3 text-left transition ${
                rupees === p.rupees && hours === p.hours
                  ? "border-primary bg-primary/5"
                  : "border-input hover:border-foreground/40"
              }`}
            >
              <div className="text-xs tracking-wider text-muted-foreground uppercase">
                {p.label}
              </div>
              <div className="font-display text-lg">₹{p.rupees}</div>
              <div className="text-xs text-muted-foreground">{p.hours}h</div>
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Custom ₹ (20–200)</Label>
            <Input
              type="number"
              min={20}
              max={200}
              value={rupees}
              onChange={(e) =>
                setRupees(
                  Math.max(20, Math.min(200, Number(e.target.value) || 20))
                )
              }
            />
          </div>
          <div>
            <Label className="text-xs">Hours (1–72)</Label>
            <Input
              type="number"
              min={1}
              max={72}
              value={hours}
              onChange={(e) =>
                setHours(Math.max(1, Math.min(72, Number(e.target.value) || 1)))
              }
            />
          </div>
        </div>

        <PaymentConsentNote className="mt-3" />

        <DialogFooter className="mt-4">
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button onClick={launch} disabled={busy}>
            {busy ? "Starting…" : `Boost for ₹${rupees}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
