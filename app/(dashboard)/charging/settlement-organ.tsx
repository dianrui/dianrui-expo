import SettlementOrganPage from '@/app/(dashboard)/oam/system/settlement-organ'
import { PlatformGate } from '@/components/PlatformGate'

export default function ChargingSettlementOrganPage() {
  return (
    <PlatformGate platform="charging" title="营账 · 结算组织">
      <SettlementOrganPage />
    </PlatformGate>
  )
}
