import { mergeAttributes, Node } from "@tiptap/core"
import { ReactNodeViewRenderer, NodeViewWrapper } from "@tiptap/react"
import Link from "next/link"

export interface MentionOptions {
  HTMLAttributes: Record<string, unknown>
}

export const MentionNode = Node.create<MentionOptions>({
  name: "mention",
  group: "inline",
  inline: true,
  selectable: false,
  atom: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    }
  },

  addAttributes() {
    return {
      id: { default: null },
      label: { default: null },
      href: { default: null },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-type="mention"]',
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(
        { "data-type": "mention" },
        this.options.HTMLAttributes,
        HTMLAttributes
      ),
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MentionComponent)
  },
})

function MentionComponent(props: {
  node: { attrs: { label?: string; href?: string } }
}) {
  const { label, href } = props.node.attrs

  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-block align-baseline">
      <Link
        href={href || "#"}
        target="_blank"
        rel="noopener noreferrer"
        contentEditable={false}
        className="rounded-md bg-primary/10 px-1.5 py-0.5 text-sm font-medium text-primary no-underline transition-colors hover:bg-primary/20"
      >
        {label}
      </Link>
    </NodeViewWrapper>
  )
}
