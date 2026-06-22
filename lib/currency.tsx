"use client"
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"

// Actual approximate conversion rates.
// 1 INR = X foreign units.
export const FX: Record<
  string,
  { symbol: string; rate: number; label: string; locale: string }
> = {
  INR: { symbol: "₹", rate: 1, label: "Indian Rupee", locale: "en-IN" },
  USD: { symbol: "$", rate: 0.012, label: "US Dollar", locale: "en-US" },
  EUR: { symbol: "€", rate: 0.011, label: "Euro", locale: "de-DE" },
  GBP: { symbol: "£", rate: 0.0094, label: "British Pound", locale: "en-GB" },
  AED: { symbol: "د.إ", rate: 0.044, label: "UAE Dirham", locale: "ar-AE" },
  SGD: {
    symbol: "S$",
    rate: 0.016,
    label: "Singapore Dollar",
    locale: "en-SG",
  },
  AUD: {
    symbol: "A$",
    rate: 0.018,
    label: "Australian Dollar",
    locale: "en-AU",
  },
  CAD: { symbol: "C$", rate: 0.016, label: "Canadian Dollar", locale: "en-CA" },
  JPY: { symbol: "¥", rate: 1.88, label: "Japanese Yen", locale: "ja-JP" },
  CHF: { symbol: "CHF", rate: 0.0108, label: "Swiss Franc", locale: "de-CH" },
  NZD: {
    symbol: "NZ$",
    rate: 0.0195,
    label: "New Zealand Dollar",
    locale: "en-NZ",
  },
  SEK: { symbol: "kr", rate: 0.125, label: "Swedish Krona", locale: "sv-SE" },
  NOK: { symbol: "kr", rate: 0.126, label: "Norwegian Krone", locale: "nb-NO" },
  MXN: { symbol: "$", rate: 0.2, label: "Mexican Peso", locale: "es-MX" },
  BRL: { symbol: "R$", rate: 0.063, label: "Brazilian Real", locale: "pt-BR" },
  ZAR: {
    symbol: "R",
    rate: 0.225,
    label: "South African Rand",
    locale: "en-ZA",
  },
}

export type CurrencyCode = keyof typeof FX

// Insight Points → INR conversion. 100 IP = ₹10 (10 paise per point).
export const IP_PER_RUPEE = 10 // 10 IP = ₹1
export const PAYOUT_MIN_INR = 400 // ₹400 minimum payout

function detectFromTimezone(): CurrencyCode {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""
    if (tz.startsWith("Asia/Kolkata") || tz.startsWith("Asia/Calcutta"))
      return "INR"
    if (tz.startsWith("America/")) {
      if (tz.includes("Toronto") || tz.includes("Vancouver")) return "CAD"
      if (tz.includes("Mexico")) return "MXN"
      if (tz.includes("Sao_Paulo") || tz.includes("Fortaleza")) return "BRL"
      return "USD"
    }
    if (tz.startsWith("Europe/London")) return "GBP"
    if (tz.startsWith("Europe/Zurich")) return "CHF"
    if (tz.startsWith("Europe/Stockholm")) return "SEK"
    if (tz.startsWith("Europe/Oslo")) return "NOK"
    if (tz.startsWith("Europe/")) return "EUR"
    if (tz.startsWith("Asia/Dubai")) return "AED"
    if (tz.startsWith("Asia/Singapore")) return "SGD"
    if (tz.startsWith("Australia/")) return "AUD"
    if (tz.startsWith("Pacific/Auckland")) return "NZD"
    if (tz.startsWith("Asia/Tokyo")) return "JPY"
    if (tz.startsWith("Africa/Johannesburg")) return "ZAR"
  } catch {}
  return "INR"
}

type Ctx = { code: CurrencyCode; set: (c: CurrencyCode) => void }
const CurrencyCtx = createContext<Ctx>({ code: "INR", set: () => {} })

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [code, setCode] = useState<CurrencyCode>("INR")
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const saved = (typeof window !== "undefined" &&
        localStorage.getItem("currency")) as CurrencyCode | null
      setCode(saved && FX[saved] ? saved : detectFromTimezone())
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  const set = (c: CurrencyCode) => {
    setCode(c)
    try {
      localStorage.setItem("currency", c)
    } catch {}
  }
  const value = useMemo(() => ({ code, set }), [code])
  return <CurrencyCtx.Provider value={value}>{children}</CurrencyCtx.Provider>
}

export function useCurrency() {
  return useContext(CurrencyCtx)
}

// Format a price given in INR (rupees, not paise) into the active currency.
export function formatINR(rupees: number, code: CurrencyCode = "INR"): string {
  const fx = FX[code] ?? FX.INR
  const amount = rupees * fx.rate
  const fraction = code === "JPY" ? 0 : 2
  try {
    return new Intl.NumberFormat(fx.locale, {
      style: "currency",
      currency: code,
      maximumFractionDigits: fraction,
      minimumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `${fx.symbol}${amount.toFixed(fraction)}`
  }
}

export function formatPaise(paise: number, code: CurrencyCode = "INR"): string {
  return formatINR(paise / 100, code)
}
