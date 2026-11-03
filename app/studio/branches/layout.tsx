import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Branches — Nib",

  openGraph: {
    title: "Branches — Nib",

    url: "/studio/branches",
  },
  alternates: {
    canonical: "/studio/branches",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
