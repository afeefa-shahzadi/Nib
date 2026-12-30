/** The same information as a chart or diagram, as text anyone can open. */
export function TextAlternative({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="mt-2 w-full text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground hover:text-foreground">{label}</summary>
      <div className="mt-2 overflow-x-auto">{children}</div>
    </details>
  )
}
