import type { Metadata } from "next"
export const metadata: Metadata = {
  title: "Network — Studio · Nib",

  openGraph: {
    title: "Network — Studio · Nib",

    url: "/studio/network",
  },
  alternates: {
    canonical: "/studio/network",
  },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
