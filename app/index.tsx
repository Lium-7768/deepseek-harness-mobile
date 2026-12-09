import { useConnectionStore } from '@/state/connection'
import { useAppTheme, useThemedStyles } from '@/theme/hooks'
import type { AppTheme } from '@/theme'
import { Redirect } from 'expo-router'
import { useEffect } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

export default function IndexScreen(): React.JSX.Element {
  const theme = useAppTheme()
  const styles = useThemedStyles(makeStyles)
  const connection = useConnectionStore((state) => state.connection)
  const initialized = useConnectionStore((state) => state.initialized)
  const initialize = useConnectionStore((state) => state.initialize)
  useEffect(() => {
    void initialize()
  }, [initialize])
  if (!initialized) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={theme.colors.inkFaint} />
      </View>
    )
  }
  return <Redirect href={connection ? '/workspace' : '/connect'} />
}

const makeStyles = (theme: AppTheme) =>
  StyleSheet.create({
    loading: {
      alignItems: 'center',
      backgroundColor: theme.colors.background,
      flex: 1,
      justifyContent: 'center',
    },
  })
