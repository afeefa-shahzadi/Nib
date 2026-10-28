import type { Metadata } from "next"
import { Fraunces, Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google"
import { Toaster } from "@/components/ui/sonner"
import { Providers } from "./providers"
import { CookieConsent } from "@/components/cookie-consent"
import "./globals.css"

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  axes: ["opsz"],
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
})

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-reading",
  display: "swap",
})

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  ),
  title: "Mycelium — Adaptive publishing for serious creators",
  description:
    "Adaptive publishing for serious creators. Write once, publish as article, summary, lesson, debate, or bundle — from one structured source.",
  authors: [{ name: "Mycelium" }],
  openGraph: {
    siteName: "Mycelium",
    type: "website",
  },
  twitter: {
    card: "summary",
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${fraunces.variable} ${jetbrainsMono.variable} ${sourceSerif.variable}`}
    >
      <body>
        <Providers>{children}</Providers>
        <CookieConsent />
        <Toaster richColors closeButton />
      </body>
    </html>
  )
}
