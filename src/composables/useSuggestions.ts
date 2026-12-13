// 搜索框下面的推荐：搜索联想、打开的标签页、收藏夹、浏览记录、Dotab 快捷方式。
import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import type { SiteSearchContext } from '../stores/ui'
import type { EngineId } from '../data/searchEngines'
import { fetchSuggestions, type EngineSuggestion } from '../utils/suggest/engine'
import {
  guessDefaultEngine,
  listDeviceTabs,
  listTabs,
  searchBookmarks,
  searchHistory,
  type DeviceTab,
  type TabEntry,
} from '../utils/suggest/browser'
import {
  buildRows,
  deviceRows,
  findAutofill,
  rankUrls,
  urlKey,
  type Autofill,
  type SuggestionRow,
  type UrlCandidate,
} from '../utils/suggest/rank'
import { forgetPicks, pickBoost, pickCandidates, recordPick, setPicks, usePicks } from '../utils/suggest/picks'

export function useSuggestions(options: {
  query: Ref<string> // 你打的字（方向键预览时不变）
  active: Ref<boolean> // 输入框有焦点
  site: Ref<SiteSearchContext | null>
}) {
  const settings = useSettingsStore()
  const shortcuts = useShortcutsStore()

  const prefs = computed(() => settings.suggest)
  const anyOn = computed(() => {
    const p = prefs.value
    return p.engine || p.tabs || p.bookmarks || p.history || p.devices
  })

  const engine = ref<EngineId>('google')
  const detectedEngine = ref<EngineId | null>(null)
  void guessDefaultEngine().then((id) => (detectedEngine.value = id))
  watch(
    [() => prefs.value.source, detectedEngine],
    ([source, detected]) => {
      engine.value = source === 'auto' ? (detected ?? 'google') : source
    },
    { immediate: true },
  )

  // --- 来源 ---
  const tabs = shallowRef<TabEntry[]>([])
  const local = shallowRef<UrlCandidate[]>([]) // 浏览记录和收藏夹，对应 localFor 这个输入
  const localFor = ref('')
  const engineList = shallowRef<EngineSuggestion[]>([])
  const engineFor = ref('')

  watch(
    () => options.active.value && prefs.value.tabs,
    (on) => {
      if (on) void listTabs().then((list) => (tabs.value = list))
    },
    { immediate: true },
  )

  // 其他设备的标签页：每次点进搜索框时读一次（Chrome 本地缓存的同步数据，不联网）
  const devices = shallowRef<DeviceTab[]>([])
  watch(
    () => options.active.value && prefs.value.devices,
    (on) => {
      if (on) void listDeviceTabs().then((list) => (devices.value = list))
    },
    { immediate: true },
  )
  const deviceCandidates = computed<UrlCandidate[]>(() =>
    prefs.value.devices ? devices.value.map((d) => ({ ...d, source: 'device' as const })) : [],
  )

  let localToken = 0
  let engineTimer: ReturnType<typeof setTimeout> | undefined
  let engineAbort: AbortController | null = null

  const loadLocal = async (text: string) => {
    const token = ++localToken
    const p = prefs.value
    const [history, bookmarks] = await Promise.all([
      p.history ? searchHistory(text) : Promise.resolve([]),
      p.bookmarks ? searchBookmarks(text) : Promise.resolve([]),
    ])
    if (token !== localToken) return
    local.value = [
      ...history.map((h) => ({ ...h, source: 'history' as const })),
      ...bookmarks.map((b) => ({ ...b, source: 'bookmark' as const })),
    ]
    localFor.value = text
  }

  const loadEngine = (text: string, site: SiteSearchContext | null) => {
    clearTimeout(engineTimer)
    engineAbort?.abort()
    engineAbort = null
    if (!prefs.value.engine) {
      engineList.value = []
      engineFor.value = ''
      return
    }
    // 输入继续往下打时，先留着还说得通的旧联想，免得列表一闪
    const lower = text.toLowerCase()
    if (engineFor.value && lower.startsWith(engineFor.value.toLowerCase())) {
      engineList.value = engineList.value.filter((s) => s.kind === 'url' || s.text.toLowerCase().startsWith(lower))
    } else {
      engineList.value = []
    }
    const dataset = site && /youtube\.com/.test(site.urlTemplate) ? ('yt' as const) : undefined
    engineTimer = setTimeout(() => {
      const controller = new AbortController()
      engineAbort = controller
      fetchSuggestions(engine.value, text, controller.signal, dataset)
        .then((list) => {
          if (controller.signal.aborted) return
          engineList.value = list
          engineFor.value = text
        })
        .catch(() => {
          // 断网或接口变了：只是没有联想
        })
    }, 60)
  }

  watch(
    [() => options.query.value, () => options.site.value, prefs, engine],
    ([text, site]) => {
      const trimmed = text.trim()
      if (!trimmed || !anyOn.value) {
        localToken++
        local.value = []
        localFor.value = ''
        clearTimeout(engineTimer)
        engineAbort?.abort()
        engineList.value = []
        engineFor.value = ''
        return
      }
      if (site) {
        // 站内搜索只要联想词
        localToken++
        local.value = []
      } else {
        void loadLocal(trimmed)
      }
      loadEngine(trimmed, site)
    },
    { deep: true },
  )

  // --- 记住你选过什么 ---
  const picks = usePicks()
  const picksOn = computed(() => prefs.value.learnPicks && prefs.value.history)
  const boost = (url: string) => (picksOn.value ? pickBoost(picks.value, options.query.value, url) : 0)
  // 打这些字时选了这个网页
  const remember = (typed: string, url: string, title = '') => {
    if (!picksOn.value || options.site.value) return
    setPicks(recordPick(picks.value, typed, url, title))
  }

  const candidates = computed<UrlCandidate[]>(() => {
    if (options.site.value) return []
    const p = prefs.value
    const list: UrlCandidate[] = [...local.value]
    if (picksOn.value) list.push(...pickCandidates(picks.value, options.query.value))
    if (p.tabs) list.push(...tabs.value.map((t) => ({ ...t, source: 'tab' as const })))
    list.push(...deviceCandidates.value)
    // Dotab 的快捷方式总是算进来，它们本来就在页面上
    list.push(...shortcuts.shortcuts.map((s) => ({ url: s.url, title: s.name, source: 'shortcut' as const })))
    if (p.engine) {
      for (const s of engineList.value) {
        if (s.kind === 'url') list.push({ url: s.text, title: s.title ?? '', source: 'engine' })
      }
    }
    return list
  })

  const autofill = computed<Autofill | null>(() => {
    const text = options.query.value
    if (options.site.value || !prefs.value.autofill || !text.trim() || text !== text.trim()) return null
    // 浏览记录还没跟上这次输入时不补，免得补错
    if (prefs.value.history && localFor.value.toLowerCase() !== text.toLowerCase()) return null
    return findAutofill(text, candidates.value, boost)
  })

  // 空搜索框点进来时显示的推荐（目前只有其他设备的标签页）
  const emptyRows = computed<SuggestionRow[]>(() => {
    if (options.site.value || !prefs.value.devices) return []
    // 这台电脑上已经开着的就不列了
    const open = new Set(prefs.value.tabs ? tabs.value.map((t) => 'u:' + urlKey(t.url)) : [])
    return deviceRows(deviceCandidates.value, { skip: open })
  })

  const rows = computed<SuggestionRow[]>(() => {
    const text = options.query.value.trim()
    if (!text) return emptyRows.value
    if (!anyOn.value) return []
    const urls = rankUrls(text, candidates.value, Date.now(), boost)
    return buildRows(text, urls, prefs.value.engine ? engineList.value : [], { autofill: autofill.value })
  })

  // 从推荐里删掉（例如从浏览记录删除后）
  // 同一个网页在浏览记录里可能有几种写法（http/https、带不带 www 和末尾的 /），都算这一行
  const historyUrlsFor = (url: string): string[] => {
    const key = urlKey(url)
    const urls = local.value.filter((c) => c.source === 'history' && urlKey(c.url) === key).map((c) => c.url)
    return urls.length ? urls : [url]
  }
  const forget = (url: string) => {
    const key = urlKey(url)
    local.value = local.value.filter((c) => c.source !== 'history' || urlKey(c.url) !== key)
    const left = forgetPicks(picks.value, url)
    if (left.length !== picks.value.length) setPicks(left)
  }

  return { rows, autofill, engine, detectedEngine, forget, historyUrlsFor, anyOn, remember }
}
