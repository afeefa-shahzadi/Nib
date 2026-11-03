import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Debates — Nib",

  openGraph: {
    title: "Debates — Nib",

    url: "/studio/debates",
  },
  alternates: {
    canonical: "/studio/debates",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
