import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Content graph — Nib",

  openGraph: {
    title: "Content graph — Nib",

    url: "/studio/graph",
  },
  alternates: {
    canonical: "/studio/graph",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
