import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Sign in — Mycelium",
  description: "Sign in to your Mycelium studio.",
  openGraph: {
    title: "Sign in — Mycelium",
    description: "Sign in to your Mycelium studio.",
    url: "/login",
  },
  alternates: {
    canonical: "/login",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
