"use client"

import { NotificationsFeed } from "@/components/notifications-feed"

export default function StudioNotificationsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 md:px-8 md:py-8">
      <div className="mb-6">
        <h1 className="font-display text-3xl text-foreground">Notifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">Sales, tips, claps, responses, mentions and new followers.</p>
      </div>
      <NotificationsFeed writer />
    </div>
  )
}
