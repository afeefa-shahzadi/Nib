"use client"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { setUserAccess, type AdminUser } from "@/actions/admin/users"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { errorText } from "@/lib/user-error"

// Fixed zone and locale, so the server and the browser print the same day.
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })

type Change = "suspend" | "ban" | "restore"
const COPY: Record<Change, { title: string; help: string; button: string; done: string }> = {
  suspend: {
    title: "Suspend",
    help: "They can still sign in and read, but can't publish, comment or withdraw money. They can appeal from their Studio.",
    button: "Suspend account",
    done: "Account suspended",
  },
  ban: {
    title: "Ban",
    help: "They're signed out everywhere and can't sign in again. What they've already published stays up until you remove it.",
    button: "Ban account",
    done: "Account banned",
  },
  restore: {
    title: "Restore",
    help: "Lifts the suspension or ban, clears their strikes and closes any open appeal.",
    button: "Restore access",
    done: "Access restored",
  },
}

export function UserList({ users, me }: { users: AdminUser[]; me: string | null }) {
  const router = useRouter()
  const [open, setOpen] = useState<{ user: AdminUser; change: Change } | null>(null)
  const [reason, setReason] = useState("")
  const [length, setLength] = useState("7")
  const [busy, setBusy] = useState(false)

  const start = (user: AdminUser, change: Change) => {
    setReason("")
    setLength("7")
    setOpen({ user, change })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!open || busy) return
    setBusy(true)
    try {
      const base = { userId: open.user.id, reason }
      const { emailed } = await setUserAccess(
        open.change === "suspend"
          ? { ...base, action: "suspend", days: length === "open" ? null : (Number(length) as 7 | 30) }
          : { ...base, action: open.change }
      )
      toast.success(COPY[open.change].done, { description: emailed ? "We emailed them." : "The email to them didn't send." })
      setOpen(null)
      router.refresh()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const copy = open && COPY[open.change]
  const needsReason = open?.change !== "restore"

  return (
    <>
      <ul className="hairline mt-6 divide-y divide-border rounded-lg">
        {users.map((u) => {
          const suspended = !!u.restricted_until && (u.restricted_until === "infinity" || new Date(u.restricted_until) > new Date())
          const name = u.display_name || u.handle || "No name"
          const status = u.banned ? "Banned" : !suspended ? null : u.restricted_until === "infinity" ? "Suspended" : `Suspended until ${day(u.restricted_until!)}`
          return (
            <li key={u.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:gap-6">
              <div className="flex min-w-0 flex-1 gap-3">
                <Avatar className="size-10">
                  {u.avatar_url && <AvatarImage src={u.avatar_url} alt="" />}
                  <AvatarFallback>{name.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium wrap-anywhere">{name}</span>
                    {u.is_admin && <Badge variant="secondary">Admin</Badge>}
                    {status && <Badge variant={u.banned ? "destructive" : "secondary"}>{status}</Badge>}
                  </div>
                  {u.handle && (
                    <Link href={`/u/${u.handle}`} className="inline-flex min-h-11 items-center text-muted-foreground wrap-anywhere hover:text-foreground">
                      @{u.handle}
                    </Link>
                  )}
                  <p className="text-muted-foreground wrap-anywhere">{u.email}</p>
                  <p className="text-muted-foreground">
                    Joined {day(u.created_at)} · {u.last_sign_in_at ? `Last sign-in ${day(u.last_sign_in_at)}` : "Never signed in"} · {u.pieces} published
                    {u.strikes > 0 && ` · ${u.strikes} ${u.strikes === 1 ? "strike" : "strikes"}`}
                  </p>
                  {status && u.restricted_reason && <p className="mt-1 wrap-anywhere">Reason: {u.restricted_reason}</p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="ghost" className="min-h-11">
                  <Link href={`/admin/audit?user=${u.id}`} aria-label={`History for ${name}`}>History</Link>
                </Button>
                {(u.banned || suspended) && (
                  <Button variant="outline" className="min-h-11" onClick={() => start(u, "restore")} aria-label={`Restore ${name}`}>Restore</Button>
                )}
                {!u.is_admin && u.id !== me && !u.banned && (
                  <>
                    <Button variant="outline" className="min-h-11" onClick={() => start(u, "suspend")} aria-label={`${suspended ? "Change suspension for" : "Suspend"} ${name}`}>
                      {suspended ? "Change" : "Suspend"}
                    </Button>
                    <Button variant="outline" className="min-h-11 text-destructive" onClick={() => start(u, "ban")} aria-label={`Ban ${name}`}>Ban</Button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <Dialog open={!!open} onOpenChange={(o) => !o && !busy && setOpen(null)}>
        <DialogContent>
          {open && copy && (
            <form onSubmit={save} className="space-y-6">
              <DialogHeader>
                <DialogTitle className="wrap-anywhere">{copy.title} {open.user.display_name || `@${open.user.handle}`}?</DialogTitle>
                <DialogDescription>{copy.help}</DialogDescription>
              </DialogHeader>
              {open.change === "suspend" && (
                <div className="space-y-2">
                  <Label htmlFor="access-length">How long</Label>
                  <Select value={length} onValueChange={setLength}>
                    <SelectTrigger id="access-length" className="min-h-11 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="7">7 days</SelectItem>
                      <SelectItem value="30">30 days</SelectItem>
                      <SelectItem value="open">Until I lift it</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="access-reason">{needsReason ? "Reason" : "Note (optional)"}</Label>
                <Textarea id="access-reason" rows={3} maxLength={500} required={needsReason} aria-describedby="access-reason-help" value={reason} onChange={(e) => setReason(e.target.value)} />
                <p id="access-reason-help" className="text-sm text-muted-foreground">We email this to them and keep it in the audit log.</p>
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setOpen(null)}>Cancel</Button>
                <Button type="submit" className="min-h-11" variant={open.change === "ban" ? "destructive" : "default"} disabled={busy || (needsReason && !reason.trim())}>
                  {busy ? "Saving…" : copy.button}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
