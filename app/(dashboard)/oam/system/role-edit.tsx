import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'

import { PageBreadcrumb } from '@/components/PageBreadcrumb'
import { AppInput } from '@/components/form/Input'
import { AppTextArea } from '@/components/form/TextArea'
import { AppButton } from '@/components/ui/Button'
import {
  errorMessage,
  findRoleRowById,
  getRoleDetail,
  isNotFoundError,
  saveRole,
  type RoleListRow,
  type RolePayload,
} from '@/lib/api/role-edit'

/**
 * 菜单权限树，逐项对齐 Vue 源站 role/index.vue 的 MENU_PERMISSION_TREE。
 * 顶层共 7 个分组：在线监测 / 诊断分析 / 统计报表 / 运维管理 / 光伏大屏 /
 * 电站管理 / 系统管理。叶子权限共 33 项（运维管理下的“租户管理”是二级分组）。
 */
type PermissionLeaf = { key: string; title: string }
type PermissionGroup = { children: PermissionNode[]; key: string; title: string }
type PermissionNode = PermissionGroup | PermissionLeaf

const PERMISSION_TREE: PermissionNode[] = [
  {
    key: 'monitor',
    title: '在线监测',
    children: [
      { key: 'monitor-station', title: '电站监测' },
      { key: 'monitor-device', title: '设备监测' },
    ],
  },
  {
    key: 'analysis',
    title: '诊断分析',
    children: [
      { key: 'analysis-station', title: '电站分析' },
      { key: 'analysis-dispatch', title: '异常组串派单' },
      { key: 'analysis-string', title: '电站组串分析' },
      { key: 'analysis-pollution', title: '电站污染分析' },
    ],
  },
  {
    key: 'report',
    title: '统计报表',
    children: [{ key: 'report-generation', title: '发电量统计' }],
  },
  {
    key: 'ops',
    title: '运维管理',
    children: [
      { key: 'ops-edit-order', title: '编辑工单' },
      { key: 'ops-view-order', title: '查看工单' },
      { key: 'ops-alarm', title: '告警处理' },
      { key: 'ops-alarm-order', title: '告警工单' },
      { key: 'ops-inspection', title: '巡检单' },
      { key: 'ops-string', title: '组串维护单' },
      { key: 'ops-billing', title: '计费管理' },
      {
        key: 'ops-tenant',
        title: '租户管理',
        children: [
          { key: 'ops-tenant-list', title: '租户列表' },
          { key: 'ops-tenant-edit', title: '编辑租户' },
        ],
      },
    ],
  },
  { key: 'big-screen', title: '光伏大屏' },
  {
    key: 'station',
    title: '电站管理',
    children: [
      { key: 'station-list', title: '电站列表' },
      { key: 'station-device-list', title: '设备列表' },
      { key: 'station-fetch', title: '获取电站' },
      { key: 'station-device-fetch', title: '获取设备' },
      { key: 'station-info', title: '电站信息' },
      { key: 'station-device-info', title: '设备信息' },
      { key: 'station-string', title: '组串信息' },
      { key: 'station-realtime', title: '实时监测' },
    ],
  },
  {
    key: 'system',
    title: '系统管理',
    children: [
      { key: 'system-settlement', title: '结算组织' },
      { key: 'system-account', title: '账号管理' },
      { key: 'system-role', title: '角色管理' },
      { key: 'system-role-edit', title: '编辑角色' },
      { key: 'system-account-edit', title: '编辑账号' },
      { key: 'system-ops-query', title: '运维查询权限' },
      { key: 'system-ops-edit', title: '运维编辑权限' },
      { key: 'system-full-hours', title: '满发小时分析' },
    ],
  },
]

function isPermissionGroup(node: PermissionNode): node is PermissionGroup {
  return 'children' in node
}

function leafKeysOf(node: PermissionNode): string[] {
  return isPermissionGroup(node)
    ? node.children.flatMap((child) => leafKeysOf(child))
    : [node.key]
}

const LEAF_TITLES = new Map<string, string>()
const GROUP_NODES = new Map<string, PermissionGroup>()

function indexNodes(nodes: PermissionNode[]) {
  for (const node of nodes) {
    if (isPermissionGroup(node)) {
      GROUP_NODES.set(node.key, node)
      indexNodes(node.children)
    } else {
      LEAF_TITLES.set(node.key, node.title)
    }
  }
}

indexNodes(PERMISSION_TREE)

const ALL_GROUPS = (() => {
  const groups: PermissionGroup[] = []
  const walk = (nodes: PermissionNode[]) => {
    for (const node of nodes) {
      if (isPermissionGroup(node)) {
        groups.push(node)
        walk(node.children)
      }
    }
  }
  walk(PERMISSION_TREE)
  return groups
})()

const TOTAL_PERMISSION_COUNT = LEAF_TITLES.size

type LoadState = 'error' | 'loading' | 'missing' | 'ready'

type FormState = {
  handleWorkOrder: boolean
  name: string
  remark: string
}

const EMPTY_FORM: FormState = {
  handleWorkOrder: true,
  name: '',
  remark: '',
}

function normalizeWorkOrder(value: unknown): boolean {
  if (value === false || value === 0 || value === '0' || value === 'false') {
    return false
  }
  return true
}

function remarkOf(row: { remake?: null | string; remark?: null | string }) {
  return row.remark ?? row.remake ?? ''
}

function display(value: unknown, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback
  return String(value)
}

function stateLabel(state: unknown) {
  if (state === 'enable' || state === '0') return '启用'
  if (state === 'disable' || state === '1') return '禁用'
  return '未知'
}

/**
 * 把后端返回的 menuPermissions 拆成“树内叶子”和“未知键”。
 * 若后端返回的是分组 key（Ant Tree 全选时会出现），则展开为全部叶子。
 * 未知键会原样保留，避免保存时丢数据。
 */
function normalizePermissions(raw: unknown): {
  extra: string[]
  selected: Set<string>
} {
  const selected = new Set<string>()
  const extra = new Set<string>()
  if (!Array.isArray(raw)) return { extra: [], selected }
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const key = item.trim()
    if (!key) continue
    if (LEAF_TITLES.has(key)) {
      selected.add(key)
      continue
    }
    const group = GROUP_NODES.get(key)
    if (group) {
      for (const leaf of leafKeysOf(group)) selected.add(leaf)
      continue
    }
    extra.add(key)
  }
  return { extra: [...extra], selected }
}

/** 复刻 Ant Tree 的 checkedKeys：叶子全选时补上对应分组 key。 */
function buildPermissions(selected: Set<string>, extra: string[]): string[] {
  const keys = new Set<string>(selected)
  for (const group of ALL_GROUPS) {
    const leaves = leafKeysOf(group)
    if (leaves.length > 0 && leaves.every((leaf) => selected.has(leaf))) {
      keys.add(group.key)
    }
  }
  for (const key of extra) keys.add(key)
  return [...keys]
}

function Field({
  children,
  label,
  required,
}: {
  children: ReactNode
  label: string
  required?: boolean
}) {
  return (
    <YStack gap={5} width="100%">
      <Text fontSize={12} color="$gray10">
        {label}
        {required ? <Text color="$red10"> *</Text> : null}
      </Text>
      {children}
    </YStack>
  )
}

function ToggleSwitch({
  onChange,
  value,
}: {
  onChange: (next: boolean) => void
  value: boolean
}) {
  return (
    <Pressable
      accessibilityLabel="是否处理工单"
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
    >
      <XStack items="center" gap={10}>
        <YStack
          width={46}
          height={26}
          rounded={999}
          bg={(value ? '$blue9' : '$gray5') as any}
          px={3}
          justify="center"
        >
          <YStack
            width={20}
            height={20}
            rounded={999}
            bg="#fff"
            self={value ? 'flex-end' : 'flex-start'}
          />
        </YStack>
        <Text fontSize={13} color="$gray11">
          {value ? '是 · 参与工单处理' : '否 · 不参与工单处理'}
        </Text>
      </XStack>
    </Pressable>
  )
}

function CheckVisual({ state }: { state: 'all' | 'none' | 'partial' }) {
  const active = state !== 'none'
  return (
    <YStack
      width={17}
      height={17}
      rounded={4}
      borderWidth={1}
      borderColor={(active ? '$blue9' : '$gray7') as any}
      bg={(active ? '$blue9' : 'transparent') as any}
      items="center"
      justify="center"
    >
      {state === 'all' ? (
        <Text fontSize={10} fontWeight="700" color="#fff">
          ✓
        </Text>
      ) : state === 'partial' ? (
        <Text fontSize={10} fontWeight="700" color="#fff">
          –
        </Text>
      ) : null}
    </YStack>
  )
}

function GroupCheck({
  label,
  onPress,
  state,
}: {
  label: string
  onPress: () => void
  state: 'all' | 'none' | 'partial'
}) {
  return (
    <Pressable
      accessibilityLabel={`${label}全选`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: state === 'all' }}
      onPress={onPress}
    >
      <CheckVisual state={state} />
    </Pressable>
  )
}

function PermissionChip({
  active,
  label,
  onPress,
}: {
  active: boolean
  label: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: active }}
      onPress={onPress}
    >
      <XStack
        items="center"
        gap={7}
        px={10}
        py={8}
        rounded={8}
        borderWidth={1}
        borderColor={(active ? '$blue9' : '$borderColor') as any}
        bg={(active ? '$blue3' : '$background') as any}
      >
        <CheckVisual state={active ? 'all' : 'none'} />
        <Text fontSize={12} color="$color">
          {label}
        </Text>
      </XStack>
    </Pressable>
  )
}

function PermissionGroupCard({
  depth = 0,
  group,
  onToggleGroup,
  onToggleLeaf,
  selected,
}: {
  depth?: number
  group: PermissionGroup
  onToggleGroup: (group: PermissionGroup) => void
  onToggleLeaf: (key: string) => void
  selected: Set<string>
}) {
  const leaves = leafKeysOf(group)
  const selectedCount = leaves.filter((key) => selected.has(key)).length
  const state: 'all' | 'none' | 'partial' =
    selectedCount === 0
      ? 'none'
      : selectedCount === leaves.length
        ? 'all'
        : 'partial'
  const nested = depth > 0

  return (
    <YStack
      gap={10}
      p={nested ? 10 : 14}
      rounded={10}
      borderWidth={1}
      borderColor="$borderColor"
      bg={(nested ? '$gray2' : '$background') as any}
    >
      <XStack items="center" justify="space-between" gap={10} flexWrap="wrap">
        <XStack items="center" gap={8}>
          <GroupCheck
            label={group.title}
            state={state}
            onPress={() => onToggleGroup(group)}
          />
          <Text fontSize={nested ? 12 : 13} fontWeight="600" color="$color">
            {group.title}
          </Text>
        </XStack>
        <Text fontSize={11} color="$gray10">
          {selectedCount} / {leaves.length}
        </Text>
      </XStack>

      <XStack flexWrap="wrap" gap={7}>
        {group.children.map((node) =>
          isPermissionGroup(node) ? (
            <YStack key={node.key} width="100%" pt={2}>
              <PermissionGroupCard
                depth={depth + 1}
                group={node}
                selected={selected}
                onToggleGroup={onToggleGroup}
                onToggleLeaf={onToggleLeaf}
              />
            </YStack>
          ) : (
            <PermissionChip
              key={node.key}
              active={selected.has(node.key)}
              label={node.title}
              onPress={() => onToggleLeaf(node.key)}
            />
          )
        )}
      </XStack>
    </YStack>
  )
}

function SinglePermissionCard({
  active,
  label,
  onToggle,
}: {
  active: boolean
  label: string
  onToggle: () => void
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: active }}
      onPress={onToggle}
    >
      <XStack
        p={14}
        rounded={10}
        borderWidth={1}
        borderColor={(active ? '$blue9' : '$borderColor') as any}
        bg={(active ? '$blue3' : '$background') as any}
        items="center"
        justify="space-between"
        gap={10}
      >
        <XStack items="center" gap={8}>
          <CheckVisual state={active ? 'all' : 'none'} />
          <Text fontSize={13} fontWeight="600" color="$color">
            {label}
          </Text>
        </XStack>
        <Text fontSize={11} color="$gray10">
          1 项
        </Text>
      </XStack>
    </Pressable>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <XStack gap={10} flexWrap="wrap">
      <Text width={72} fontSize={12} color="$gray10">
        {label}
      </Text>
      <Text flex={1} minW={0} fontSize={12} color="$color">
        {value}
      </Text>
    </XStack>
  )
}

export default function RoleEditPage() {
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id?: string }>()
  const rawId = typeof id === 'string' ? id.trim() : ''
  const roleId = rawId && rawId !== '0' ? rawId : ''
  const editing = Boolean(roleId)

  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [extraPermissions, setExtraPermissions] = useState<string[]>([])
  const [loadState, setLoadState] = useState<LoadState>(
    editing ? 'loading' : 'ready'
  )
  const [fallbackRow, setFallbackRow] = useState<null | RoleListRow>(null)
  const [fallbackEdit, setFallbackEdit] = useState(false)
  const [fallbackAck, setFallbackAck] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<null | string>(null)
  const [notice, setNotice] = useState<null | string>(null)
  const [nameError, setNameError] = useState(false)
  const redirectTimer = useRef<null | ReturnType<typeof setTimeout>>(null)

  useEffect(() => {
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    setError(null)
    setNotice(null)
    setNameError(false)
    setFallbackRow(null)
    setFallbackEdit(false)
    setFallbackAck(false)
    setSelected(new Set())
    setExtraPermissions([])
    setForm({ ...EMPTY_FORM })

    const applyMissing = async () => {
      let row: null | RoleListRow = null
      try {
        row = await findRoleRowById(roleId)
      } catch {
        row = null
      }
      if (cancelled) return
      setFallbackRow(row)
      if (row) {
        setForm({
          handleWorkOrder: true,
          name: typeof row.name === 'string' ? row.name : '',
          remark: remarkOf(row),
        })
      }
      setLoadState('missing')
    }

    if (!editing) {
      setLoadState('ready')
      return () => {
        cancelled = true
      }
    }

    setLoadState('loading')

    const run = async () => {
      try {
        const detail = await getRoleDetail(roleId)
        if (cancelled) return
        if (
          !detail ||
          detail.id === null ||
          detail.id === undefined ||
          String(detail.id) === ''
        ) {
          await applyMissing()
          return
        }
        const normalized = normalizePermissions(detail.menuPermissions)
        setSelected(normalized.selected)
        setExtraPermissions(normalized.extra)
        setForm({
          handleWorkOrder: normalizeWorkOrder(detail.handleWorkOrder),
          name: typeof detail.name === 'string' ? detail.name : '',
          remark: remarkOf(detail),
        })
        setLoadState('ready')
      } catch (err) {
        if (cancelled) return
        if (isNotFoundError(err)) {
          await applyMissing()
          return
        }
        setLoadState('error')
        setError(errorMessage(err, '加载角色详情失败'))
      }
    }

    void run()

    return () => {
      cancelled = true
    }
  }, [editing, reloadKey, roleId])

  const updateForm = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const onNameChange = (value: string) => {
    updateForm('name', value.slice(0, 50))
    if (nameError && value.trim()) setNameError(false)
  }

  const onRemarkChange = (value: string) => {
    updateForm('remark', value.slice(0, 200))
  }

  const toggleLeaf = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleGroup = (group: PermissionGroup) => {
    const leaves = leafKeysOf(group)
    setSelected((prev) => {
      const next = new Set(prev)
      const allSelected = leaves.every((key) => next.has(key))
      for (const key of leaves) {
        if (allSelected) next.delete(key)
        else next.add(key)
      }
      return next
    })
  }

  const retry = () => {
    setReloadKey((value) => value + 1)
  }

  const goList = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/oam/system/role' as any)
  }

  const startCreate = () => {
    if (!editing) {
      setForm({ ...EMPTY_FORM })
      setSelected(new Set())
      setExtraPermissions([])
      setFallbackRow(null)
      setFallbackEdit(false)
      setFallbackAck(false)
      setError(null)
      setNotice(null)
      setNameError(false)
      setLoadState('ready')
      return
    }
    router.replace('/oam/system/role-edit' as any)
  }

  const canEdit =
    loadState === 'ready' ||
    (loadState === 'missing' && fallbackEdit && fallbackRow !== null)
  const needsFallbackAck = loadState === 'missing'
  const canSave = canEdit && !saving && (!needsFallbackAck || fallbackAck)

  const handleSave = async () => {
    if (!canSave) return
    const name = form.name.trim()
    if (!name) {
      setNameError(true)
      setError('请输入角色名称')
      return
    }

    setSaving(true)
    setError(null)
    setNameError(false)
    try {
      const payload: RolePayload = {
        handleWorkOrder: form.handleWorkOrder,
        menuPermissions: buildPermissions(selected, extraPermissions),
        name,
        remark: form.remark.trim(),
      }
      if (editing) payload.id = roleId

      const result = await saveRole(payload)
      if (result.code !== 0 && result.code !== 200) {
        setError(result.msg || '保存失败')
        setSaving(false)
        return
      }

      setNotice('保存成功，正在返回角色列表…')
      if (redirectTimer.current) clearTimeout(redirectTimer.current)
      redirectTimer.current = setTimeout(() => {
        router.replace('/oam/system/role' as any)
      }, 600)
    } catch (err) {
      if (isNotFoundError(err)) {
        setError(
          '保存接口暂不可用（HTTP 404），角色未保存。请后端确认 /api/aofei-system/role/save。'
        )
      } else {
        setError(errorMessage(err, '保存失败'))
      }
      setSaving(false)
    }
  }

  const title = editing ? '编辑角色' : '新建角色'

  return (
    <YStack gap={20} width="100%">
      <PageBreadcrumb pageTitle={title}  hideTitle />

      <XStack
        justify="space-between"
        items="flex-end"
        gap={12}
        flexWrap="wrap"
        width="100%"
      >
        <YStack gap={4}>
          <Text fontSize={24} fontWeight="700" color="$color" letterSpacing={-0.4}>
            {title}
          </Text>
          <Text fontSize={13} color="$gray10">
            {editing
              ? `ID ${roleId} · 菜单权限按源站分组配置`
              : '填写角色信息，并按分组分配菜单权限'}
          </Text>
        </YStack>
        <XStack gap={8}>
          <AppButton size="sm" variant="outline" onPress={goList}>
            返回
          </AppButton>
          <AppButton size="sm" disabled={!canSave} onPress={() => void handleSave()}>
            {saving ? '保存中…' : '保存'}
          </AppButton>
        </XStack>
      </XStack>

      {error && loadState !== 'error' ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          px={14}
          py={10}
        >
          <Text fontSize={13} color="$red10">
            {error}
          </Text>
        </YStack>
      ) : null}

      {notice ? (
        <YStack
          rounded={10}
          borderWidth={1}
          borderColor="$green7"
          bg="$green2"
          px={14}
          py={10}
        >
          <Text fontSize={13} color="$green10">
            {notice}
          </Text>
        </YStack>
      ) : null}

      {loadState === 'loading' ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$borderColor"
          bg="$backgroundStrong"
          p={28}
          items="center"
        >
          <Text fontSize={13} color="$gray10">
            正在加载角色详情…
          </Text>
        </YStack>
      ) : null}

      {loadState === 'error' ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$red7"
          bg="$red2"
          p={18}
          gap={12}
        >
          <Text fontSize={14} fontWeight="700" color="$red10">
            角色详情加载失败
          </Text>
          <Text fontSize={13} color="$red10">
            {error ?? '请稍后重试'}
          </Text>
          <XStack gap={8} flexWrap="wrap">
            <AppButton size="sm" variant="outline" onPress={retry}>
              重试
            </AppButton>
            <AppButton size="sm" onPress={startCreate}>
              改为新建角色
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={goList}>
              返回角色列表
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {loadState === 'missing' && !fallbackEdit ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$yellow7"
          bg="$yellow2"
          p={18}
          gap={14}
        >
          <YStack gap={4}>
            <Text fontSize={15} fontWeight="700" color="$yellow10">
              角色详情暂不可用（HTTP 404）
            </Text>
            <Text fontSize={13} color="$yellow10">
              {`详情接口 GET /api/aofei-system/role/${roleId} 返回 404，无法读取该角色已分配的菜单权限。为避免覆盖线上权限，本页默认只读，并且不会推测或伪造任何权限。`}
            </Text>
          </YStack>

          {fallbackRow ? (
            <YStack rounded={10} bg="$backgroundStrong" p={12} gap={8}>
              <InfoRow label="名称" value={display(fallbackRow.name)} />
              <InfoRow label="描述" value={display(remarkOf(fallbackRow))} />
              <InfoRow label="状态" value={stateLabel(fallbackRow.state)} />
              <InfoRow label="创建时间" value={display(fallbackRow.createTime)} />
              <InfoRow label="菜单权限" value="未加载（详情接口不可用）" />
            </YStack>
          ) : (
            <Text fontSize={12} color="$yellow10">
              未能在角色列表中找到该 ID 对应的行，因此无法读取名称和描述。
            </Text>
          )}

          <XStack gap={8} flexWrap="wrap">
            <AppButton size="sm" onPress={startCreate}>
              新建角色
            </AppButton>
            {fallbackRow ? (
              <AppButton
                size="sm"
                variant="outline"
                onPress={() => setFallbackEdit(true)}
              >
                基于列表信息继续编辑
              </AppButton>
            ) : null}
            <AppButton size="sm" variant="outline" onPress={retry}>
              重试加载
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={goList}>
              返回角色列表
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {loadState === 'missing' && fallbackEdit ? (
        <YStack
          rounded={14}
          borderWidth={1}
          borderColor="$yellow7"
          bg="$yellow2"
          p={16}
          gap={10}
        >
          <Text fontSize={14} fontWeight="700" color="$yellow10">
            正在基于列表行编辑（权限未知）
          </Text>
          <Text fontSize={12} color="$yellow10">
            {`详情接口 404，已分配的菜单权限和“是否处理工单”均未能读取。下方权限全部为空、没有预勾选；处理工单开关默认显示为“是”。保存将以当前勾选结果覆盖原权限。`}
          </Text>
          <Pressable
            accessibilityLabel="我已知晓权限未能加载"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: fallbackAck }}
            onPress={() => setFallbackAck((prev) => !prev)}
          >
            <XStack items="center" gap={8}>
              <CheckVisual state={fallbackAck ? 'all' : 'none'} />
              <Text fontSize={12} color="$yellow10">
                我已知晓：权限未能加载，继续保存将覆盖原权限
              </Text>
            </XStack>
          </Pressable>
          <XStack gap={8} flexWrap="wrap">
            <AppButton
              size="sm"
              variant="outline"
              onPress={() => {
                setFallbackEdit(false)
                setFallbackAck(false)
              }}
            >
              取消编辑
            </AppButton>
            <AppButton size="sm" variant="outline" onPress={retry}>
              重试加载
            </AppButton>
          </XStack>
        </YStack>
      ) : null}

      {canEdit ? (
        <XStack flexWrap="wrap" gap={16} items="flex-start" width="100%">
          <YStack
            flex={1}
            minW={280}
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={16}
          >
            <YStack gap={2}>
              <Text fontSize={15} fontWeight="700" color="$color">
                基本信息
              </Text>
              <Text fontSize={11} color="$gray10">
                名称必填，最多 50 字；描述最多 200 字。
              </Text>
            </YStack>

            <Field label="名称" required>
              <AppInput
                error={nameError}
                hint={nameError ? '请输入角色名称' : undefined}
                value={form.name}
                onChangeText={onNameChange}
                placeholder="请输入角色名称"
              />
              <XStack justify="flex-end" width="100%">
                <Text fontSize={11} color="$gray10">
                  {form.name.length} / 50
                </Text>
              </XStack>
            </Field>

            <Field label="是否处理工单">
              <ToggleSwitch
                value={form.handleWorkOrder}
                onChange={(next) => updateForm('handleWorkOrder', next)}
              />
              {loadState === 'missing' ? (
                <Text fontSize={11} color="$gray10">
                  该字段未能从详情读取，保存时按当前开关写入。
                </Text>
              ) : null}
            </Field>

            <Field label="描述">
              <AppTextArea
                value={form.remark}
                onChangeText={onRemarkChange}
                placeholder="请输入角色描述"
                numberOfLines={4}
              />
              <XStack justify="flex-end" width="100%">
                <Text fontSize={11} color="$gray10">
                  {form.remark.length} / 200
                </Text>
              </XStack>
            </Field>

            {editing ? (
              <YStack gap={6} pt={2}>
                <InfoRow label="角色 ID" value={roleId} />
              </YStack>
            ) : null}
          </YStack>

          <YStack
            flex={1}
            minW={280}
            rounded={14}
            borderWidth={1}
            borderColor="$borderColor"
            bg="$backgroundStrong"
            p={18}
            gap={12}
          >
            <XStack
              justify="space-between"
              items="center"
              gap={8}
              flexWrap="wrap"
            >
              <YStack gap={2}>
                <Text fontSize={15} fontWeight="700" color="$color">
                  菜单权限分配
                </Text>
                <Text fontSize={11} color="$gray10">
                  按源站 7 个分组，共 {TOTAL_PERMISSION_COUNT} 项
                </Text>
              </YStack>
              <Text fontSize={12} color="$blue10">
                已选 {selected.size} / {TOTAL_PERMISSION_COUNT}
              </Text>
            </XStack>

            {extraPermissions.length > 0 ? (
              <Text fontSize={11} color="$gray10">
                详情中还包含 {extraPermissions.length} 个当前菜单树未收录的权限键，保存时会原样保留。
              </Text>
            ) : null}

            {loadState === 'missing' ? (
              <Text fontSize={11} color="$yellow10">
                权限未能加载，当前为空。请按需重新勾选，保存会覆盖原权限。
              </Text>
            ) : null}

            {PERMISSION_TREE.map((node) =>
              isPermissionGroup(node) ? (
                <PermissionGroupCard
                  key={node.key}
                  group={node}
                  selected={selected}
                  onToggleGroup={toggleGroup}
                  onToggleLeaf={toggleLeaf}
                />
              ) : (
                <SinglePermissionCard
                  key={node.key}
                  active={selected.has(node.key)}
                  label={node.title}
                  onToggle={() => toggleLeaf(node.key)}
                />
              )
            )}
          </YStack>
        </XStack>
      ) : null}
    </YStack>
  )
}
