/**
 * Serializes and filters parsed markdown tables for clipboard export, search, and draft citation.
 */

/**
 * Builds the tab-separated text for one table.
 *
 * Tabs and newlines inside a cell would break the row and column structure, so they
 * collapse to a single space; the pipe characters a markdown table uses as delimiters
 * are ordinary cell content and stay as written.
 *
 * @param args - The table header cells and its body rows, in column order.
 * @returns One line per row, tab-separated, with the header first.
 */
export function tableToTsv({
  header,
  rows,
}: {
  header: readonly string[]
  rows: readonly (readonly string[])[]
}): string {
  return [header, ...rows].map((row) => row.map(cellForClipboard).join('\t')).join('\n')
}

/**
 * Builds a GitHub-Flavored Markdown pipe table from parsed header and body rows.
 *
 * @param args - The table header cells and its body rows, in column order.
 * @returns GFM pipe table text with inner pipe characters escaped.
 */
export function tableToMarkdown({
  header,
  rows,
}: {
  header: readonly string[]
  rows: readonly (readonly string[])[]
}): string {
  const cols = Math.max(header.length, ...rows.map((row) => row.length), 0)
  if (cols === 0) return ''
  const formatRow = (cells: readonly string[]) => {
    const normalized = Array.from({ length: cols }, (_, i) => escapeMarkdownCell(cells[i] ?? ''))
    return `| ${normalized.join(' | ')} |`
  }
  const divider = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`
  return [formatRow(header), divider, ...rows.map(formatRow)].join('\n')
}

/**
 * Filters table body rows by case-insensitive substring match across cells.
 *
 * @param rows - Body rows in source order.
 * @param query - User filter string.
 * @returns Matching body rows, or the original rows when the query is blank.
 */
export function filterTableRows(rows: readonly (readonly string[])[], query: string): readonly (readonly string[])[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return rows
  return rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(needle)))
}

/**
 * Formats a parsed table as a bounded Markdown citation block for the composer draft.
 *
 * @param args - Table header and body rows.
 * @param maxRows - Maximum body rows included before summarizing remaining rows.
 * @returns Markdown table citation ready for draft insertion.
 */
export function formatTableCitation(
  {
    header,
    rows,
  }: {
    header: readonly string[]
    rows: readonly (readonly string[])[]
  },
  maxRows = 30,
): string {
  const capped = rows.length > maxRows ? rows.slice(0, maxRows) : rows
  const hidden = rows.length - capped.length
  const md = tableToMarkdown({ header, rows: capped })
  if (md === '') return ''
  return hidden > 0 ? `${md}\n\n_（已省略其余 ${hidden} 行）_` : md
}

/**
 * Normalizes one cell so it cannot break the tab and newline structure.
 *
 * @param cell - The raw cell text from the parsed markdown.
 * @returns The cell with any run of tabs, newlines or carriage returns collapsed to a space.
 */
function cellForClipboard(cell: string): string {
  return cell.replace(/\s*[\t\r\n]+\s*/g, ' ').trim()
}

function escapeMarkdownCell(cell: string): string {
  return cellForClipboard(cell).replace(/\|/g, '\\|')
}
