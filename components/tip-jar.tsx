"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { useRazorpayCheckout } from "@/hooks/use-razorpay-checkout"
import { createRazorpayOrder, verifyRazorpayPayment } from "@/actions/payments"
import { useRouter, usePathname } from "next/navigation"
import { useAuth } from "@/hooks/use-auth"
import { toast } from "sonner"
import { Heart } from "lucide-react"
import { Input } from "@/components/ui/input"
import { PaymentConsentNote } from "@/components/payment-consent-note"

const PRESETS = [49, 99, 499]
const TIP_MIN = 20
const TIP_MAX = 100000

export function TipJar({
  authorId,
  authorName,
  contentObjectId,
}: {
  authorId: string
  authorName: string
  contentObjectId?: string
}) {
  const { openCheckout } = useRazorpayCheckout()
  const createOrder = createRazorpayOrder
  const verify = verifyRazorpayPayment
  const [loading, setLoading] = useState<number | null>(null)
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const currentPath = usePathname()

  const [custom, setCustom] = useState<string>("")

  const tip = async (rupees: number) => {
    if (!user) {
      toast.info("Sign in to tip the author")
      router.push(`/login?redirect=${currentPath}`)
      return
    }
    if (!Number.isFinite(rupees) || rupees < TIP_MIN || rupees > TIP_MAX) {
      toast.error(
        `Enter a tip between ₹${TIP_MIN} and ₹${TIP_MAX.toLocaleString("en-IN")}`
      )
      return
    }
    setLoading(rupees)

    try {
      const order = await createOrder({
        data: {
          kind: "tip",
          amountPaise: rupees * 100,
          authorId,
          contentObjectId,
        },
      })
      await openCheckout({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: "Mycelium",
        description: `Tip ${authorName}`,
        order_id: order.orderId,
        theme: { color: "#10b981" },
        handler: async (resp) => {
          try {
            await verify({
              data: {
                razorpay_order_id: resp.razorpay_order_id!,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature!,
              },
            })
            toast.success(
              `Tipped ₹${rupees} — thanks for supporting ${authorName}.`
            )
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Verification failed")
          }
        },
        modal: { ondismiss: () => setLoading(null) },
      })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start checkout")
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="surface rounded-md p-5">
      <div className="mb-3 flex items-center gap-2">
        <Heart className="size-4 text-primary" />
        <p className="text-xs tracking-wider text-muted-foreground uppercase">
          Tip the author
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((amt) => (
          <Button
            key={amt}
            variant="outline"
            size="sm"
            disabled={authLoading || loading !== null}
            onClick={() => tip(amt)}
          >
            {loading === amt ? "…" : `₹${amt}`}
          </Button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <div className="relative flex-1">
          <span className="absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted-foreground">
            ₹
          </span>
          <Input
            type="number"
            inputMode="numeric"
            min={TIP_MIN}
            max={TIP_MAX}
            placeholder={`Custom (min ${TIP_MIN})`}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            className="h-9 pl-6"
          />
        </div>
        <Button
          size="sm"
          disabled={authLoading || loading !== null || !custom}
          onClick={() => tip(Math.floor(Number(custom)))}
        >
          {loading !== null && loading === Math.floor(Number(custom))
            ? "…"
            : "Tip"}
        </Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Any amount from ₹{TIP_MIN}. Secure UPI / card via Razorpay.
      </p>
      <PaymentConsentNote className="mt-2" />
    </div>
  )
}
