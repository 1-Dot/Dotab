import { computed, ref } from 'vue'
import { BILI_NOTIFY_KEY, BILI_TOVIEW_KEY } from '../data/storageKeys'
import { BILI_ORIGINS } from '../model/biliUnread'
import { SITES } from '../model/siteUnread'
import { useToastStore } from '../stores/toast'
import type { History } from './history'

interface UnreadSource {
  id: string
  label: string
  note: string
  // 没拿到权限时提示里的名字
  name: string
  notifyKey: string
  origins: string[]
  permissions: chrome.runtime.ManifestPermission[]
}

const SOURCES: UnreadSource[] = [
  {
    id: 'bili',
    label: 'B站',
    note: '回复、@、赞、系统通知和关注的人的私信，大约每分钟查一次。点数字打开消息中心；右键菜单里“消息”右边也有。',
    name: 'B站',
    notifyKey: BILI_NOTIFY_KEY,
    origins: BILI_ORIGINS,
    permissions: [],
  },
  {
    id: 'bili-toview',
    label: 'B站稍后再看总数',
    note: '右键菜单里“稍后再看”右边显示一共几个视频，大约三分钟查一次。',
    name: 'B站',
    notifyKey: BILI_TOVIEW_KEY,
    origins: BILI_ORIGINS,
    permissions: [],
  },
  {
    ...SITES.youtube,
    label: 'YouTube',
    note: '铃铛里的新通知，大约每分钟查一次。点数字打开 YouTube。',
  },
  {
    ...SITES.github,
    label: 'GitHub',
    note: '未读通知，大约两分钟查一次，数不出条数时只显示一个点。点它打开通知页；右键菜单里“通知”右边也有。',
  },
]

const extensionApi = () => (globalThis as { chrome?: typeof chrome }).chrome

// 未读数（B站、YouTube、GitHub）：开的时候才向 Chrome 要那个网站的权限（会弹一次授权框），关掉时把权限还回去。
// 开关和权限都只在这台电脑上，不跟着同步走
export function useUnreadSwitches(history: History) {
  const toastStore = useToastStore()

  const makeSwitch = (source: UnreadSource) => {
    const on = ref(false)
    const request = { origins: source.origins, permissions: source.permissions }

    const remember = (value: boolean) => {
      const local = extensionApi()?.storage?.local
      if (!local) return Promise.resolve()
      return local.set({ [source.notifyKey]: value }).catch(() => undefined)
    }

    const load = async () => {
      const api = extensionApi()
      if (!api?.storage?.local || !api.permissions) return
      try {
        const stored = await api.storage.local.get([source.notifyKey])
        on.value = stored[source.notifyKey] === true && (await api.permissions.contains(request))
      } catch {
        on.value = false
      }
    }

    // 撤销时再开一次也要权限：以前给过的 Chrome 不会再弹框
    const apply = (want: boolean) => (want ? turnOn() : turnOff())
    const step = (want: boolean) => ({
      id: `unread-${source.id}`,
      label: `未读数：${source.label}`,
      undo: () => void apply(!want),
      redo: () => void apply(want),
    })

    const turnOff = () => {
      on.value = false
      void remember(false)
      // B站 的两个开关用同一份权限：另一个还开着就不还
      const shared = switches.some(
        (other) => other.id !== source.id && other.on.value && other.origins.join() === source.origins.join(),
      )
      if (!shared) extensionApi()?.permissions?.remove(request).catch(() => undefined)
    }

    // 返回开成了没有
    const turnOn = async (): Promise<boolean> => {
      // 要在这次点击里直接调用，Chrome 才肯弹授权框；等授权时开关先显示为开，没拿到再关回去
      on.value = true
      const permissions = extensionApi()?.permissions
      // 开发模式里没有扩展 API，只切换开关
      if (!permissions) return true
      try {
        const granted = await permissions.request(request)
        on.value = granted
        if (granted) await remember(true)
        else toastStore.show(`没有拿到访问 ${source.name} 的权限，没打开`)
        return granted
      } catch {
        on.value = false
        return false
      }
    }

    const set = async (want: boolean) => {
      if (want ? await turnOn() : (turnOff(), true)) history.record(step(want))
    }

    return { ...source, on, load, set: (want: boolean) => void set(want) }
  }

  const switches = SOURCES.map(makeSwitch)
  const load = () => {
    for (const item of switches) void item.load()
  }
  load()

  const summary = computed(() => {
    const n = switches.filter((item) => item.on.value).length
    return n ? `开了 ${n} 个` : '关'
  })

  return { switches, load, summary, open: ref(false) }
}
