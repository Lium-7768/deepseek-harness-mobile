import type { MobileApi } from '@/api/mobile-api'
import { withErrorContext } from '@/components/route-params'
import { olderPageAdvance } from '@/components/session-scroll-logic'
import { t as message } from '@/locale'
import type { SharedEventItem } from '@/shared/dsh-presentation'
import { mergeEventItems } from '@/sync/event-items'
import { useMutation } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { Alert } from 'react-native'

const OLDER_PAGE_EVENTS = 400

function minEventSeq(items: readonly SharedEventItem[]): number | undefined {
  let minimum: number | undefined
  for (const item of items) {
    if (typeof item.seq === 'number' && (minimum === undefined || item.seq < minimum)) minimum = item.seq
  }
  return minimum
}

export function useOlderHistoryPagination({
  client,
  onPageLoaded,
  recentItems,
  sessionId,
}: {
  readonly client: MobileApi | undefined
  readonly onPageLoaded: () => void
  readonly recentItems: readonly SharedEventItem[]
  readonly sessionId: string | undefined
}) {
  const [olderItems, setOlderItems] = useState<SharedEventItem[]>([])
  const [olderHasMore, setOlderHasMore] = useState<boolean | undefined>(undefined)
  const exhaustedOlderHistory = useRef(false)
  const sessionIdRef = useRef(sessionId)
  sessionIdRef.current = sessionId
  const sourceRef = useRef<readonly SharedEventItem[]>(recentItems)
  const onPageLoadedRef = useRef(onPageLoaded)
  onPageLoadedRef.current = onPageLoaded

  const sourceItems = mergeEventItems(olderItems, recentItems)
  sourceRef.current = sourceItems

  const loadOlder = useMutation({
    mutationFn: async ({ sessionId: targetSessionId }: { manual: boolean; sessionId: string | undefined }) => {
      if (!client || !targetSessionId) throw new Error(message('conversation.openFromList'))
      const beforeSeq = minEventSeq(sourceRef.current)
      if (beforeSeq === undefined) throw new Error(message('conversation.noMoreHistory'))
      const page = await client.sessionHistory(targetSessionId, { beforeSeq, maxMessages: 200 })
      return { page, targetSessionId }
    },
    onSuccess: ({ page, targetSessionId }) => {
      if (sessionIdRef.current !== targetSessionId) return
      const oldestLoaded = minEventSeq(sourceRef.current)
      const advance = olderPageAdvance({
        items: page.items,
        oldestLoadedSeq: oldestLoaded,
        pageSize: OLDER_PAGE_EVENTS,
      })
      if (advance.exhausted) exhaustedOlderHistory.current = true
      setOlderItems((current) => mergeEventItems(advance.items, current))
      setOlderHasMore(advance.exhausted ? false : (page.hasMore ?? advance.items.length > 0))
      onPageLoadedRef.current()
    },
    onError: (error, variables) => {
      if (sessionIdRef.current !== variables.sessionId) return
      exhaustedOlderHistory.current = true
      if (!variables.manual) return
      Alert.alert(
        message('conversation.loadOlderFailedTitle'),
        withErrorContext(message('conversation.historyNotLoaded'), error),
      )
    },
  })

  const resetLoadOlder = loadOlder.reset
  const resetOlderPagination = useCallback(() => {
    setOlderItems([])
    setOlderHasMore(undefined)
    exhaustedOlderHistory.current = false
    resetLoadOlder()
  }, [resetLoadOlder])

  return {
    exhaustedOlderHistory,
    loadOlder,
    olderHasMore,
    olderItems,
    resetOlderPagination,
  }
}
