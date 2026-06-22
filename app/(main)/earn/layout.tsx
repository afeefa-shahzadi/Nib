import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Earn — Mycelium",
  description:
    "How to earn money and reputation by writing and curating on Mycelium.",
  openGraph: {
    title: "Earn — Mycelium",
    description:
      "How to earn money and reputation by writing and curating on Mycelium.",
    url: "/earn",
  },
  alternates: {
    canonical: "/earn",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
