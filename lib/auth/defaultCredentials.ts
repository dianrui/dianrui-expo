import type { AppPlatform } from '@/lib/api/client'

export type DefaultCredential = {
  password: string
  username: string
}

/**
 * 各平台的默认登录账号（业务提供，登录页预填，切换平台时同步切换）。
 *
 * 仍可用本地 `.env`（gitignored）覆盖，方便测试环境换成别的账号：
 * `EXPO_PUBLIC_OAM_USERNAME` / `EXPO_PUBLIC_OAM_PASSWORD`、
 * `EXPO_PUBLIC_CHARGING_USERNAME` / `EXPO_PUBLIC_CHARGING_PASSWORD`。
 */
export const DEFAULT_CREDENTIALS: Record<AppPlatform, DefaultCredential> = {
  oam: {
    username: process.env.EXPO_PUBLIC_OAM_USERNAME?.trim() || '13723611072',
    password: process.env.EXPO_PUBLIC_OAM_PASSWORD || 'Aofei123@',
  },
  charging: {
    username: process.env.EXPO_PUBLIC_CHARGING_USERNAME?.trim() || '13632465318',
    password: process.env.EXPO_PUBLIC_CHARGING_PASSWORD || '13632465318',
  },
}
