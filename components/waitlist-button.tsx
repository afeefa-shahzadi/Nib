"use client"
import { useId, useState, type ComponentProps } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { joinWaitlist } from "@/actions/waitlist"
import type { WaitlistItem } from "@/lib/waitlist"

export function WaitlistButton({
  item,
  source,
  label = "Join waitlist",
  signedIn,
  ...buttonProps
}: {
  item: WaitlistItem
  source: string
  label?: string
  signedIn: boolean
} & Pick<ComponentProps<typeof Button>, "variant" | "size" | "className">) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [pending, setPending] = useState(false)
  const [status, setStatus] = useState("")
  const [done, setDone] = useState(false)

  const submit = async () => {
    setPending(true)
    setStatus("")
    try {
      const res = await joinWaitlist({
        data: signedIn ? { item, source } : { item, source, email },
      })
      if ("error" in res) setStatus(res.error)
      else {
        setDone(true)
        setStatus("You're on the list")
      }
    } catch {
      setStatus("Could not join the waitlist")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={buttonProps.className}>
      {!done &&
        (signedIn || !open ? (
          <Button
            {...buttonProps}
            className="w-full"
            disabled={pending}
            onClick={signedIn ? submit : () => setOpen(true)}
          >
            {label}
          </Button>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <Label htmlFor={id} className="text-xs">
              Email
            </Label>
            <Input
              id={id}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" className="w-full" disabled={pending}>
              Submit
            </Button>
          </form>
        ))}
      <p aria-live="polite" className="mt-2 text-xs text-muted-foreground empty:hidden">
        {status}
      </p>
    </div>
  )
}
