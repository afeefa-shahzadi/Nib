"use client"

// Imported from a client module so it resolves to the same react-query copy as
// app/providers.tsx; the server-graph import could pick another instance and
// SSR then failed with "No QueryClient set".
export { HydrationBoundary } from "@tanstack/react-query"
