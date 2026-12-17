import { MobileApi } from '@/api/mobile-api'
import { queryKeys } from '@/api/query-keys'
import { QueryClientContext } from '@tanstack/react-query'
import { t as message } from '@/locale'
import { noteNoticeOpened } from '@/state/completion-notices'
import { useConnectionStore } from '@/state/connection'
import { showSnackbar } from '@/state/snackbar'
import { type Href, router, usePathname } from 'expo-router'
import { useContext, useEffect, useRef } from 'react'

interface NoticeResponse {
  actionIdentifier?: string
  notification: {
    date?: number
    request: { identifier: string; content: { data?: Record<string, unknown> } }
  }
}

function targetOf(data: Record<string, unknown> | undefined): string | undefined {
  const sessionId = data?.sessionId
  return typeof sessionId === 'string' && sessionId !== '' ? sessionId : undefined
}

const handledResponses = new Set<string>()

export function resetHandledNotificationResponses(): void {
  handledResponses.clear()
}

export function NotificationRouter(): null {
  const pathname = usePathname()
  const current = useRef(pathname)
  current.current = pathname
  const queryClient = useContext(QueryClientContext)
  const queryClientRef = useRef(queryClient)
  queryClientRef.current = queryClient

  useEffect(() => {
    let active = true
    let subscription: { remove: () => void } | undefined

    const answerQuickApproval = (
      sessionId: string,
      rpcId: string,
      approvalId: string | undefined,
      outcome: 'allowed-once' | 'rejected',
      responseId: string,
    ): void => {
      if (handledResponses.has(responseId)) return
      handledResponses.add(responseId)
      const connection = useConnectionStore.getState().connection
      if (connection === undefined) return
      noteNoticeOpened(sessionId)
      void new MobileApi(connection)
        .respondToInteraction(rpcId, {
          ok: true,
          value: {
            sessionId,
            ...(approvalId !== undefined ? { approvalId } : {}),
            outcome,
          },
        })
        .then(() => {
          const client = queryClientRef.current
          if (client !== undefined) {
            void client.invalidateQueries({ queryKey: queryKeys.sessionInteractions(sessionId) })
            void client.invalidateQueries({
              queryKey: queryKeys.sessionList(connection.gatewayUrl, connection.deviceId),
            })
          }
          showSnackbar(
            outcome === 'allowed-once' ? message('completion.quickApproved') : message('completion.quickDenied'),
          )
        })
        .catch(() => {
          showSnackbar(message('completion.quickRespondFailed'))
        })
    }

    const open = (sessionId: string, responseId: string): void => {
      if (handledResponses.has(responseId)) return
      handledResponses.add(responseId)
      if (useConnectionStore.getState().connection === undefined) return
      noteNoticeOpened(sessionId)
      const target = `/session/${encodeURIComponent(sessionId)}`
      if (current.current === target) return
      router.replace(target as Href)
    }

    const openFrom = (response: NoticeResponse | null): void => {
      if (response === null) return
      const data = response.notification.request.content.data
      const sessionId = targetOf(data)
      if (sessionId === undefined) return
      const action = response.actionIdentifier
      const responseKey = `${response.notification.request.identifier}:${response.notification.date ?? ''}:${action ?? ''}`
      if ((action === 'approve_once' || action === 'deny') && typeof data?.rpcId === 'string' && data.rpcId !== '') {
        answerQuickApproval(
          sessionId,
          data.rpcId,
          typeof data.approvalId === 'string' ? data.approvalId : undefined,
          action === 'approve_once' ? 'allowed-once' : 'rejected',
          responseKey,
        )
        return
      }
      open(sessionId, responseKey)
    }

    void (async () => {
      try {
        const engine = await import('expo-notifications')
        if (!active) return
        subscription = engine.addNotificationResponseReceivedListener(openFrom)
        const last = await engine.getLastNotificationResponseAsync()
        if (!active) return
        openFrom(last)
      } catch {
        // Notifications are optional: without the engine the app still opens normally.
      }
    })()

    return () => {
      active = false
      subscription?.remove()
    }
  }, [])

  return null
}
