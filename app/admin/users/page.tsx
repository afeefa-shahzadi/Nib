import Link from "next/link"
import { redirect } from "next/navigation"
import { getMyRole } from "@/actions/content/profile"
import { findUsers } from "@/actions/admin/users"
import { createClient } from "@/lib/supabase/server"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { UserList } from "./user-list"

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; status?: string }> }) {
  const { primary } = await getMyRole()
  if (primary !== "admin") redirect("/")

  const params = await searchParams
  const q = (Array.isArray(params.q) ? params.q[0] : params.q)?.trim() ?? ""
  const limited = params.status === "limited"
  const [users, { data: auth }] = await Promise.all([
    findUsers({ q, status: limited ? "limited" : "all" }).catch(() => null),
    (await createClient()).auth.getUser(),
  ])
  const tab = (status: "all" | "limited") => {
    const p = new URLSearchParams({ ...(q && { q }), ...(status === "limited" && { status }) }).toString()
    return `/admin/users${p ? `?${p}` : ""}`
  }

  return (
    <main className="mx-auto w-full max-w-350 p-6 md:p-8">
      <h1 className="font-display text-3xl tracking-tight">Users</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Find an account, suspend or ban it, or restore access.</p>

      <form action="/admin/users" role="search" className="mt-6 flex max-w-xl gap-2">
        <Input type="search" name="q" defaultValue={q} key={q} aria-label="Search by name, handle or email" placeholder="Name, handle or email" className="min-h-11 flex-1" />
        {limited && <input type="hidden" name="status" value="limited" />}
        <Button type="submit" className="min-h-11">Search</Button>
      </form>
      <div className="mt-4 flex gap-2">
        {(["all", "limited"] as const).map((s) => {
          const active = (s === "limited") === limited
          return (
            <Link
              key={s}
              href={tab(s)}
              aria-current={active ? "true" : undefined}
              className={cn("inline-flex min-h-11 items-center rounded-full border px-4 text-sm", active ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent")}
            >
              {s === "all" ? "Everyone" : "Suspended or banned"}
            </Link>
          )
        })}
      </div>

      {users === null ? (
        <p role="alert" className="mt-6 text-sm text-destructive">Couldn&apos;t load people. Refresh to try again.</p>
      ) : users.length === 0 ? (
        <p className="hairline mt-6 rounded-lg px-4 py-16 text-center text-sm text-muted-foreground">
          {q ? `No one matches “${q}”.` : "No one is suspended or banned."}
        </p>
      ) : (
        <>
          <UserList users={users} me={auth.user?.id ?? null} />
          {users.length === 50 && <p className="mt-4 text-sm text-muted-foreground">Showing the first 50. Search to narrow it down.</p>}
        </>
      )}
    </main>
  )
}
