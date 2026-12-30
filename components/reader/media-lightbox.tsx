"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useReturnFocus } from "@/hooks/use-return-focus"

export function MediaLightbox({
  open,
  onClose,
  label = "Enlarged view",
  children,
}: {
  open: boolean
  onClose: () => void
  label?: string
  children: React.ReactNode
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <LightboxContent label={label} onClose={onClose}>{children}</LightboxContent>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function LightboxContent({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const returnFocus = useReturnFocus({})
  return (
    <DialogPrimitive.Content
      aria-describedby={undefined}
      {...returnFocus}
      className="fixed inset-0 z-200 flex animate-in items-center justify-center bg-black/80 backdrop-blur-sm duration-200 fade-in focus:outline-none"
      onClick={onClose}
    >
      <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
      <Button
        size="icon"
        variant="ghost"
        className="absolute top-4 right-4 z-10 size-11 rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        onClick={onClose}
        aria-label="Close"
      >
        <X className="size-5" />
      </Button>
      <div className="relative max-h-[90vh] max-w-[90vw] overflow-auto rounded-lg" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </DialogPrimitive.Content>
  )
}
