"use client"

import { useState, useEffect } from "react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { listComments, postComment } from "@/actions/comments"
import { supabase } from "@/lib/supabase/client"
import { toast } from "sonner"
import Link from "next/link"
import { sanitize } from "./block-renderer"
import { CommentEditor } from "./composer/comment-editor"
import { BookOpen } from "lucide-react"

type CommentData = {
  id: string
  body: string
  created_at: string
  parent_id?: string | null
  author?: { handle: string; display_name: string } | null
  sources?: { title: string; url: string }[] | null
}

export function CommentsSheet({
  pieceId,
  open,
  onOpenChange,
  authed,
}: {
  pieceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  authed: boolean
}) {
  const [comments, setComments] = useState<CommentData[]>([])
  const [loading, setLoading] = useState(false)
  const [prevOpen, setPrevOpen] = useState(open)
  const [body, setBody] = useState("")
  const [posting, setPosting] = useState(false)
  const [replyingTo, setReplyingTo] = useState<string | null>(null)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setLoading(true)
    }
  }

  useEffect(() => {
    let active = true
    if (open) {
      listComments({ data: { piece_id: pieceId } })
        .then((data) => {
          if (active) setComments(data as unknown as CommentData[])
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false)
        })
        
      const channel = supabase
        .channel(`comments:${pieceId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "piece_responses",
            filter: `piece_id=eq.${pieceId}`,
          },
          () => {
            listComments({ data: { piece_id: pieceId } }).then((data) => {
              if (active) setComments(data as unknown as CommentData[])
            })
          }
        )
        .subscribe()
        
      return () => {
        active = false
        supabase.removeChannel(channel)
      }
    }
  }, [open, pieceId])

  async function submit(parentId?: string) {
    if (!body.trim()) return
    setPosting(true)
    const val = body.trim()
    try {
      await postComment({ data: { piece_id: pieceId, body: val, parent_id: parentId } })
      setBody("")
      setReplyingTo(null)
      const refreshed = await listComments({ data: { piece_id: pieceId } }) as unknown as CommentData[]
      setComments(refreshed)
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Error posting comment")
    } finally {
      setPosting(false)
    }
  }

  const rootComments = comments.filter(c => !c.parent_id)
  const childrenMap = new Map<string, CommentData[]>()
  for (const c of comments) {
    if (c.parent_id) {
      if (!childrenMap.has(c.parent_id)) childrenMap.set(c.parent_id, [])
      childrenMap.get(c.parent_id)!.push(c)
    }
  }

  function renderComment(c: CommentData, depth: number = 0) {
    const children = childrenMap.get(c.id) || []
    return (
      <div key={c.id} className={`space-y-1 ${depth > 0 ? "ml-4 pl-4 border-l border-border" : ""}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm text-foreground">
              {c.author ? (
                <Link href={`/u/${c.author.handle}`} className="hover:underline">
                  {c.author.display_name}
                </Link>
              ) : (
                "Anonymous"
              )}
            </span>
            <span className="text-xs text-muted-foreground">
              {new Date(c.created_at).toLocaleDateString()}
            </span>
          </div>
          {authed && (
            <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => {
                setReplyingTo(replyingTo === c.id ? null : c.id)
                setBody("")
            }}>
                {replyingTo === c.id ? "Cancel" : "Reply"}
            </Button>
          )}
        </div>
        <div 
          className="text-sm text-foreground/90 whitespace-pre-wrap prose prose-sm dark:prose-invert max-w-none prose-p:my-1" 
          dangerouslySetInnerHTML={{ __html: sanitize(c.body) }}
        />
        
        {c.sources && c.sources.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground/60 select-none">
            {c.sources.map((s, idx) => (
              <a
                key={idx}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                title={s.title}
                className="hover:text-foreground hover:underline transition-colors flex items-center gap-1"
              >
                <BookOpen className="size-3" />
                [{idx + 1}] {s.title}
              </a>
            ))}
          </div>
        )}
        
        {replyingTo === c.id && (
           <div className="pt-2">
              <CommentEditor
                placeholder="Write a reply..."
                value={body}
                onChange={(html) => setBody(html)}
                onSubmit={() => submit(c.id)}
                disabled={posting}
              />
              <div className="flex justify-end gap-2 mt-2">
                <Button variant="ghost" size="sm" onClick={() => { setReplyingTo(null); setBody("") }}>Cancel</Button>
                <Button size="sm" disabled={!body.trim() || posting} onClick={() => submit(c.id)}>
                  {posting ? "Posting..." : "Reply"}
                </Button>
              </div>
           </div>
        )}
        
        {children.length > 0 && (
          <div className="mt-3 space-y-4">
             {children.map(child => renderComment(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md flex flex-col h-full border-l border-border bg-background">
        <SheetHeader className="pb-4 border-b border-border">
          <SheetTitle className="font-display">Responses</SheetTitle>
        </SheetHeader>
        
        <div className="flex-1 overflow-y-auto py-4 space-y-6">
          {loading ? (
            <p className="text-sm text-muted-foreground text-center">Loading...</p>
          ) : comments.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center">No responses yet. Be the first!</p>
          ) : (
            rootComments.map(c => renderComment(c, 0))
          )}
        </div>

        <div className="pt-4 border-t border-border mt-auto">
          {authed ? (
            <div className="space-y-3">
              <CommentEditor
                placeholder={replyingTo ? "Write a reply above..." : "What are your thoughts?"}
                value={!replyingTo ? body : ""}
                onChange={(html) => { if (!replyingTo) setBody(html) }}
                onSubmit={() => submit()}
                disabled={!!replyingTo || posting}
              />
              <div className="flex justify-end">
                <Button size="sm" disabled={!!replyingTo || !body.trim() || posting} onClick={() => submit()}>
                  {posting && !replyingTo ? "Posting..." : "Respond"}
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center">
              Sign in to leave a response.
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
