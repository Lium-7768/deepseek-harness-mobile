import { createLowlight } from 'lowlight'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import json from 'highlight.js/lib/languages/json'
import bash from 'highlight.js/lib/languages/bash'
import python from 'highlight.js/lib/languages/python'
import css from 'highlight.js/lib/languages/css'
import go from 'highlight.js/lib/languages/go'
import markdown from 'highlight.js/lib/languages/markdown'
import ruby from 'highlight.js/lib/languages/ruby'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import swift from 'highlight.js/lib/languages/swift'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import type { AppTheme } from '@/theme'

const highlighter = createLowlight({
  javascript,
  typescript,
  json,
  bash,
  python,
  css,
  xml,
  yaml,
  ruby,
  swift,
  rust,
  go,
  sql,
  markdown,
})
const aliases: Record<string, string> = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  jsonc: 'json',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  py: 'python',
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  vue: 'xml',
  scss: 'css',
  yml: 'yaml',
  rb: 'ruby',
  podspec: 'ruby',
  rs: 'rust',
  md: 'markdown',
  mdx: 'markdown',
  plist: 'xml',
}

const MAX_HIGHLIGHT_CACHE_ENTRIES = 128
const MAX_CACHED_CODE_LENGTH = 16_000
const highlightCache = new Map<string, CodeToken[]>()

export type CodeToken = {
  text: string
  kind?: 'keyword' | 'string' | 'comment' | 'constant' | 'function' | 'parameter'
}

/** Test seam: clears the syntax-highlighting LRU cache. */
export function resetHighlightCache(): void {
  highlightCache.clear()
}

/** Highlight only the declared language. Unsupported or very large blocks stay lossless plain text. */
export function highlightCode(text: string, language?: string): CodeToken[] {
  const normalized = language?.toLowerCase() ?? ''
  const name = aliases[normalized] ?? normalized
  if (!highlighter.registered(name) || text.length > 50_000) return [{ text }]
  const cacheKey = text.length <= MAX_CACHED_CODE_LENGTH ? `${name}\u0000${text}` : undefined
  if (cacheKey !== undefined) {
    const cached = highlightCache.get(cacheKey)
    if (cached !== undefined) {
      highlightCache.delete(cacheKey)
      highlightCache.set(cacheKey, cached)
      return cached
    }
  }
  const tokens: CodeToken[] = []
  const walk = (
    node: { type: string; value?: string; properties?: { className?: (string | number)[] }; children?: unknown[] },
    inherited?: CodeToken['kind'],
  ): void => {
    const classes = node.properties?.className?.map(String) ?? []
    const kind: CodeToken['kind'] = classes.some((value) => /keyword|built_in/.test(value))
      ? 'keyword'
      : classes.some((value) => /string|regexp/.test(value))
        ? 'string'
        : classes.some((value) => /comment/.test(value))
          ? 'comment'
          : classes.some((value) => /number|literal|attr/.test(value))
            ? 'constant'
            : classes.some((value) => /title|function/.test(value))
              ? 'function'
              : classes.some((value) => /params/.test(value))
                ? 'parameter'
                : inherited
    if (node.type === 'text' && node.value) {
      const previous = tokens.at(-1)
      if (previous && previous.kind === kind) previous.text += node.value
      else tokens.push({ text: node.value, ...(kind ? { kind } : {}) })
    }
    for (const child of node.children ?? []) walk(child as Parameters<typeof walk>[0], kind)
  }
  walk(highlighter.highlight(name, text))
  if (cacheKey !== undefined) {
    if (highlightCache.size >= MAX_HIGHLIGHT_CACHE_ENTRIES) {
      const oldest = highlightCache.keys().next().value
      if (oldest !== undefined) highlightCache.delete(oldest)
    }
    highlightCache.set(cacheKey, tokens)
  }
  return tokens
}

export function codeTokenColor(theme: AppTheme, kind?: CodeToken['kind']): string {
  const roles = {
    keyword: theme.colors.syntaxKeyword,
    string: theme.colors.syntaxString,
    comment: theme.colors.syntaxComment,
    constant: theme.colors.syntaxConstant,
    function: theme.colors.syntaxFunction,
    parameter: theme.colors.syntaxParameter,
  }
  return kind ? roles[kind] : theme.colors.codeForeground
}

/** Infers a highlight.js language identifier from a workspace file path or extension. */
export function inferCodeLanguageFromPath(filePath: string): string | undefined {
  const base = filePath.split('/').pop()?.toLowerCase() ?? ''
  if (base === 'dockerfile' || base === 'makefile' || base.endsWith('.sh') || base.endsWith('.zsh')) return 'bash'
  if (base === 'podfile' || base === 'gemfile') return 'ruby'
  const dot = base.lastIndexOf('.')
  if (dot < 0 || dot === base.length - 1) return undefined
  const ext = base.slice(dot + 1)
  const resolved = aliases[ext] ?? ext
  return highlighter.registered(resolved) ? resolved : undefined
}

/** Splits a flat token stream into per-line token arrays for line-numbered code views. */
export function splitHighlightedLines(tokens: readonly CodeToken[]): CodeToken[][] {
  const lines: CodeToken[][] = [[]]
  for (const token of tokens) {
    const segments = token.text.split('\n')
    for (let index = 0; index < segments.length; index++) {
      if (index > 0) lines.push([])
      const piece = segments[index] ?? ''
      if (piece.length > 0) {
        lines[lines.length - 1]!.push(token.kind === undefined ? { text: piece } : { text: piece, kind: token.kind })
      }
    }
  }
  return lines
}
