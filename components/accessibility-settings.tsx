"use client"
import { useState } from "react"
import { ShieldCheck, Loader2, Accessibility } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { supabase } from "@/lib/supabase/client"
import { toast } from "sonner"
import { verifyDisabilityDocuments } from "@/actions/accessibility"

export function AccessibilitySettings() {
  const [type, setType] = useState<"visual" | "cognitive" | "hearing" | "motor" | "">("")
  const [docFile, setDocFile] = useState<File | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)

  const handleVerify = async () => {
    if (!type) {
      toast.error("Please select a disability type.")
      return
    }
    if (!docFile || !photoFile) {
      toast.error("Please provide both an original document and a full picture of yourself.")
      return
    }

    setUploading(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error("Not authenticated")

      const ts = Date.now()
      const docPath = `${user.id}/doc-${ts}-${docFile.name}`
      const photoPath = `${user.id}/photo-${ts}-${photoFile.name}`

      const { error: err1 } = await supabase.storage.from("verifications").upload(docPath, docFile)
      if (err1) throw err1

      const { error: err2 } = await supabase.storage.from("verifications").upload(photoPath, photoFile)
      if (err2) throw err2

      const { data: docUrlData, error: err3 } = await supabase.storage.from("verifications").createSignedUrl(docPath, 60)
      if (err3) throw err3

      const { data: photoUrlData, error: err4 } = await supabase.storage.from("verifications").createSignedUrl(photoPath, 60)
      if (err4) throw err4

      toast.info("Documents uploaded. AI is verifying...")

      const result = await verifyDisabilityDocuments({
        type: type as "visual" | "cognitive" | "hearing" | "motor",
        documentUrl: docUrlData.signedUrl,
        photoUrl: photoUrlData.signedUrl,
      })

      if (result.success && result.valid) {
        toast.success("Verification successful! " + result.reason)
        // Optionally refresh profile
        window.location.reload()
      } else if (result.success && !result.valid) {
        toast.error("Verification failed: " + result.reason)
      } else {
        toast.error(result.error || "Failed to verify.")
      }

      // Cleanup
      await supabase.storage.from("verifications").remove([docPath, photoPath])
    } catch (e: unknown) {
      if (e instanceof Error) {
        toast.error(e.message || "Failed to verify")
      } else {
        toast.error("Failed to verify")
      }
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="surface-elevated space-y-4 rounded-md p-6">
      <div>
        <p className="font-medium text-foreground flex items-center gap-2">
          <Accessibility className="size-4" /> Request Accessibility Features
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload an original medical document/permit and a clear photo of yourself to unlock premium accessibility features (e.g. unlimited AI voice listening) for free. Our AI will automatically verify these documents. Documents are processed statelessly and deleted immediately after verification.
        </p>
      </div>

      <div className="space-y-4 mt-4">
        <div>
          <Label>Disability Category</Label>
          <Select value={type} onValueChange={(val: "visual" | "cognitive" | "hearing" | "motor" | "") => setType(val)}>
            <SelectTrigger className="w-full mt-1">
              <SelectValue placeholder="Select impairment type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="visual">Visual Impairment (Free unlimited AI Voice)</SelectItem>
              <SelectItem value="cognitive">Cognitive Impairment (Free ELI5 AI Summaries)</SelectItem>
              <SelectItem value="hearing">Hearing Impairment (Free Video/Audio Transcripts)</SelectItem>
              <SelectItem value="motor">Motor Impairment (Free Unlimited Voice Dictation)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label>Original Document (Medical Certificate, ID, etc.)</Label>
          <Input 
            type="file" 
            accept="image/*" 
            onChange={(e) => setDocFile(e.target.files?.[0] || null)}
            className="mt-1"
          />
        </div>

        <div>
          <Label>Full Photo of Yourself</Label>
          <Input 
            type="file" 
            accept="image/*" 
            onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
            className="mt-1"
          />
        </div>

        <Button onClick={handleVerify} disabled={uploading}>
          {uploading ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" /> Verifying...
            </>
          ) : (
            <>
              <ShieldCheck className="mr-2 size-4" /> Verify & Unlock
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
