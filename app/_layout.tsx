import {
  clearPersistedDrafts,
  hydratePersistedDrafts,
  persistComposerDrafts,
  useComposerDraftStore,
} from '@/state/composer-drafts'
import * as SplashScreen from 'expo-splash-screen'
import 'react-native-gesture-handler'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'

// Hold the native launch screen until the in-app cover is drawn, so the brand mark
// never disappears between the two: the sequence is one screen handing over to the
// next rather than a splash, a blank window, and then a mark.
void SplashScreen.preventAutoHideAsync()

import { createMobileQueryClient } from '@/api/query-client'
import { AppErrorBoundary } from '@/components/app-error-boundary'
import { BootSplash } from '@/components/boot-splash'
import { MobileSyncBridge } from '@/components/mobile-sync-bridge'
import { NativeSnackbar } from '@/components/native-snackbar'
import { NotificationFocus } from '@/components/notification-focus'
import { NotificationRouter } from '@/components/notification-router'
import { SessionDrawer } from '@/components/session-drawer'
import { drawerWidthForViewport } from '@/components/session-drawer-logic'
import { StartupGate } from '@/components/startup-gate'
import { useNativeQueryFocus } from '@/hooks/use-native-query-focus'
import { prepareNotifications, resetCompletionNotices } from '@/state/completion-notices'
import { useReadingPositionStore } from '@/state/reading-positions'
import { useSessionSelectionStore } from '@/state/session-selection'
import { useSnackbarStore } from '@/state/snackbar'
import { useConnectionStore } from '@/state/connection'
import { mobileConnectionScope } from '@/state/connection-scope'
import { useOfflineOutboxStore } from '@/state/offline-outbox'
import { clearCachedSessionList, hydrateCachedSessionList, persistCachedSessionList } from '@/state/session-list-cache'
import { persistCachedSessionTranscript } from '@/state/session-transcript-cache'
import type { MobileConnection, SessionHistoryPayload, SessionListPayload } from '@/types/mobile'
import { useAppTheme } from '@/theme/hooks'
import { QueryClientProvider } from '@tanstack/react-query'
import { NavigationBar } from 'expo-navigation-bar'
import { Drawer } from 'expo-router/drawer'
import { useEffect, useState } from 'react'
import { StatusBar, StyleSheet, useWindowDimensions } from 'react-native'

export default function RootLayout(): React.JSX.Element {
  const connection = useConnectionStore((state) => state.connection)
  const connectionScope = mobileConnectionScope(connection)
  const initializationError = useConnectionStore((state) => state.initializationError)
  const initialized = useConnectionStore((state) => state.initialized)
  const initialize = useConnectionStore((state) => state.initialize)
  const { width } = useWindowDimensions()
  const theme = useAppTheme()
  useEffect(() => {
    void initialize()
  }, [initialize])
  // Registered before any notice can be posted: the handler decides how a notice looks
  // while the app is open, and the categories have to exist before a banner offers them.
  useEffect(() => {
    void prepareNotifications()
  }, [])
  if (!initialized || initializationError)
    return (
      <>
        <StartupGate />
        {/* The store read failed or is still running: the cover steps aside so the
            gate's message is what the reader sees. */}
        <BootSplash ready={initializationError !== undefined && initializationError !== null ? true : false} />
      </>
    )
  return (
    <GestureHandlerRootView style={rootStyles.root}>
      <KeyboardProvider>
        <AppErrorBoundary>
          <ConnectionQueries connection={connection} key={connectionScope ?? 'unpaired'}>
            <StatusBar barStyle={theme.appearance === 'dark' ? 'light-content' : 'dark-content'} />
            <NavigationBar style={theme.appearance === 'dark' ? 'light' : 'dark'} />
            <MobileSyncBridge />
            <Drawer
              drawerContent={(props) => <SessionDrawer {...props} />}
              screenOptions={{
                headerShown: false,
                drawerPosition: 'left',
                drawerType: 'front',
                drawerStyle: { backgroundColor: theme.colors.drawerBackground, width: drawerWidthForViewport(width) },
                overlayColor: theme.colors.scrim,
                drawerItemStyle: { display: 'none' },
              }}
            >
              <Drawer.Screen name="index" options={{ swipeEnabled: false }} />
              <Drawer.Screen name="workspace" />
              <Drawer.Screen name="connect" options={{ swipeEnabled: false }} />
              <Drawer.Screen name="connect/scan" options={{ swipeEnabled: false }} />
              <Drawer.Screen name="session/[sessionId]" />
              <Drawer.Screen name="session/[sessionId]/interactions" />
              <Drawer.Screen name="session/[sessionId]/rename" options={{ swipeEnabled: false }} />
              <Drawer.Screen name="session/[sessionId]/subagent" options={{ swipeEnabled: false }} />
              <Drawer.Screen name="workspace/[workspaceId]/rename" options={{ swipeEnabled: false }} />
              <Drawer.Screen name="settings" />
              <Drawer.Screen name="schedules" />
            </Drawer>
            <NativeSnackbar />
            <NotificationFocus />
            <NotificationRouter />
          </ConnectionQueries>
        </AppErrorBoundary>
      </KeyboardProvider>
      <BootSplash ready={initialized} />
    </GestureHandlerRootView>
  )
}

/** A desktop switch gets a fresh cache: late callbacks can only reach the disposed client. */
function ConnectionQueries({
  children,
  connection,
}: {
  children: React.ReactNode
  connection: MobileConnection | undefined
}): React.JSX.Element {
  const [queryClient] = useState(createMobileQueryClient)
  useNativeQueryFocus()
  useEffect(() => {
    if (connection === undefined) return
    void hydrateCachedSessionList(queryClient, connection)
    void hydratePersistedDrafts(connection)
    void useOfflineOutboxStore.getState().hydrate()
    let draftTimer: ReturnType<typeof setTimeout> | undefined
    const unsubscribeDrafts = useComposerDraftStore.subscribe((state) => {
      if (draftTimer !== undefined) clearTimeout(draftTimer)
      draftTimer = setTimeout(() => {
        void persistComposerDrafts(connection, state.drafts)
      }, 350)
    })
    const unsubscribeCache = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated') return
      const [name, second, third] = event.query.queryKey
      if (event.query.state.dataUpdatedAt <= 0) return
      if (name === 'session-list' && second === connection.gatewayUrl && third === connection.deviceId) {
        const data = event.query.state.data as SessionListPayload | undefined
        if (data !== undefined && Array.isArray(data.items)) {
          void persistCachedSessionList(connection, data)
        }
      } else if (name === 'session-history' && typeof second === 'string' && third === undefined) {
        const history = event.query.state.data as SessionHistoryPayload | undefined
        if (history !== undefined && Array.isArray(history.items)) {
          void persistCachedSessionTranscript(connection, second, history)
        }
      }
    })
    const unsubscribeConnection = useConnectionStore.subscribe((state) => {
      if (state.connection === undefined) {
        void clearCachedSessionList(connection)
        void clearPersistedDrafts(connection)
      }
    })
    return () => {
      if (draftTimer !== undefined) clearTimeout(draftTimer)
      unsubscribeDrafts()
      unsubscribeCache()
      unsubscribeConnection()
    }
  }, [connection, queryClient])
  useEffect(() => {
    void prepareNotifications()
    return () => {
      queryClient.clear()
      useComposerDraftStore.getState().clear()
      useReadingPositionStore.getState().clear()
      useSessionSelectionStore.getState().reset()
      useSnackbarStore.getState().clear()
      resetCompletionNotices()
    }
  }, [queryClient])
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

const rootStyles = StyleSheet.create({
  root: { flex: 1 },
})
