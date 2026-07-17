"use client"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar"
import { useState, useEffect } from "react"
import { subscribeToAuthor, markNewsletterModalSeen, getNewsletterModalSeen } from "@/actions/social"
import { supabase } from "@/lib/supabase/client"
import { toast } from "sonner"
import Link from "next/link"

interface SubscribeModalProps {
  authorId: string
  authorHandle: string
  authorName: string
  authorAvatar?: string | null
}

export function SubscribeModal({ authorId, authorHandle, authorName, authorAvatar }: SubscribeModalProps) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true

    const checkAndShow = async () => {
      // This is a guest-capture modal ("Join Mycelium for free / Create account").
      // Logged-in readers already have an account and get the inline SubscribeCard,
      // so never auto-pop it over the article for them.
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user) return

      // 1. Check local storage (fast path for guests)
      const key = `seen_subscribe_${authorId}`
      if (localStorage.getItem(key)) return

      // 2. Check database for authenticated users
      const seenDb = await getNewsletterModalSeen()
      if (seenDb) {
        localStorage.setItem(key, "true") // sync back to local
        return
      }

      if (active) {
        // Trigger at 500ms (aggressive "on open", safe for hydration)
        const timer = setTimeout(() => {
          setOpen(true)
          localStorage.setItem(key, "true")
          void markNewsletterModalSeen()
        }, 500)
        return () => clearTimeout(timer)
      }
    }

    checkAndShow()
    return () => { active = false }
  }, [authorId])

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !email.includes("@")) {
      toast.error("Please enter a valid email")
      return
    }
    setLoading(true)
    const { ok, message, error } = await subscribeToAuthor({ author_id: authorId, email })
    setLoading(false)
    
    if (ok) {
      toast.success(message)
      setOpen(false)
    } else {
      toast.error(error)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-106.25 p-8 bg-zinc-950 text-white border-zinc-800">
        <DialogTitle className="sr-only">Subscribe to {authorName}</DialogTitle>
        <DialogDescription className="sr-only">Get updates from {authorName} sent right to your inbox.</DialogDescription>
        <div className="flex flex-col items-center text-center space-y-6">
          <Avatar className="size-16">
            <AvatarImage src={authorAvatar || ""} />
            <AvatarFallback>{authorName.substring(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          
          <div className="space-y-2">
            <h2 className="text-2xl font-serif tracking-tight text-white">
              Be the first to hear about new stories from {authorHandle}
            </h2>
            <p className="text-sm text-zinc-400">
              Join Mycelium for free to get updates from {authorHandle} sent right to your inbox.
            </p>
          </div>

          <form onSubmit={handleSubscribe} className="w-full space-y-4">
            <div className="space-y-2 text-left">
              <label htmlFor="email" className="text-sm text-zinc-300">Your email</label>
              <Input
                id="email"
                type="email"
                placeholder="Enter your email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-500"
                required
              />
            </div>
            
            <Button 
              type="submit" 
              className="w-full rounded-full bg-white text-black hover:bg-zinc-200"
              disabled={loading}
            >
              {loading ? "Subscribing..." : "Create account"}
            </Button>
          </form>

          <div className="space-y-4 text-sm text-zinc-400">
            <p>
              Already have an account?{" "}
              <Link href="/login" className="text-white hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
