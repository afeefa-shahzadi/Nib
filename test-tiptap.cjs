const { generateHTML, generateJSON } = require('@tiptap/html')
const { Node, mergeAttributes } = require('@tiptap/core')
const StarterKit = require('@tiptap/starter-kit')
const Link = require('@tiptap/extension-link')

const InlineCitationNode = Node.create({
  name: "inlineCitation",
  priority: 1000,
  group: "inline",
  inline: true,
  selectable: true,
  atom: true,

  addAttributes() {
    return {
      url: { 
        default: null,
        parseHTML: element => element.getAttribute('href') || element.getAttribute('url'),
      },
      label: { 
        default: null,
        parseHTML: element => element.getAttribute('data-label') || element.getAttribute('label'),
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'a[data-type="inline-citation"]',
        priority: 1000,
      },
      {
        tag: 'span[data-type="inline-citation"]',
        priority: 1000,
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const url = HTMLAttributes.url || "#"
    const label = HTMLAttributes.label || ""
    
    return [
      "a",
      mergeAttributes(
        { 
          "data-type": "inline-citation",
          "data-label": label,
          href: url,
          target: "_blank",
          rel: "noopener noreferrer",
          class: "inline-flex items-center justify-center rounded-sm bg-primary/10 px-[3px] py-[1px] align-super text-[10px] font-semibold text-primary no-underline transition-colors hover:bg-primary/20",
        },
        HTMLAttributes
      ),
      label,
    ]
  },
})

const extensions = [
  StarterKit,
  Link,
  InlineCitationNode,
]

const html = `<p>Hello <a data-type="inline-citation" data-label="1" href="https://example.com">1</a> Visit the <a href="https://example2.com">link</a> <a data-type="inline-citation" data-label="2" href="https://example3.com">2</a></p>`

const json = generateJSON(html, extensions)
console.log(JSON.stringify(json, null, 2))

const outHtml = generateHTML(json, extensions)
console.log(outHtml)
