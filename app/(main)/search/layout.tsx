import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Search — Mycelium",
  description:
    "Search for pieces, authors, and topics across the Mycelium network.",
  openGraph: {
    title: "Search — Mycelium",
    description:
      "Search for pieces, authors, and topics across the Mycelium network.",
    url: "/search",
  },
  alternates: {
    canonical: "/search",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
