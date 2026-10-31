import RoleListPage from '@/app/(dashboard)/oam/system/role'
import { PlatformGate } from '@/components/PlatformGate'

export default function ChargingRolePage() {
  return (
    <PlatformGate platform="charging" title="营账 · 角色管理">
      <RoleListPage />
    </PlatformGate>
  )
}
