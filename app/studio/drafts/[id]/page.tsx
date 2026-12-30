import { MyceliumComposer } from "@/components/composer/mycelium-composer"

export const metadata = { title: "Edit piece — Studio · Nib" }

export default async function DraftEditorPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <MyceliumComposer pieceId={id} />
}
