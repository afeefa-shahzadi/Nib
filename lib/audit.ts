// Plain words for each moderation_actions.action, for the admin audit log.
export const AUDIT_ACTIONS: Record<string, string> = {
  suspended: "Suspended",
  banned: "Banned",
  restriction_lifted: "Access restored",
  appeal_denied: "Appeal denied",
  strike: "Strike",
  takedown_archived: "Piece unpublished",
  takedown_deleted: "Piece deleted",
  restored: "Piece restored",
  comment_removed: "Response or message removed",
  dismissed: "Report dismissed",
  dmca_disable: "Copyright removal",
  dmca_restore: "Copyright restore",
}
