import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Reset password — Mycelium",
  description: "Recover your Mycelium account.",
  openGraph: {
    title: "Reset password — Mycelium",
    description: "Recover your Mycelium account.",
    url: "/forgot-password",
  },
  alternates: {
    canonical: "/forgot-password",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
