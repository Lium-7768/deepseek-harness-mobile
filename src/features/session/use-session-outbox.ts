import type { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { tapFeedback } from '@/components/haptics'
import { firstParam, withErrorContext } from '@/components/route-params'
import { t as message } from '@/locale'
import { useOfflineOutboxStore } from '@/state/offline-outbox'
import { hydrateCachedSessionTranscript } from '@/state/session-transcript-cache'
import { showSnackbar } from '@/state/snackbar'
import type { MobileConnection, MobilePromptContent } from '@/types/mobile'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef } from 'react'

export function useInitialRouteDraftSubmit({
  client,
  draft,
  onSubmitText,
  sessionId,
}: {
  readonly client: MobileApi | undefined
  readonly draft: string | string[] | undefined
  readonly onSubmitText: (content: MobilePromptContent) => void
  readonly sessionId: string | undefined
}): void {
  const submittedDraft = useRef('')
  const submitRef = useRef(onSubmitText)
  submitRef.current = onSubmitText
  useEffect(() => {
    const value = firstParam(draft)
    if (!client || !sessionId || !value) return
    const key = `${sessionId}:${value}`
    if (submittedDraft.current === key) return
    submittedDraft.current = key
    submitRef.current([{ type: 'text', text: value }])
  }, [client, draft, sessionId])
}

export function useSessionOutboxAndInlineRespond({
  client,
  connection,
  onSendOutboxPrompt,
  sessionId,
  streamStatus,
}: {
  readonly client: MobileApi | undefined
  readonly connection: MobileConnection | undefined
  readonly onSendOutboxPrompt: (content: MobilePromptContent) => Promise<unknown>
  readonly sessionId: string | undefined
  readonly streamStatus: string
}) {
  const queryClient = useQueryClient()
  const outboxItems = useOfflineOutboxStore((st) => st.items)
  const flushSessionOutbox = useOfflineOutboxStore((st) => st.flushSession)
  const removeOutboxItem = useOfflineOutboxStore((st) => st.remove)
  const sessionOutbox = useMemo(
    () => (sessionId ? outboxItems.filter((x) => x.sessionId === sessionId) : []),
    [outboxItems, sessionId],
  )
  const sendRef = useRef(onSendOutboxPrompt)
  sendRef.current = onSendOutboxPrompt

  useEffect(() => {
    if (connection && sessionId) {
      void hydrateCachedSessionTranscript(queryClient, connection, sessionId)
    }
  }, [connection, queryClient, sessionId])

  useEffect(() => {
    if (streamStatus !== 'connected' || !client || !sessionId || sessionOutbox.length === 0) return
    void flushSessionOutbox(sessionId, async (c) => {
      await sendRef.current(c)
    })
      .then((sent) => {
        if (sent > 0) showSnackbar(message('conversation.offlineOutboxSent'))
      })
      .catch(() => undefined)
  }, [client, flushSessionOutbox, sessionId, sessionOutbox.length, streamStatus])

  const respondInlineInteraction = useMutation({
    mutationFn: ({ rpcId, result }: { rpcId: string; result: unknown }) => {
      if (!client) throw new Error(message('interactions.connectFirst'))
      return client.respondToInteraction(rpcId, result)
    },
    onSuccess: () => {
      if (!sessionId) return
      tapFeedback()
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionInteractions(sessionId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionEvents(sessionId) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessionHistory(sessionId) })
    },
    onError: (err) => showSnackbar(withErrorContext(message('interactions.respondFailedTitle'), err)),
  })

  const holdInlineInteraction = async (rpcId: string): Promise<boolean> => {
    if (!client) return false
    try {
      const res = await client.holdInteraction(rpcId)
      return res.held === true
    } catch {
      return false
    }
  }

  return { flushSessionOutbox, holdInlineInteraction, removeOutboxItem, respondInlineInteraction, sessionOutbox }
}
