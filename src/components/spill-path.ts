const SPILL_PATH_PATTERN = /Full formatted result stored at:\s*([^\r\n]+?)(?:\.\s+Use\s+read\b|\)\s*$|\s*$)/m

/** Extracts the host spill file path from a truncated DSH tool output footer, if present. */
export function extractSpillFilePath(output: string | undefined): string | undefined {
  if (typeof output !== 'string' || !output.includes('Full formatted result stored at:')) return undefined
  const match = SPILL_PATH_PATTERN.exec(output)
  const candidate = match?.[1]?.trim()
  if (!candidate || candidate.includes('\0')) return undefined
  return candidate
}
