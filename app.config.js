const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] || 'dianrui-expo'
const forGithubPages = process.env.GITHUB_PAGES === '1'

/** @type {import('expo/config').ExpoConfig} */
const expoConfig = {
  name: 'Dianrui',
  slug: 'dianrui-expo',
  description: 'Cross-platform admin console built with Expo and Tamagui.',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: 'dianrui',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
  },
  android: {
    package: 'com.dianrui.app',
    adaptiveIcon: {
      backgroundColor: '#E8F6EF',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        resizeMode: 'contain',
        backgroundColor: '#ffffff',
      },
    ],
    'expo-image',
  ],
  experiments: {
    typedRoutes: true,
    ...(forGithubPages ? { baseUrl: `/${repoName}` } : {}),
  },
}

module.exports = { expo: expoConfig }
