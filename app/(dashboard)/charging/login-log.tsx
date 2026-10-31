import LoginLogPage from '@/app/(dashboard)/oam/system/login-log'
import { PlatformGate } from '@/components/PlatformGate'

export default function ChargingLoginLogPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 登录日志">
      <LoginLogPage />
    </PlatformGate>
  )
}
