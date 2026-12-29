import { getFollowingFeed, listFollowing } from "@/actions/social"
import { getAllMyHighlights } from "@/actions/highlights"
import { createAdminClient, createClient } from "@/lib/supabase/server"
import { getContinueReading } from "@/lib/reading-history.server"
import { ContinueReading } from "@/components/continue-reading"
import { ReaderDashboardClient } from "./reader-dashboard-client"

export async function ReaderDashboardServer() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const [feed, follows, highlights, recentReads] = await Promise.all([
    getFollowingFeed(),
    listFollowing({ data: { follower_id: user?.id } }),
    getAllMyHighlights(),
    getContinueReading(await createAdminClient(), user?.id ?? null).catch(() => []),
  ])
  return (
    <ReaderDashboardClient
      feed={feed}
      follows={follows}
      highlights={highlights}
      continueReading={<ContinueReading items={recentReads} />}
    />
  )
}
