"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

const LINKS = [
  { href: "/admin/users", label: "Users" },
  { href: "/admin/moderation", label: "Moderation" },
  { href: "/admin/payouts", label: "Payouts" },
  { href: "/admin/waitlist", label: "Waitlist" },
  { href: "/admin/audit", label: "Audit log" },
]

export function AdminNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="Admin" className="border-b border-border">
      <div className="mx-auto flex w-full max-w-350 flex-wrap items-center gap-x-2 px-4 py-2 md:px-6">
        <Link href="/studio" className="inline-flex min-h-11 items-center px-2 text-sm text-muted-foreground hover:text-foreground">
          Back to studio
        </Link>
        {LINKS.map((l) => {
          const active = pathname === l.href
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-md px-2 text-sm",
                active ? "font-semibold text-foreground underline underline-offset-8" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {l.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
