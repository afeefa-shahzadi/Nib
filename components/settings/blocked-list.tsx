"use client"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import { listMyBlocks, setBlock } from "@/actions/blocks"
import { Button } from "@/components/ui/button"
import { errorText } from "@/lib/user-error"

export function BlockedList() {
  const q = useQuery({ queryKey: ["my-blocks"], queryFn: () => listMyBlocks() })
  return (
    <div className="py-5">
      <h3 id="muted-and-blocked" className="font-sans text-base font-medium">Muted and blocked people</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Mute someone to stop seeing them. Block them to also stop them following, mentioning or replying to you. Both are in the menu on their profile, and neither tells them.
      </p>
      {q.isError ? (
        <p role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          Couldn&apos;t load the list.
          <Button variant="outline" className="min-h-11" onClick={() => q.refetch()}>Try again</Button>
        </p>
      ) : !q.data?.length ? (
        <p className="mt-3 text-sm text-muted-foreground">{q.isPending ? "Loading…" : "Nobody yet."}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-lg border">
          {q.data.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2">
              <Link href={`/u/${p.handle}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center hover:underline">
                <span className="truncate text-sm font-medium">{p.display_name}</span>
                <span className="truncate text-sm text-muted-foreground">{p.kind === "block" ? "Blocked" : "Muted"} · @{p.handle}</span>
              </Link>
              <Button
                variant="ghost"
                className="min-h-11"
                aria-label={`${p.kind === "block" ? "Unblock" : "Unmute"} @${p.handle}`}
                onClick={async () => {
                  try {
                    await setBlock(p.id, null)
                    await q.refetch()
                    toast.success(p.kind === "block" ? "Unblocked" : "Unmuted")
                  } catch (e) {
                    toast.error(errorText(e))
                  }
                }}
              >
                {p.kind === "block" ? "Unblock" : "Unmute"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
