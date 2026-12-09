import { t as message } from '@/locale'

export function buildBreadcrumbSegments(prefix: string): Array<{ label: string; prefix: string }> {
  const parts = prefix.split('/').filter(Boolean)
  const crumbs: Array<{ label: string; prefix: string }> = [
    { label: message('conversation.workspaceFilesRoot'), prefix: '' },
  ]
  let acc = ''
  for (const p of parts) {
    acc = `${acc}${p}/`
    crumbs.push({ label: p, prefix: acc })
  }
  return crumbs
}
