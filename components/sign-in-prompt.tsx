"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

const EVENT = "nib:sign-in"

/** The one way to ask a guest to sign in: askToSignIn("save this piece"). Brings them back to this page. */
export function askToSignIn(to = "continue") {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: to }))
}

// Mounted once, in the root layout.
export function SignInPrompt() {
  const [open, setOpen] = useState(false)
  const [ask, setAsk] = useState({ to: "continue", back: "/" })
  useEffect(() => {
    const onAsk = (e: Event) => {
      setAsk({
        to: (e as CustomEvent<string>).detail,
        back: encodeURIComponent(window.location.pathname + window.location.search),
      })
      setOpen(true)
    }
    window.addEventListener(EVENT, onAsk)
    return () => window.removeEventListener(EVENT, onAsk)
  }, [])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Sign in to {ask.to}</DialogTitle>
          <DialogDescription>Sign in or create a free account. We&apos;ll bring you back here.</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" className="min-h-11" onClick={() => setOpen(false)}>
            Not now
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={`/signup?redirect=${ask.back}`} onClick={() => setOpen(false)}>Create account</Link>
          </Button>
          <Button asChild className="min-h-11">
            <Link href={`/login?redirect=${ask.back}`} onClick={() => setOpen(false)}>Sign in</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
