const PAGE = 1000 // the API returns at most this many rows a request, without saying it stopped

type Page = PromiseLike<{ data: unknown[] | null; error: unknown }>

// Reads every row, page by page, and throws rather than hand back part of an export.
// The query must have a stable order, or rows can repeat or go missing between pages.
export async function fetchAll<T = Record<string, unknown>>(page: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...((data ?? []) as T[]))
    if ((data?.length ?? 0) < PAGE) return rows
  }
}

// Same, for rows belonging to a list of parents: long id lists don't fit in one request's address.
export async function fetchAllFor<T = Record<string, unknown>>(
  ids: string[],
  page: (ids: string[], from: number, to: number) => Page
): Promise<T[]> {
  const rows: T[] = []
  for (let i = 0; i < ids.length; i += 100) rows.push(...(await fetchAll<T>((from, to) => page(ids.slice(i, i + 100), from, to))))
  return rows
}
