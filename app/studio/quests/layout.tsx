import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Daily Quests — Studio · Mycelium",

  openGraph: {
    title: "Daily Quests — Studio · Mycelium",

    url: "/studio/quests",
  },
  alternates: {
    canonical: "/studio/quests",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
