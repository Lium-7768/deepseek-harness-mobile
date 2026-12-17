/**
 * Detects actionable workspace file paths inside inline Markdown code spans
 * (for example `src/api/mobile-api.ts:142` or `packages/core/index.ts`) and
 * formats `@path` composer insertions.
 */

export interface ParsedInlineWorkspacePath {
  readonly path: string
  readonly line?: number
}

const KNOWN_EXTENSIONLESS_FILENAMES = new Set([
  'dockerfile',
  'makefile',
  'podfile',
  'gemfile',
  'procfile',
  'justfile',
  'license',
])

const KNOWN_FILE_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'mts',
  'cts',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'json',
  'jsonc',
  'yml',
  'yaml',
  'toml',
  'xml',
  'plist',
  'md',
  'mdx',
  'txt',
  'rst',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'kts',
  'swift',
  'm',
  'mm',
  'c',
  'cc',
  'cpp',
  'h',
  'hpp',
  'css',
  'scss',
  'less',
  'html',
  'htm',
  'vue',
  'svelte',
  'svg',
  'sh',
  'zsh',
  'bash',
  'fish',
  'ps1',
  'sql',
  'graphql',
  'gql',
  'proto',
  'gradle',
  'podspec',
  'lock',
])

const NON_FILE_PREFIXES = ['http://', 'https://', 'ws://', 'wss://', 'mailto:', 'file://', '/v1/', '/v2/', '/api/']

const MIME_TYPE_HEADS = new Set(['application', 'audio', 'font', 'image', 'multipart', 'text', 'video'])

/**
 * Parses an inline backtick code span into a workspace-relative file path and
 * optional 1-based line number when it unambiguously looks like a repository file.
 */
export function parseWorkspaceInlineCodePath(raw: string): ParsedInlineWorkspacePath | undefined {
  const trimmed = raw.trim()
  if (trimmed.length < 3 || trimmed.length > 240) return undefined
  if (/\s/.test(trimmed)) return undefined
  if (trimmed.startsWith('@') || trimmed.startsWith('#') || trimmed.startsWith('$') || trimmed.startsWith('-')) {
    return undefined
  }
  const lower = trimmed.toLowerCase()
  if (NON_FILE_PREFIXES.some((prefix) => lower.startsWith(prefix))) return undefined
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return undefined

  // Match optional `:line`, `:line:col`, or `#Lline` suffix.
  const suffixMatch = /^(.*?)(?::(\d+)(?::\d+)?|#L(\d+)(?:-L?\d+)?)$/.exec(trimmed)
  const rawPath = (suffixMatch ? suffixMatch[1] : trimmed) ?? trimmed
  const rawLine = suffixMatch?.[2] ?? suffixMatch?.[3]
  const normalizedPath = rawPath.replace(/^\.\//, '').replace(/^\/+/, '')
  if (!normalizedPath || normalizedPath.includes('..') || normalizedPath.endsWith('/')) return undefined
  if (!/^[A-Za-z0-9._/@+-]+$/.test(normalizedPath)) return undefined

  const segments = normalizedPath.split('/').filter(Boolean)
  if (segments.length === 0) return undefined
  if (segments.length === 2 && MIME_TYPE_HEADS.has(segments[0]!.toLowerCase()) && !segments[1]!.includes('.')) {
    return undefined
  }

  const fileName = segments[segments.length - 1]!
  const lowerFile = fileName.toLowerCase()
  const dotIndex = lowerFile.lastIndexOf('.')
  const hasKnownExt = dotIndex > 0 && KNOWN_FILE_EXTENSIONS.has(lowerFile.slice(dotIndex + 1))
  const isKnownExtensionless = segments.length >= 2 && KNOWN_EXTENSIONLESS_FILENAMES.has(lowerFile)

  const isRootDotfile = lowerFile.startsWith('.') && hasKnownExt
  const isWellKnownRootFile =
    KNOWN_EXTENSIONLESS_FILENAMES.has(lowerFile) ||
    lowerFile === 'package.json' ||
    lowerFile === 'tsconfig.json' ||
    lowerFile === 'pnpm-lock.yaml' ||
    lowerFile === 'readme.md' ||
    lowerFile === 'agents.md' ||
    lowerFile === 'cargo.toml' ||
    lowerFile === 'pyproject.toml'

  if (segments.length >= 2) {
    if (!hasKnownExt && !isKnownExtensionless) return undefined
  } else {
    if (!isRootDotfile && !isWellKnownRootFile && (!hasKnownExt || rawLine === undefined)) return undefined
  }

  const parsedLine = rawLine !== undefined ? Number.parseInt(rawLine, 10) : undefined
  const line = parsedLine !== undefined && Number.isFinite(parsedLine) && parsedLine >= 1 ? parsedLine : undefined
  return line === undefined ? { path: normalizedPath } : { path: normalizedPath, line }
}

/** Appends an `@path` (or `@path:line`) token cleanly to a composer draft string. */
export function appendWorkspaceReferenceToDraft(currentDraft: string, path: string, line?: number): string {
  const cleanPath = path.replace(/^\/+/, '')
  const formattedPath = /\s/.test(cleanPath) ? `"${cleanPath}"` : cleanPath
  const token = line !== undefined && line >= 1 ? `@${formattedPath}:${String(line)}` : `@${formattedPath}`
  if (currentDraft.length === 0) return `${token} `
  const needsLeadingSpace = !/\s$/.test(currentDraft)
  return `${currentDraft}${needsLeadingSpace ? ' ' : ''}${token} `
}
