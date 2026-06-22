import { useQuery } from "@tanstack/react-query"
import { getMyRole } from "@/actions/content"

export type StudioRole = "reader" | "creator" | "admin"

export function useMyRole(): {
  role: StudioRole | null
  isAuthor: boolean
  loading: boolean
} {
  const fetchRole = getMyRole
  const { data, isLoading } = useQuery({
    queryKey: ["my-role"],
    queryFn: () => fetchRole(),
    staleTime: 5 * 60 * 1000,
  })
  const role = (data?.primary ?? null) as StudioRole | null
  return {
    role,
    isAuthor: role === "creator" || role === "admin",
    loading: isLoading,
  }
}
