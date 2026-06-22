"use client"

import { Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  RoleStep,
  RoleBadge,
  type AccountRole,
} from "@/components/auth/role-step"
import { toast } from "sonner"
import Link from "next/link"

function SignupPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirect = searchParams?.get("redirect")
  const [role, setRole] = useState<AccountRole | null>(null)
  const [displayName, setDisplayName] = useState("")
  const [handle, setHandle] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [dateOfBirth, setDateOfBirth] = useState("")
  const [orgType, setOrgType] = useState("educational_institution")
  const [loading, setLoading] = useState(false)

  const destination = redirect || (role === "reader" ? "/feed" : "/studio")

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      if (s?.user) router.replace(destination)
    })
    return () => data.subscription.unsubscribe()
  }, [router, destination])

  const onSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!role) return
    setLoading(true)
    const cleanHandle = handle.toLowerCase().replace(/[^a-z0-9_]/g, "")
    
    const metaData: Record<string, string> = { display_name: displayName, handle: cleanHandle, role }
    if (role === "organization") {
      metaData.org_name = displayName
      metaData.org_type = orgType
    } else if (dateOfBirth) {
      metaData.date_of_birth = dateOfBirth
    }
    
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: metaData,
      },
    })
    setLoading(false)
    if (error) toast.error(error.message)
    else toast.success("Account created. Welcome.")
  }

  const google = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    })
    if (error) toast.error("Google sign-in failed.")
  }

  const isAuthor = role === "creator"
  const isOrg = role === "organization"

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <main className="container-wide grid flex-1 place-items-center py-16">
        <div className="surface-elevated w-full max-w-sm rounded-lg p-8">
          {!role ? (
            <RoleStep mode="signup" onSelect={setRole} />
          ) : (
            <>
              <RoleBadge role={role} onChange={() => setRole(null)} />
              <h1 className="font-display text-3xl text-foreground">
                {isOrg ? "Create your organization" : isAuthor ? "Start your studio" : "Create your account"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {isOrg
                  ? "Set up your workspace and invite members."
                  : isAuthor
                  ? "It's free to write and publish."
                  : "Follow authors and shape the discourse."}
              </p>

              <Button
                type="button"
                variant="outline"
                className="mt-6 w-full"
                onClick={google}
              >
                Continue with Google
              </Button>
              <div className="my-5 flex items-center gap-3 text-xs tracking-wider text-muted-foreground uppercase">
                <span className="h-px flex-1 bg-border" />
                or
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={onSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="dn">
                    {isOrg ? "Organization Name" : isAuthor ? "Display name" : "Your name"}
                  </Label>
                  <Input
                    id="dn"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </div>
                {isOrg && (
                  <div>
                    <Label htmlFor="orgType">Organization Type</Label>
                    <select
                      id="orgType"
                      required
                      value={orgType}
                      onChange={(e) => setOrgType(e.target.value)}
                      className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 mt-1"
                    >
                      <option value="educational_institution">Educational Institution</option>
                      <option value="business">Business</option>
                      <option value="standard">Standard</option>
                    </select>
                  </div>
                )}
                {!isOrg && (
                  <div>
                    <Label htmlFor="dob">Date of Birth</Label>
                    <Input
                      id="dob"
                      type="date"
                      required
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="mt-1 block w-full"
                    />
                  </div>
                )}
                <div>
                  <Label htmlFor="hd">Handle</Label>
                  <Input
                    id="hd"
                    required
                    placeholder={
                      isOrg ? "e.g. mit_media_lab" : isAuthor ? "e.g. ada_lovelace" : "Pick a username"
                    }
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="em">Email</Label>
                  <Input
                    id="em"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="pw">Password</Label>
                  <Input
                    id="pw"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Creating…" : "Create account"}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                Already here?{" "}
                <Link href="/login" className="text-foreground underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupPageContent />
    </Suspense>
  )
}
