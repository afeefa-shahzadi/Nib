import { BRAND_NAME, SITE_URL } from "@/lib/brand"
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
  Tailwind,
} from "react-email"

interface NibDispatchProps {
  authorName: string
  authorAvatar?: string
  pieceTitle: string
  pieceSummary: string
  pieceUrl: string
  unsubscribeUrl?: string
}

export const NibDispatchEmail = ({
  authorName = "Author",
  authorAvatar,
  pieceTitle = "Untitled Piece",
  pieceSummary = "This is a summary of the piece...",
  pieceUrl = SITE_URL,
  unsubscribeUrl = "#",
}: NibDispatchProps) => {
  const previewText = `${authorName} published: ${pieceTitle}`

  return (
    <Html>
      <Head />
      <Preview>{previewText}</Preview>
      <Tailwind>
        <Body className="mx-auto my-auto bg-white px-2 font-sans">
          <Container className="mx-auto my-10 max-w-116.25 rounded-lg border border-solid border-[#eaeaea] p-5">
            <Section className="mt-4 mb-4">
              <Img
                src="https://raw.githubusercontent.com/lucide-icons/lucide/main/icons/sparkles.svg"
                width="24"
                height="24"
                alt={BRAND_NAME}
                className="mx-auto my-0"
              />
            </Section>

            {authorAvatar && (
              <Section className="mt-6">
                <Img
                  src={authorAvatar}
                  width="48"
                  height="48"
                  alt={authorName}
                  className="mx-auto my-0 rounded-full"
                />
              </Section>
            )}

            <Heading className="mx-0 my-4 p-0 text-center font-serif text-[24px] font-normal text-black">
              {pieceTitle}
            </Heading>

            <Text className="mb-6 text-center text-[14px] leading-6 text-[#666666]">
              By <strong>{authorName}</strong>
            </Text>

            <Hr className="mx-0 my-6.5 w-full border border-solid border-[#eaeaea]" />

            <Text className="text-[16px] leading-6.5 text-black">
              {pieceSummary}
            </Text>

            <Section className="mt-8 mb-8 text-center">
              <Link
                href={pieceUrl}
                className="inline-block rounded-md bg-black px-6 py-3 text-center text-[14px] font-semibold text-white no-underline"
              >
                Read on {BRAND_NAME}
              </Link>
            </Section>

            <Hr className="mx-0 my-6.5 w-full border border-solid border-[#eaeaea]" />

            <Text className="text-center text-[12px] leading-6 text-[#aaaaaa]">
              Sent via <strong>{BRAND_NAME}</strong>. You are receiving this because
              you follow {authorName}.
              <br />
              <Link
                href={unsubscribeUrl}
                className="text-[#aaaaaa] underline"
              >
                Unsubscribe
              </Link>
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  )
}

export default NibDispatchEmail
