import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Analytics — Studio · Mycelium",

  openGraph: {
    title: "Analytics — Studio · Mycelium",

    url: "/studio/analytics",
  },
  alternates: {
    canonical: "/studio/analytics",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
