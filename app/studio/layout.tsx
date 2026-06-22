import type { Metadata } from "next"
import StudioLayoutClient from "./layout-client"

export const metadata: Metadata = {
  title: "Studio — Mycelium",

  openGraph: {
    title: "Studio — Mycelium",

    url: "/studio",
  },
  alternates: {
    canonical: "/studio",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <StudioLayoutClient>{children}</StudioLayoutClient>
}
