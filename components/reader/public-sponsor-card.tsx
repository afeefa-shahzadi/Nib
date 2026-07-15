/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"
import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ImageIcon, X, Loader2 } from "lucide-react"
import Image from "next/image"
import { toast } from "sonner"
import { supabase } from "@/lib/supabase/client"
import { createSponsorshipOrder, verifySponsorshipPayment } from "@/actions/monetization"
import { useCurrency } from "@/lib/currency"

interface RazorpayOptions {
  key: string
  amount: number
  currency: string
  name: string
  description: string
  order_id: string
  handler: (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => void
  theme?: { color: string }
}

interface RazorpayInstance {
  on(event: string, callback: () => void): void
  open(): void
}

interface RazorpayConstructor {
  new (options: RazorpayOptions): RazorpayInstance
}

export function PublicSponsorCard({ pieceId }: { pieceId: string }) {
  const [amountStr, setAmountStr] = useState("5000")
  const [sponsorName, setSponsorName] = useState("")
  const [sponsorUrl, setSponsorUrl] = useState("")
  const [sponsorLogoUrl, setSponsorLogoUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const { code } = useCurrency()
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const s = document.createElement("script")
    s.src = "https://checkout.razorpay.com/v1/checkout.js"
    document.body.appendChild(s)
    return () => {
      document.body.removeChild(s)
    }
  }, [])

  const handleUrlBlur = () => {
    if (sponsorUrl && !sponsorLogoUrl) {
      try {
        const url = new URL(sponsorUrl.startsWith('http') ? sponsorUrl : `https://${sponsorUrl}`)
        setSponsorLogoUrl(`https://icon.horse/icon/${url.hostname}`)
      } catch {
        // invalid URL
      }
    }
  }

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const toastId = toast.loading("Uploading logo...")
    try {
      const path = `sponsorships/${crypto.randomUUID()}-${file.name}`
      const { error } = await supabase.storage.from("images").upload(path, file)
      if (error) throw error
      const { data: pub } = supabase.storage.from("images").getPublicUrl(path)
      setSponsorLogoUrl(pub.publicUrl)
      toast.success("Logo uploaded", { id: toastId })
    } catch (err: any) {
      toast.error((err as Error).message || "Failed to upload logo", { id: toastId })
    }
  }

  const handleCheckout = async () => {
    const amount = parseInt(amountStr.replace(/\D/g, ""))
    if (isNaN(amount) || amount < 1000) {
      toast.error("Minimum sponsorship amount is ₹1,000")
      return
    }
    if (!sponsorName) {
      toast.error("Organization Name is required")
      return
    }

    setBusy(true)
    try {
      const { orderId, amount: oAmt, currency, keyId } = await createSponsorshipOrder({
        data: {
          contentObjectId: pieceId,
          amountPaise: amount * 100,
          sponsorName,
          sponsorUrl,
          sponsorLogoUrl,
          currency: code
        }
      })

      const RazorpaySDK = (window as any as { Razorpay: RazorpayConstructor }).Razorpay
      if (!RazorpaySDK) throw new Error("Razorpay SDK not loaded")

      const rz = new RazorpaySDK({
        key: keyId,
        amount: oAmt,
        currency,
        name: "Mycelium Sponsorship",
        description: `Sponsorship for ${sponsorName}`,
        order_id: orderId,
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            toast.loading("Verifying payment...", { id: "vz" })
            await verifySponsorshipPayment({
              data: {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }
            })
            toast.success("Sponsorship activated!", { id: "vz" })
            // Reset
            setSponsorName("")
            setSponsorUrl("")
            setSponsorLogoUrl("")
            setAmountStr("5000")
          } catch (e: any) {
            toast.error((e as Error).message || "Verification failed", { id: "vz" })
          }
        },
        theme: { color: "#16a34a" }
      })
      rz.on("payment.failed", () => {
        toast.error("Payment failed")
      })
      rz.open()
    } catch (e: any) {
      toast.error((e as Error).message || "Checkout failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-16 rounded-2xl border border-border bg-linear-to-br from-muted/30 to-muted/10 p-6 sm:p-8">
      <h3 className="font-display text-xl sm:text-2xl mb-2 text-foreground">
        Become a Sponsor
      </h3>
      <p className="text-sm text-muted-foreground mb-6">
        Support this piece on behalf of your organization. Your logo and link will appear as a sponsor on this article for 7 days.
      </p>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-4">
          <div className="grid gap-2">
            <Label>Organization Name *</Label>
            <Input 
              value={sponsorName} 
              onChange={e => setSponsorName(e.target.value)} 
              placeholder="e.g. Acme Corp" 
            />
          </div>
          <div className="grid gap-2">
            <Label>Website URL</Label>
            <Input 
              value={sponsorUrl} 
              onChange={e => setSponsorUrl(e.target.value)} 
              onBlur={handleUrlBlur}
              placeholder="https://acme.com" 
            />
          </div>
        </div>
        <div className="space-y-4">
          <div className="grid gap-2">
            <Label>Sponsor Logo</Label>
            {sponsorLogoUrl ? (
              <div className="relative group w-fit">
                <Image 
                  src={sponsorLogoUrl} 
                  alt="Logo" 
                  width={64} 
                  height={64} 
                  unoptimized
                  className="rounded-lg border object-cover size-16" 
                />
                <Button 
                  size="icon" 
                  variant="destructive" 
                  className="absolute -top-2 -right-2 size-6 opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={() => setSponsorLogoUrl("")}
                >
                  <X className="size-3" />
                </Button>
              </div>
            ) : (
              <Button 
                variant="outline" 
                onClick={() => fileInputRef.current?.click()}
                className="w-fit"
              >
                <ImageIcon className="mr-2 size-4" /> Upload Logo
              </Button>
            )}
            <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleUploadLogo} />
          </div>
          <div className="grid gap-2">
            <Label>Sponsorship Amount (₹)</Label>
            <Input 
              type="number"
              min="1000"
              value={amountStr} 
              onChange={e => setAmountStr(e.target.value)} 
              placeholder="5000" 
            />
            <p className="text-xs text-muted-foreground">80% goes directly to the author.</p>
          </div>
        </div>
      </div>

      <div className="mt-8">
        <Button 
          size="lg" 
          onClick={handleCheckout} 
          disabled={busy || !sponsorName}
          className="w-full sm:w-auto"
        >
          {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : null}
          Sponsor for ₹{amountStr || 0}
        </Button>
      </div>
    </div>
  )
}
