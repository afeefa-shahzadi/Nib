import { useQuery } from "@tanstack/react-query"
import { getMyPlan } from "@/actions/subscriptions"

export function useMyPlan() {
  const fn = getMyPlan
  const q = useQuery({
    queryKey: ["my-plan"],
    queryFn: () => fn(),
    staleTime: 60_000,
  })
  // Free until the server says otherwise, so nothing flashes as locked while loading.
  const launchFree = q.data?.launchFree ?? true
  const plan = q.data?.plan ?? "free"
  return {
    plan,
    hasStudio: launchFree || plan === "studio" || plan === "org",
    hasOrg: launchFree || plan === "org",
    subscription: q.data?.subscription ?? null,
    launchFree,
    loading: q.isLoading,
    refetch: q.refetch,
  }
}
