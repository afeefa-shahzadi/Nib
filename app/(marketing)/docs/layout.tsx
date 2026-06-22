import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Docs — Mycelium",
  description:
    "Everything about Mycelium — concepts, composer, modes, branches, bundles, monetization. With live interactive demos.",
  openGraph: {
    title: "Docs — Mycelium",
    description: "Learn Mycelium with interactive demos and worked examples.",
    url: "/docs",
  },
  alternates: {
    canonical: "/docs",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
