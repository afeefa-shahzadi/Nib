"use client"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Building2, Copy, LogOut, Plus, Trash2, UserPlus } from "lucide-react"
import {
  listMyOrgs,
  createOrg,
  getOrgDetail,
  inviteToOrg,
  bulkInviteMembers,
  removeOrgMember,
  deleteInvite,
  deleteOrg,
  resendInvite,
  setMemberRole,
  acceptOrgInvite,
} from "@/actions/orgs"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Org, Member, Invite } from "@/lib/types/content"
import { useMyPlan } from "@/hooks/use-my-plan"
import { errorText } from "@/lib/user-error"

type Detail = { org: Org; myRole: string | null; myMemberId: string | null; members: Member[]; invites: Invite[] }
const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member" }
const role = (r?: string | null) => ROLE[r ?? ""] ?? r ?? ""
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// Summarises what a bulk/single invite did.
function inviteToast(r: { count: number; emailed: number; invalid: number; duplicate: number; noSeat: number }) {
  const skipped = [
    r.invalid && plural(r.invalid, "invalid address", "invalid addresses"),
    r.duplicate && `${r.duplicate} already invited`,
    r.noSeat && `${r.noSeat} over the seat limit`,
  ].filter(Boolean)
  const unsent = r.count - r.emailed
  const head = !r.count
    ? "No invites added."
    : unsent
      ? `${plural(r.count, "invite")} added, but ${unsent === r.count ? "not emailed" : `${unsent} couldn't be emailed`}. Copy the link and send it yourself.`
      : `${plural(r.count, "invite")} emailed.`
  ;(r.count ? toast.success : toast.error)(skipped.length ? `${head} Skipped: ${skipped.join(", ")}.` : head)
}

export default function OrgPage() {
  const qc = useQueryClient()
  const { hasOrg: canCreate } = useMyPlan()
  const [activeId, setActiveId] = useState<string | null>(null)

  const listQ = useQuery({ queryKey: ["my-orgs"], queryFn: () => listMyOrgs() })
  const orgs = (listQ.data ?? []) as Array<{ role: string; org: Org }>
  const current = activeId ?? orgs[0]?.org.id ?? null

  const detailQ = useQuery({
    queryKey: ["org", current],
    queryFn: () => getOrgDetail({ data: { org_id: current } }) as Promise<Detail>,
    enabled: !!current,
  })
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["my-orgs"] })
    qc.invalidateQueries({ queryKey: ["org"] })
  }

  // Invite links ("Copy link") land here as ?invite=<token>.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("invite")
    if (!t) return
    window.history.replaceState(null, "", "/studio/org")
    acceptOrgInvite({ data: { token: t } })
      .then((r) => {
        if (r.error !== undefined) return void toast.error(r.error, { duration: 10000 })
        toast.success("You joined the organization")
        setActiveId(r.org_id)
        refresh()
      })
      .catch((e: Error) => toast.error(errorText(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="mx-auto w-full max-w-350 px-4 py-6 sm:px-6 md:px-8 md:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-foreground">Organizations</h1>
          <p className="mt-1 text-sm text-muted-foreground">Shared workspaces with members, roles and seats.</p>
        </div>
        {canCreate && <CreateOrg onCreated={(id) => (setActiveId(id), refresh())} />}
      </div>

      {listQ.isPending ? (
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-12 rounded-md" />
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
      ) : listQ.isError ? (
        <ErrorCard onRetry={() => listQ.refetch()} />
      ) : orgs.length === 0 ? (
        <div className="surface flex flex-col items-center gap-2 rounded-lg p-8 text-center sm:p-12">
          <Building2 className="size-8 text-muted-foreground" aria-hidden />
          <h2 className="font-display text-xl text-foreground">
            {canCreate ? "Create your first organization" : "You're not in an organization yet"}
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {canCreate
              ? "Invite people by email, give them roles, and share org-only debate rooms."
              : "When someone invites you, open their link to join. Creating your own needs the Organizations plan."}
          </p>
          {!canCreate && (
            <Button asChild variant="outline" className="mt-4 min-h-11">
              <Link href="/pricing">See the Organizations plan</Link>
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="hidden lg:block">
            <nav className="surface space-y-1 rounded-lg p-2" aria-label="Your organizations">
              {orgs.map(({ org, role: r }) => (
                <button
                  key={org.id}
                  onClick={() => setActiveId(org.id)}
                  aria-current={current === org.id ? "page" : undefined}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                    current === org.id ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"
                  }`}
                >
                  <Building2 className="size-4 shrink-0 text-primary" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{org.name}</span>
                    <span className="block text-xs text-muted-foreground">{role(r)}</span>
                  </span>
                </button>
              ))}
            </nav>
          </aside>

          <section className="min-w-0 space-y-6">
            {orgs.length > 1 && (
              <div className="lg:hidden">
                <Label htmlFor="org-switch" className="mb-2 block">Organization</Label>
                <Select value={current ?? ""} onValueChange={setActiveId}>
                  <SelectTrigger id="org-switch" className="min-h-11 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {orgs.map(({ org, role: r }) => (
                      <SelectItem key={org.id} value={org.id} className="min-h-11">
                        {org.name} · {role(r)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {detailQ.isPending ? (
              <Skeleton className="h-64 rounded-lg" />
            ) : detailQ.isError || !detailQ.data ? (
              <ErrorCard onRetry={() => detailQ.refetch()} />
            ) : (
              <OrgDetail d={detailQ.data} refresh={refresh} onGone={() => (setActiveId(null), refresh())} />
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function ErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="surface rounded-lg p-6 text-center">
      <p className="font-medium text-foreground">Couldn&apos;t load your organizations</p>
      <Button variant="outline" className="mt-4 min-h-11" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

function CreateOrg({ onCreated }: { onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      const o = await createOrg({ data: { name: name.trim() } })
      toast.success("Organization created")
      setName("")
      setOpen(false)
      onCreated(o.id)
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="min-h-11">
          <Plus className="size-4" aria-hidden /> New organization
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>New organization</DialogTitle>
            <DialogDescription>It starts with 3 seats, including you as the owner.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="org-name">Name</Label>
            <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Riverside Writers" className="min-h-11" autoFocus />
          </div>
          <DialogFooter>
            <Button type="submit" className="min-h-11" disabled={busy || !name.trim()}>
              {busy ? "Creating…" : "Create organization"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function OrgDetail({ d, refresh, onGone }: { d: Detail; refresh: () => void; onGone: () => void }) {
  const isOwner = d.myRole === "owner"
  const canAdmin = isOwner || d.myRole === "admin"
  const pending = d.invites.filter((i) => !i.accepted_at)
  const [now] = useState(() => Date.now())
  const daysLeft = (i: Invite) => Math.min(14, Math.ceil((Date.parse(i.expires_at) - now) / 86_400_000))
  const open = pending.filter((i) => daysLeft(i) > 0) // expired ones give their seat back
  const used = d.members.length + open.length
  const full = used >= d.org.seats

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      toast.success(ok)
      refresh()
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  const copy = (t: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/studio/org?invite=${t}`)
    toast.success("Invite link copied")
  }

  return (
    <>
      <div className="surface rounded-lg p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="truncate font-display text-2xl text-foreground">{d.org.name}</h2>
            <p className="text-sm text-muted-foreground">Your role: {role(d.myRole)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isOwner && (
              <ConfirmDialog
                trigger={
                  <Button variant="outline" className="min-h-11 text-destructive hover:bg-destructive/10 hover:text-destructive">
                    <Trash2 className="size-4" aria-hidden /> Delete
                  </Button>
                }
                title={`Delete ${d.org.name}?`}
                description="This removes the organization, its members and its pending invites. It can't be undone."
                destructive
                confirmLabel="Delete organization"
                onConfirm={() => run(() => deleteOrg({ data: { org_id: d.org.id } }), "Organization deleted").then(onGone)}
              />
            )}
          </div>
        </div>
        <div className="mt-6">
          <div className="mb-2 flex justify-between text-sm">
            <span className="text-foreground">Seats</span>
            <span className="tabular-nums text-muted-foreground">
              {used} of {d.org.seats} used{open.length ? ` · ${plural(open.length, "pending invite")}` : ""}
            </span>
          </div>
          <Progress value={Math.min(100, (used / Math.max(1, d.org.seats)) * 100)} aria-label="Seats used" />
          {full && canAdmin && (
            <p className="mt-2 text-sm text-muted-foreground">All seats are taken. Remove someone or revoke an invite to add more.</p>
          )}
        </div>
      </div>

      {canAdmin && <InviteCard orgId={d.org.id} full={full} refresh={refresh} />}

      {canAdmin && pending.length > 0 && (
        <div className="surface rounded-lg p-4 sm:p-6">
          <h3 className="font-medium text-foreground">Pending invites</h3>
          <p className="mt-1 text-sm text-muted-foreground">Each link works once, for that address, and stops after 14 days.</p>
          <ul className="mt-4 divide-y divide-border">
            {pending.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-2 py-3">
                <span className="min-w-0 flex-1 basis-full sm:basis-0">
                  <span className="block truncate text-sm text-foreground">{inv.email}</span>
                  <span className="block text-sm text-muted-foreground">
                    {role(inv.role)} · {daysLeft(inv) > 0 ? `expires in ${plural(daysLeft(inv), "day")}` : "expired"}
                  </span>
                </span>
                {daysLeft(inv) > 0 && (
                  <Button variant="outline" className="min-h-11" onClick={() => copy(inv.token)}>
                    <Copy className="size-4" aria-hidden /> Copy link
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={async () => {
                    try {
                      const { emailed } = await resendInvite(inv.id)
                      if (emailed) toast.success(`Sent again to ${inv.email}. The old link no longer works.`)
                      else toast.error("New link ready, but the email couldn't be sent. Copy the link and send it yourself.")
                      refresh()
                    } catch (e) {
                      toast.error(errorText(e))
                    }
                  }}
                >
                  Send again
                </Button>
                <Button
                  variant="ghost"
                  className="min-h-11 text-muted-foreground hover:text-destructive"
                  onClick={() => run(() => deleteInvite({ data: { invite_id: inv.id } }), "Invite revoked")}
                >
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="surface rounded-lg p-4 sm:p-6">
        <h3 className="font-medium text-foreground">Members · {d.members.length}</h3>
        <ul className="mt-2 divide-y divide-border">
          {d.members.map((m) => {
            const name = m.profile?.display_name || m.profile?.handle || "Unknown user"
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar className="size-10 shrink-0">
                  {m.profile?.avatar_url && <AvatarImage src={m.profile.avatar_url} alt="" />}
                  <AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback>
                </Avatar>
                {(() => {
                  const body = (
                    <>
                      <span className="block truncate text-sm font-medium text-foreground">{name}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {role(m.role)}
                        {m.profile?.handle ? ` · @${m.profile.handle}` : ""}
                      </span>
                    </>
                  )
                  return m.profile?.handle ? (
                    <Link href={`/u/${m.profile.handle}`} className="min-h-11 min-w-40 flex-1 hover:[&>span:first-child]:text-primary">
                      {body}
                    </Link>
                  ) : (
                    <div className="min-w-40 flex-1">{body}</div>
                  )
                })()}
                {isOwner && m.role !== "owner" && (
                  <Select
                    value={m.role}
                    onValueChange={(v) =>
                      run(() => setMemberRole(m.id, v as "admin" | "member"), v === "admin" ? `${name} is now an admin` : `${name} is now a member`)
                    }
                  >
                    <SelectTrigger className="min-h-11 w-32" aria-label={`Role for ${name}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="member" className="min-h-11">Member</SelectItem>
                      <SelectItem value="admin" className="min-h-11">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                {canAdmin && m.role !== "owner" && m.id !== d.myMemberId && (
                  <ConfirmDialog
                    trigger={
                      <Button variant="ghost" className="min-h-11 text-muted-foreground hover:text-destructive">
                        Remove
                      </Button>
                    }
                    title={`Remove ${name} from ${d.org.name}?`}
                    description="They lose access to the organization and its rooms. You can invite them again later."
                    destructive
                    confirmLabel="Remove"
                    onConfirm={() => run(() => removeOrgMember({ data: { member_id: m.id } }), `${name} removed`)}
                  />
                )}
              </li>
            )
          })}
        </ul>
      </div>

      {!isOwner && <LeaveOrg d={d} onGone={onGone} />}
    </>
  )
}

function LeaveOrg({ d, onGone }: { d: Detail; onGone: () => void }) {
  // The server lets anyone but the owner remove their own membership.
  const mine = d.myMemberId
  if (!mine) return null
  return (
    <div className="flex justify-end">
      <ConfirmDialog
        trigger={
          <Button variant="outline" className="min-h-11">
            <LogOut className="size-4" aria-hidden /> Leave organization
          </Button>
        }
        title={`Leave ${d.org.name}?`}
        description="You'll lose access to its rooms. You'll need a new invite to come back."
        destructive
        confirmLabel="Leave"
        onConfirm={async () => {
          try {
            await removeOrgMember({ data: { member_id: mine } })
            toast.success(`You left ${d.org.name}`)
            onGone()
          } catch (e) {
            toast.error(errorText(e))
          }
        }}
      />
    </div>
  )
}

function InviteCard({ orgId, full, refresh }: { orgId: string; full: boolean; refresh: () => void }) {
  const [emails, setEmails] = useState("")
  const [inviteRole, setInviteRole] = useState<"member" | "admin">("member")
  const [busy, setBusy] = useState(false)
  const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!list.length) return
    setBusy(true)
    try {
      if (list.length === 1) {
        inviteToast(await inviteToOrg({ data: { org_id: orgId, email: list[0], role: inviteRole } }))
      } else {
        inviteToast(await bulkInviteMembers({ data: { org_id: orgId, emails: list, role: inviteRole } }))
      }
      setEmails("")
      refresh()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="surface space-y-4 rounded-lg p-4 sm:p-6">
      <div>
        <h3 className="flex items-center gap-2 font-medium text-foreground">
          <UserPlus className="size-4" aria-hidden /> Invite people
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">One address, or several separated by commas or new lines. Each person gets an email with their own link. Admins can invite and remove people.</p>
      </div>
      <Label htmlFor="invite-emails" className="sr-only">Email addresses</Label>
      <Textarea
        id="invite-emails"
        value={emails}
        onChange={(e) => setEmails(e.target.value)}
        placeholder={"name@example.com\nanother@example.com"}
        rows={3}
        disabled={full}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as "member" | "admin")}>
          <SelectTrigger className="min-h-11 w-full sm:w-36" aria-label="Role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="member" className="min-h-11">Member</SelectItem>
            <SelectItem value="admin" className="min-h-11">Admin</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" className="min-h-11" disabled={busy || full || !list.length}>
          {busy ? "Sending…" : list.length > 1 ? `Send ${list.length} invites` : "Send invite"}
        </Button>
      </div>
    </form>
  )
}
