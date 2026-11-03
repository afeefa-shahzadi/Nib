import { AccessMode } from "@/lib/types/content"

export const ACCESS_INFO: Record<AccessMode, { label: string; hint: string }> = {
  public: { label: "Public", hint: "Anyone can read; signing in lets them reply" },
  members: { label: "Members", hint: "Anyone with an active membership of yours" },
  tier: { label: "One tier", hint: "Only members of the tier you pick" },
  invite: { label: "Invite only", hint: "People you pick from your follows" },
  org: { label: "Organization", hint: "Only members of your organization" },
}
