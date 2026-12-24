// 搜索框下面的推荐：搜索联想、打开的标签页、收藏夹、浏览记录、Micatab 快捷方式。
import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import type { SiteSearchContext } from '../stores/ui'
import type { EngineId } from '../data/searchEngines'
import { fetchSuggestions, type EngineSuggestion } from '../utils/suggest/engine'
import {
  fetchSiteSuggestions,
  hasSitePermission,
  requestSitePermission,
  siteSuggestSource,
  type SiteSuggestSource,
} from '../utils/suggest/site'
import { LOCAL_KEYS, localGetJson, localSet } from '../data/storageKeys'
import {
  guessDefaultEngine,
  listDeviceTabs,
  listTabs,
  loadHistoryIndex,
  loadVisits,
  searchBookmarks,
  searchHistory,
  type DeviceTab,
  type HistoryEntry,
  type TabEntry,
} from '../utils/suggest/browser'
import {
  buildRows,
  deviceRows,
  findAutofill,
  rankUrls,
  siteOf,
  siteWeights,
  urlKey,
  visitScore,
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

  // 补全用的浏览记录（最近 90 天，点进搜索框时读一次），常去的网页再逐次读访问记录
  const index = shallowRef<HistoryEntry[]>([])
  const indexReady = ref(false)
  const scores = shallowRef(new Map<string, number>())
  const refreshIndex = async () => {
    const list = await loadHistoryIndex()
    index.value = list
    indexReady.value = true
    const visits = await loadVisits(list)
    const now = Date.now()
    const map = new Map<string, number>()
    for (const entry of list) {
      const v = visits.get(entry.url)
      if (v?.length) map.set(entry.url, visitScore(v, entry.visitCount, now))
    }
    scores.value = map
  }
  watch(
    () => options.active.value && prefs.value.history && prefs.value.autofill,
    (on) => {
      if (on) void refreshIndex()
    },
    { immediate: true },
  )
  const indexCandidates = computed<UrlCandidate[]>(() => {
    if (!prefs.value.history) return []
    const map = scores.value
    return index.value.map((h) => ({ ...h, source: 'history' as const, visitScore: map.get(h.url) }))
  })

  // 网站有多常用（快捷方式名字补全和网址补全撞上时比一比）
  const weights = computed(() => siteWeights(indexCandidates.value))
  const siteWeight = (url: string) => weights.value.get(siteOf(url)) ?? 0
  const sameSite = (a: string, b: string) => !!siteOf(a) && siteOf(a) === siteOf(b)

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

  // --- 站内搜索标签：用这个网站自己的联想 ---
  const siteSource = computed<SiteSuggestSource | null>(() =>
    options.site.value?.urlTemplate ? siteSuggestSource(options.site.value.urlTemplate) : null,
  )
  // B站 这类要权限的：给没给（这台电脑上），以及你说过不用的
  const permitted = ref(new Set<string>())
  const declined = ref(new Set<string>(localGetJson<string[]>(LOCAL_KEYS.siteSuggestDeclined) ?? []))
  const needsPermission = (source: SiteSuggestSource | null): source is Extract<SiteSuggestSource, { kind: 'bilibili' }> =>
    source?.kind === 'bilibili'
  const checkPermission = async (source: SiteSuggestSource | null) => {
    if (!needsPermission(source)) return
    const granted = await hasSitePermission(source.origins)
    const next = new Set(permitted.value)
    if (granted) next.add(source.kind)
    else next.delete(source.kind)
    permitted.value = next
  }
  watch(siteSource, (source) => void checkPermission(source), { immediate: true })
  // 在设置里或 Chrome 扩展页里收回权限时跟着变
  const permissionEvents = (globalThis as { chrome?: typeof chrome }).chrome?.permissions
  const recheck = () => void checkPermission(siteSource.value)
  permissionEvents?.onAdded?.addListener(recheck)
  permissionEvents?.onRemoved?.addListener(recheck)
  // 真正用来取联想的来源：要权限而没给时为 null（用默认搜索引擎的）
  const usableSource = computed<SiteSuggestSource | null>(() => {
    const source = siteSource.value
    if (needsPermission(source) && !permitted.value.has(source.kind)) return null
    return source
  })
  // 下拉底部那一行“用 bilibili 自己的联想词”：要权限、还没给、没说过不用
  const siteOffer = computed(() => {
    const source = siteSource.value
    if (!prefs.value.engine || !needsPermission(source)) return null
    if (permitted.value.has(source.kind) || declined.value.has(source.kind)) return null
    return { id: source.kind, name: source.name }
  })
  const acceptOffer = (): Promise<boolean> => {
    const source = siteSource.value
    if (!needsPermission(source)) return Promise.resolve(false)
    // 直接在点击里调用，Chrome 才肯弹授权框
    return requestSitePermission(source.origins).then((granted) => {
      void checkPermission(source)
      return granted
    })
  }
  const declineOffer = () => {
    const source = siteSource.value
    if (!needsPermission(source)) return
    const next = new Set(declined.value)
    next.add(source.kind)
    declined.value = next
    localSet(LOCAL_KEYS.siteSuggestDeclined, JSON.stringify([...next]))
  }
  const sourceKey = (source: SiteSuggestSource | null) =>
    !source ? '' : source.kind === 'engine' ? source.engine + (source.dataset ?? '') : source.kind === 'wikipedia' ? source.host : source.kind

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

  let engineSource = ''
  const loadEngine = (text: string, source: SiteSuggestSource | null) => {
    clearTimeout(engineTimer)
    engineAbort?.abort()
    engineAbort = null
    if (!prefs.value.engine) {
      engineList.value = []
      engineFor.value = ''
      return
    }
    // 换了来源（加上或去掉站内搜索标签）时旧联想不能留
    const key = sourceKey(source) || 'default:' + engine.value
    if (key !== engineSource) {
      engineSource = key
      engineList.value = []
      engineFor.value = ''
    }
    // 输入继续往下打时，先留着还说得通的旧联想，免得列表一闪
    const lower = text.toLowerCase()
    if (engineFor.value && lower.startsWith(engineFor.value.toLowerCase())) {
      engineList.value = engineList.value.filter((s) => s.kind === 'url' || s.text.toLowerCase().startsWith(lower))
    } else {
      engineList.value = []
    }
    engineTimer = setTimeout(() => {
      const controller = new AbortController()
      engineAbort = controller
      const request = source
        ? fetchSiteSuggestions(source, text, controller.signal)
        : fetchSuggestions(engine.value, text, controller.signal)
      request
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
    [() => options.query.value, () => options.site.value, prefs, engine, usableSource],
    ([text, site, , , source]) => {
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
      loadEngine(trimmed, site ? source : null)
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
    // Micatab 的快捷方式总是算进来，它们本来就在页面上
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
    // （常去的网页已经预先读好，打第一个字就能补）
    if (prefs.value.history && !indexReady.value && localFor.value.toLowerCase() !== text.toLowerCase()) return null
    return findAutofill(text, [...indexCandidates.value, ...candidates.value], boost)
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
    const list = [...candidates.value]
    // 预先读好的常去网页也参与排序，打第一个字时列表里就有它们（站内搜索只要联想词，不混进来）
    if (!options.site.value) for (const c of indexCandidates.value) if (c.typedCount || (c.visitCount ?? 0) >= 2) list.push(c)
    // 补全的是网站首页而首页本身没去过时，也给它一行，回车和点这一行一样
    const fill = autofill.value
    if (fill && !list.some((c) => urlKey(c.url) === urlKey(fill.url))) {
      list.push({ url: fill.url, title: '', source: 'history', typedCount: 1, lastVisit: Date.now() })
    }
    const urls = rankUrls(text, list, Date.now(), boost)
    return buildRows(text, urls, prefs.value.engine ? engineList.value : [], { autofill: autofill.value })
  })

  // 从推荐里删掉（例如从浏览记录删除后）
  // 同一个网页在浏览记录里可能有几种写法（http/https、带不带 www 和末尾的 /），都算这一行
  const historyUrlsFor = (url: string): string[] => {
    const key = urlKey(url)
    const urls = [...local.value, ...index.value.map((h) => ({ ...h, source: 'history' as const }))]
      .filter((c) => c.source === 'history' && urlKey(c.url) === key)
      .map((c) => c.url)
    return urls.length ? [...new Set(urls)] : [url]
  }
  const forget = (url: string) => {
    const key = urlKey(url)
    local.value = local.value.filter((c) => c.source !== 'history' || urlKey(c.url) !== key)
    index.value = index.value.filter((h) => urlKey(h.url) !== key)
    const left = forgetPicks(picks.value, url)
    if (left.length !== picks.value.length) setPicks(left)
  }

  return {
    siteWeight,
    sameSite,
    rows,
    autofill,
    engine,
    detectedEngine,
    forget,
    historyUrlsFor,
    anyOn,
    remember,
    siteOffer,
    acceptOffer,
    declineOffer,
  }
}
