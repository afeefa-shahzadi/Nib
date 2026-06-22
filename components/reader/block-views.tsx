// Barrel re-export – import individual blocks from their own files.
// This keeps block-renderer.tsx and all legacy imports working unchanged.

export {
  HeadingBlock,
  ParagraphBlock,
  QuoteBlock,
  CitationBlock,
  CalloutBlock,
  QuestionBlock,
} from "./text-blocks"
export { CodeBlock } from "./code-block"
export { ImageBlock } from "./image-block"
export { ChartBlock } from "./chart-block"
export { ExerciseBlock } from "./exercise-block"
export { EmbedBlock, AudioNoteBlock } from "./media-blocks"
export { MermaidBlock } from "./mermaid-block"
export { FlowchartBlock } from "./flowchart-block"
export { MediaLightbox } from "./media-lightbox"
