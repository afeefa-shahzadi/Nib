// Plain transactional HTML for the two DMCA notifications. [human-legal-verify]
// the wording before launch. Kept as pure builders so the actions stay testable.
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

export function authorDisabledEmail(opts: { pieceTitle: string; counterUrl: string }) {
  return {
    subject: "Your piece was disabled following a copyright claim",
    html: `<p>We received a copyright notice concerning your piece
<strong>${esc(opts.pieceTitle)}</strong>, which we have disabled while we review it.</p>
<p>If you believe this was a mistake or misidentification, you may file a
counter-notice here:</p>
<p><a href="${esc(opts.counterUrl)}">${esc(opts.counterUrl)}</a></p>
<p>This is not legal advice. [human-legal-verify]</p>`,
  }
}

export function complainantCounterEmail(opts: {
  pieceTitle: string
  statement: string
  contact: string
}) {
  return {
    subject: "A counter-notice was filed for your copyright claim",
    html: `<p>The author of <strong>${esc(opts.pieceTitle)}</strong> has filed a
counter-notice in response to your claim.</p>
<p><strong>Their statement:</strong><br>${esc(opts.statement)}</p>
<p><strong>Their contact details:</strong><br>${esc(opts.contact)}</p>
<p>Unless we receive notice that you have filed an action seeking a court order,
the content may be restored after the statutory period. [human-legal-verify]</p>`,
  }
}
