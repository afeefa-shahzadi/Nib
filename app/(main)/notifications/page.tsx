"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { Bell } from "lucide-react"
import { supabase } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { NotificationsFeed } from "@/components/notifications-feed"

export default function NotificationsPage() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => setSignedIn(!!session?.user))
    const { data } = supabase.auth.onAuthStateChange((_e, s) =>
      setSignedIn(!!s?.user)
    )
    return () => data.subscription.unsubscribe()
  }, [])

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="container-wide max-w-3xl flex-1 pt-16 pb-12 md:pt-24">
        <header className="mb-6">
          <p className="mb-2 inline-flex items-center gap-2 text-xs tracking-[0.2em] text-muted-foreground uppercase">
            <Bell className="size-3.5" /> Activity
          </p>
          <h1 className="font-display text-4xl tracking-tight">
            Notifications
          </h1>
        </header>

        {signedIn === false && (
          <div className="hairline rounded-lg p-10 text-center">
            <p className="mb-4 text-muted-foreground">
              Sign in to view your notifications.
            </p>
            <Button asChild>
              <Link href="/login">Sign in</Link>
            </Button>
          </div>
        )}

        {signedIn && <NotificationsFeed />}
      </main>
    </div>
  )
}
