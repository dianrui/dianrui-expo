import {
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
  useFonts,
} from '@expo-google-fonts/outfit'
import Constants from 'expo-constants'
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
  type ErrorBoundaryProps,
} from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Platform, Pressable, ScrollView, Text, View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { PortalProvider, TamaguiProvider, Theme } from 'tamagui'

import { AlarmPolicyProvider } from '@/context/AlarmPolicyContext'
import { AuthProvider } from '@/context/AuthContext'
import { BreakpointsProvider } from '@/context/BreakpointsContext'
import { TemplateConfigProvider } from '@/context/TemplateConfigContext'
import { ThemeModeProvider, useThemeMode } from '@/context/ThemeContext'
import { tamaguiConfig } from '@/tamagui.config'

/**
 * 自带错误页只显示 error.message，真机排障时拿不到堆栈。
 * 这里把版本、CPU 架构、运行方式（开发包/正式包）和完整堆栈全部渲染出来，
 * 用户截图即可定位，不必每次都连 adb 抓 logcat。
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const version = Constants.expoConfig?.version ?? '未知'
  const build = String(
    (Constants.expoConfig?.android as { versionCode?: number } | undefined)?.versionCode ?? '未知'
  )

  return (
    <View style={{ flex: 1, backgroundColor: '#ffffff', paddingTop: 72, paddingHorizontal: 20 }}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: '#111111' }}>应用运行出错</Text>
      <Text style={{ marginTop: 6, fontSize: 12, color: '#666666' }}>
        {`版本 ${version} (${build}) · ${Platform.OS} ${String(Platform.Version)} · ${
          __DEV__ ? '开发包' : '正式包'
        }`}
      </Text>
      <ScrollView style={{ flex: 1, marginTop: 16 }}>
        <Text selectable style={{ fontSize: 13, color: '#c0392b', fontWeight: '600' }}>
          {error?.message}
        </Text>
        <Text selectable style={{ fontSize: 11, color: '#333333', marginTop: 12, marginBottom: 40 }}>
          {error?.stack}
        </Text>
      </ScrollView>
      <Pressable
        onPress={retry}
        style={{
          alignSelf: 'flex-start',
          marginBottom: 32,
          paddingVertical: 10,
          paddingHorizontal: 20,
          borderRadius: 8,
          backgroundColor: '#2b7a78',
        }}
      >
        <Text style={{ color: '#ffffff', fontWeight: '600' }}>重试</Text>
      </Pressable>
    </View>
  )
}

SplashScreen.preventAutoHideAsync()

if (Platform.OS === 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('../tamagui.generated.css')
  } catch {
    // css may not exist until first metro run
  }
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
  })

  useEffect(() => {
    if (error) throw error
  }, [error])

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync()
  }, [loaded])

  if (!loaded) return null

  return (
    <SafeAreaProvider>
      <ThemeModeProvider>
        <AuthProvider>
          <TemplateConfigProvider>
            <BreakpointsProvider>
              <AlarmPolicyProvider>
                <RootProviders />
              </AlarmPolicyProvider>
            </BreakpointsProvider>
          </TemplateConfigProvider>
        </AuthProvider>
      </ThemeModeProvider>
    </SafeAreaProvider>
  )
}

function RootProviders() {
  const { resolvedTheme } = useThemeMode()

  return (
    <TamaguiProvider config={tamaguiConfig} defaultTheme={resolvedTheme}>
      {/* TamaguiProvider 自身在原生端已带一层 PortalProvider；这里显式再包一层，
          用于兜住“Popover/Sheet/Dialog 渲染在 provider 之外”导致
          PortalDispatchContext 为 null 的情况（真机 Android 17 曾出现）。 */}
      <PortalProvider>
        <Theme name={resolvedTheme}>
          <NavigationThemeProvider
            value={resolvedTheme === 'dark' ? DarkTheme : DefaultTheme}
          >
            <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(dashboard)" />
              <Stack.Screen name="signin" />
              <Stack.Screen name="signup" />
            </Stack>
          </NavigationThemeProvider>
        </Theme>
      </PortalProvider>
    </TamaguiProvider>
  )
}
