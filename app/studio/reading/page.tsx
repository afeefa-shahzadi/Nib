import { Suspense } from "react"
import { StudioSkeleton } from "@/components/studio/studio-skeleton"
import { ReaderDashboardServer } from "../reader-dashboard-server"

export const metadata = { title: "Reading — Studio · Nib" }
export const dynamic = "force-dynamic"

// The reading desk, reachable for writers too (the dashboard at /studio is theirs).
export default function ReadingDesk() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8">
          <StudioSkeleton />
        </div>
      }
    >
      <ReaderDashboardServer />
    </Suspense>
  )
}
