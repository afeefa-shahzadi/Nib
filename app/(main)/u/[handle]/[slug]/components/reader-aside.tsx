import Link from "next/link"
import { List, Link2, ArrowUpRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { TipJar } from "@/components/tip-jar"
import { ClapButton } from "@/components/clap-button"
import { FollowButton } from "@/components/follow-button"
import {
  PieceData,
  AuthorData,
  BranchData,
  RelatedPiece,
} from "@/lib/types/content"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

interface ReaderAsideProps {
  piece: PieceData
  author: AuthorData | null
  headings: Array<{ id: string; text: string }>
  branches: BranchData[]
  related: RelatedPiece[]
  authed: boolean
  isAuthor?: boolean
  tipRef: React.RefObject<HTMLDivElement | null>
  onSignInRequired: () => void
  isMobileSheet?: boolean
  variant?: "desktop" | "mobile-sheet" | "mobile-footer"
}

export function ReaderAside({
  piece,
  author,
  headings,
  branches,
  related,
  authed,
  isAuthor,
  tipRef,
  onSignInRequired,
  isMobileSheet,
  variant = "desktop",
}: ReaderAsideProps) {
  const effectiveVariant = isMobileSheet ? "mobile-sheet" : variant
  const showOutline =
    effectiveVariant === "desktop" || effectiveVariant === "mobile-sheet"
  const showBranches =
    effectiveVariant === "desktop" || effectiveVariant === "mobile-sheet"
  const showAuthor =
    effectiveVariant === "desktop" || effectiveVariant === "mobile-footer"
  const showTipJar =
    effectiveVariant === "desktop" || effectiveVariant === "mobile-footer"
  const showRelated =
    effectiveVariant === "desktop" || effectiveVariant === "mobile-footer"
  const showTipText =
    effectiveVariant === "desktop" || effectiveVariant === "mobile-footer"
  const showClap = effectiveVariant === "desktop"

  return (
    <aside className="space-y-6">
      {/* Outline */}
      {showOutline && headings.length > 0 && (
        <div className="surface top-24 rounded-md p-5">
          <p className="mb-3 flex items-center gap-1 text-xs tracking-wider text-muted-foreground uppercase">
            <List className="size-3" /> On this page
          </p>
          <nav aria-label="In-page outline" className="space-y-1.5">
            {headings.map((h) => (
              <Link
                key={h.id}
                href={`#${h.id}`}
                className="block text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {h.text}
              </Link>
            ))}
          </nav>
        </div>
      )}

      {showAuthor && author && (
        <div className="surface rounded-md p-5">
          <p className="text-xs tracking-wider text-muted-foreground uppercase">
            Author
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Avatar className="h-10 w-10">
              <AvatarImage src={author.avatar_url as string} />
              <AvatarFallback>{author.display_name.charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="flex flex-col">
              <p className="font-display text-lg leading-tight text-foreground">
                <Link
                  href={`/u/${author.handle}`}
                  className="group flex items-center text-foreground hover:text-primary"
                >
                  {author.display_name}
                  <ArrowUpRight className="ml-1 hidden size-3 group-hover:block group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </Link>
              </p>
              <span className="text-xs text-muted-foreground">@{author.handle}</span>
            </div>
          </div>
          {author.bio && (
            <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">
              {author.bio}
            </p>
          )}
          <div className="mt-4 flex flex-col gap-2">
            {!isAuthor && (
              <FollowButton authorId={piece.author_id} authorHandle={author.handle} size="default" className="w-full" />
            )}
            <Button asChild size="sm" variant="outline" className="w-full">
              <Link href={`/u/${author.handle}`}>See all pieces →</Link>
            </Button>
          </div>
        </div>
      )}

      {showTipJar && author && (
        <div ref={tipRef}>
          <TipJar
            authorId={piece.author_id}
            authorName={author.display_name}
            contentObjectId={piece.id}
          />
        </div>
      )}

      {showClap && (
        <div className="block">
          <ClapButton
            pieceId={piece.id}
            authed={authed}
            disabled={isAuthor}
            onSignInRequired={onSignInRequired}
          />
        </div>
      )}

      {showBranches && (
        <div className="surface rounded-md p-5">
          <p className="mb-3 text-xs tracking-wider text-muted-foreground uppercase">
            Branches
          </p>
          {branches.length === 0 && (
            <p className="text-sm text-muted-foreground">No branches yet.</p>
          )}
          <ul className="space-y-3">
            {branches.map((b) => {
              const gated = b.visibility !== "public" && !authed
              return (
                <li key={b.id}>
                  <p className="text-xs tracking-wider text-primary uppercase">
                    {b.branch_type}
                  </p>
                  <p className="mt-1 text-sm text-foreground">
                    {b.purpose ?? b.summary ?? "Untitled branch"}
                  </p>
                  {gated && (
                    <Link
                      href="/login"
                      className="mt-1 inline-block text-xs text-muted-foreground hover:text-foreground"
                    >
                      Sign in to read →
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {showRelated && related.length > 0 && (
        <div className="surface rounded-md p-5">
          <p className="mb-3 inline-flex items-center gap-1 text-xs tracking-wider text-muted-foreground uppercase">
            <Link2 className="size-3" /> Related
          </p>
          <ul className="space-y-3">
            {related.map((r) => (
              <li key={r.id}>
                <p className="text-[10px] tracking-wider text-primary uppercase">
                  {r.type}
                </p>
                <Link
                  href={`/u/${r.handle}/${r.slug}`}
                  className="mt-0.5 block text-sm text-foreground hover:text-primary"
                >
                  {r.title}
                </Link>
                {r.summary && (
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {r.summary}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {showTipText && (
        <p className="px-1 text-[11px] text-muted-foreground/70">
          Tip: press{" "}
          <kbd className="rounded bg-muted px-1 py-0.5 text-[10px]">1</kbd>–
          <kbd className="rounded bg-muted px-1 py-0.5 text-[10px]">5</kbd> to
          switch reading modes.
        </p>
      )}
    </aside>
  )
}
