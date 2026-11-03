import type { LucideIcon } from 'lucide-react-native'
import {
  Calendar,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleUser,
  Ellipsis,
  Eye,
  FileText,
  LayoutGrid,
  List,
  Menu,
  Moon,
  Package,
  Pencil,
  Plug,
  RefreshCw,
  Sun,
  Table2,
  Trash,
  X,
} from 'lucide-react-native'
import type { ColorValue } from 'react-native'

import type { NavIconName } from '@/navigation/navItems'
import { gray } from '@/theme/colors'

/**
 * App glyphs are Lucide icons (`lucide-react-native`), not hand-drawn SVG paths:
 * one consistent 24×24 / 1.75px stroke set that inherits the caller's color.
 */

type IconProps = {
  name: NavIconName
  color?: ColorValue
  size?: number
}

const NAV_GLYPHS: Record<NavIconName, LucideIcon> = {
  grid: LayoutGrid,
  calendar: Calendar,
  user: CircleUser,
  list: List,
  table: Table2,
  page: FileText,
  chart: ChartColumn,
  box: Package,
  plug: Plug,
  dots: Ellipsis,
  chevron: ChevronDown,
}

export function NavIcon({ name, color = gray[600], size = 24 }: IconProps) {
  const Glyph = NAV_GLYPHS[name]
  if (!Glyph) return null
  return <Glyph color={String(color)} size={size} strokeWidth={1.75} />
}

export type UiGlyphName = 'chevron-left' | 'chevron-right' | 'eye' | 'pencil' | 'refresh' | 'trash'

/**
 * Line glyphs for inline row / card actions, mirroring the lucide icons the
 * source admin (`aofeine-yz`) renders in Ant Design card action bars.
 */
const UI_GLYPHS: Record<UiGlyphName, LucideIcon> = {
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  eye: Eye,
  pencil: Pencil,
  refresh: RefreshCw,
  trash: Trash,
}

export function UiGlyph({
  name,
  color = gray[600],
  size = 18,
}: {
  name: UiGlyphName
  color?: ColorValue
  size?: number
}) {
  const Glyph = UI_GLYPHS[name]
  if (!Glyph) return null
  return <Glyph color={String(color)} size={size} strokeWidth={1.75} />
}

export function SunIcon({ color = gray[600], size = 20 }: { color?: ColorValue; size?: number }) {
  return <Sun color={String(color)} size={size} strokeWidth={1.75} />
}

export function MoonIcon({ color = gray[600], size = 20 }: { color?: ColorValue; size?: number }) {
  return <Moon color={String(color)} size={size} strokeWidth={1.75} />
}

export function MenuIcon({ color = gray[600], size = 16 }: { color?: ColorValue; size?: number }) {
  return <Menu color={String(color)} size={size} strokeWidth={1.75} />
}

export function CloseIcon({ color = gray[600], size = 24 }: { color?: ColorValue; size?: number }) {
  return <X color={String(color)} size={size} strokeWidth={1.75} />
}
