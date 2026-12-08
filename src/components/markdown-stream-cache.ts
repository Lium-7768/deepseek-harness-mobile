import { parseBlocks, type Block } from '@/components/markdown-blocks'

export interface IncrementalMarkdownSnapshot {
  /** Prefix text ending at a safe paragraph/fence boundary (`\n\n` outside any open code fence). */
  settledPrefix: string
  /** Parsed blocks for `settledPrefix`. */
  settledBlocks: Block[]
}

/** Finds the last safe blank-line split outside any fenced code block so settled blocks are not re-parsed on every token. */
export function findSafeSettledBoundary(markdown: string): number {
  if (markdown.length < 400) return 0
  const lines = markdown.split("\n")
  let inFence = false
  let offset = 0
  let lastSafeOffset = 0
  for (let i = 0; i < lines.length - 2; i += 1) {
    const line = lines[i] ?? ''
    const trimmed = line.trimStart()
    if (trimmed.startsWith("```")) {
      inFence = !inFence
    }
    offset += line.length + 1
    if (!inFence && line.trim() === "" && !(lines[i + 1] ?? "").trimStart().startsWith("|")) {
      lastSafeOffset = offset
    }
  }
  return lastSafeOffset
}

export function parseBlocksIncremental(
  markdown: string,
  previous: IncrementalMarkdownSnapshot | undefined,
): { blocks: Block[]; snapshot: IncrementalMarkdownSnapshot } {
  const normalized = markdown.replace(/\r\n?/g, "\n")
  if (previous !== undefined && previous.settledPrefix.length > 0 && normalized.startsWith(previous.settledPrefix)) {
    const tail = normalized.slice(previous.settledPrefix.length)
    const nextBoundaryInTail = findSafeSettledBoundary(tail)
    if (nextBoundaryInTail > 0) {
      const newlySettledText = tail.slice(0, nextBoundaryInTail)
      const newlySettledBlocks = parseBlocks(newlySettledText)
      const nextPrefix = previous.settledPrefix + newlySettledText
      const nextSettledBlocks = [...previous.settledBlocks, ...newlySettledBlocks]
      const remainingTail = tail.slice(nextBoundaryInTail)
      const tailBlocks = remainingTail.trim() === "" ? [] : parseBlocks(remainingTail)
      return {
        blocks: [...nextSettledBlocks, ...tailBlocks],
        snapshot: { settledPrefix: nextPrefix, settledBlocks: nextSettledBlocks },
      }
    }
    const tailBlocks = tail.trim() === "" ? [] : parseBlocks(tail)
    return {
      blocks: [...previous.settledBlocks, ...tailBlocks],
      snapshot: previous,
    }
  }

  const boundary = findSafeSettledBoundary(normalized)
  if (boundary > 0) {
    const settledPrefix = normalized.slice(0, boundary)
    const settledBlocks = parseBlocks(settledPrefix)
    const tail = normalized.slice(boundary)
    const tailBlocks = tail.trim() === "" ? [] : parseBlocks(tail)
    return {
      blocks: [...settledBlocks, ...tailBlocks],
      snapshot: { settledPrefix, settledBlocks },
    }
  }
  const blocks = parseBlocks(normalized)
  return { blocks, snapshot: { settledPrefix: "", settledBlocks: [] } }
}
