import type { Metadata } from "next"
import { getMyRole } from "@/actions/content/profile"
import { AdminNav } from "./admin-nav"

export const metadata: Metadata = { title: "Admin — Nib", robots: { index: false } }

// Every page and action checks the role itself; this only decides whether to show the menu.
export default async function Layout({ children }: { children: React.ReactNode }) {
  const { primary } = await getMyRole()
  return (
    <>
      {primary === "admin" && <AdminNav />}
      {children}
    </>
  )
}
