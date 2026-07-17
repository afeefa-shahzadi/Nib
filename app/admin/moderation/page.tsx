import { redirect } from "next/navigation"
import { ShieldAlert } from "lucide-react"
import { getMyRole } from "@/actions/content/profile"
import { listReports } from "@/actions/moderation"
import { ModerationQueue, type ModerationReport } from "./moderation-queue"

export default async function ModerationPage() {
  const { primary } = await getMyRole()
  if (primary !== "admin") redirect("/")

  const reports = (await listReports()) as ModerationReport[]

  return (
    <div className="mx-auto w-full max-w-350 p-6 md:p-8">
      <header className="mb-6">
        <p className="mb-2 inline-flex items-center gap-2 text-xs tracking-[0.2em] text-muted-foreground uppercase">
          <ShieldAlert className="size-3.5" /> Admin
        </p>
        <h1 className="font-display text-3xl tracking-tight">Moderation queue</h1>
      </header>
      <ModerationQueue reports={reports} />
    </div>
  )
}
