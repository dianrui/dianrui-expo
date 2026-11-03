const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1] || 'dianrui-expo'
const forGithubPages = process.env.GITHUB_PAGES === '1'

/** @type {import('expo/config').ExpoConfig} */
const expoConfig = {
  // 应用名是两端共用的母品牌；页面上的站点名称按登录平台区分
  // （营账 → 电睿营账平台，运维 → 电睿运维平台），见 lib/brand.ts。
  name: '电睿',
  slug: 'dianrui-expo',
  description: '电睿营账平台 / 电睿运维平台 —— 光伏电站运维与营账结算一体化控制台。',
  version: '1.0.4',
  orientation: 'default',
  icon: './assets/images/icon.png',
  scheme: 'dianrui',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
  },
  android: {
    package: 'com.dianrui.app',
    versionCode: 5,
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
    // 浏览器标签页图标：由 assets/images/logo.png 主体裁切生成的 256×256 透明 PNG，
    // 构建时 Expo 会据此生成包含 16/32/48 三种尺寸的 favicon.ico。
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
    [
      'expo-image-picker',
      {
        photosPermission: '允许访问相册，用于上传设备铭牌与组串图纸。',
        cameraPermission: '允许使用相机，用于现场拍摄设备铭牌与组串图纸。',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    ...(forGithubPages ? { baseUrl: `/${repoName}` } : {}),
  },
}

module.exports = { expo: expoConfig }
