import type { AppPlatform } from '@/lib/api/client'

export type DefaultCredential = {
  password: string
  username: string
}

/**
 * Optional dev-only prefills. Values come from local `.env` (gitignored),
 * never from committed source. Empty values simply leave the form blank.
 */
export const DEFAULT_CREDENTIALS: Record<AppPlatform, DefaultCredential> = {
  oam: {
    password: process.env.EXPO_PUBLIC_OAM_PASSWORD ?? '',
    username: process.env.EXPO_PUBLIC_OAM_USERNAME ?? '',
  },
  charging: {
    password: process.env.EXPO_PUBLIC_CHARGING_PASSWORD ?? '',
    username: process.env.EXPO_PUBLIC_CHARGING_USERNAME ?? '',
  },
}
