import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Feed — Mycelium",
  description:
    "Latest pieces from authors you follow and the broader Mycelium network.",
  openGraph: {
    title: "Feed — Mycelium",
    description: "Latest pieces from authors you follow.",
    url: "/feed",
  },
  alternates: {
    canonical: "/feed",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
