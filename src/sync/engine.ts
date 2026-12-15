// 多设备同步的执行部分，跑在扩展的后台脚本里（整个浏览器只有一份）：
// 快捷方式、设置和稍后读存一份到 chrome.storage.sync，登录同一个 Google 账号、
// 开着 Chrome 同步的电脑之间会自动传过去。开关只管这一台电脑。
//
// 以前每个新标签页各跑一份，开着几个新标签页就有几份在推、在拉，还要在页面关掉前抢着推。
// 现在新标签页只管把改动写进本地存储，这里看到本地存储变了就（稍后）推上去；
// 别的电脑推上来新内容，这里拉下来写进本地存储，开着的新标签页会自动换成新的。
import { READ_LATER_KEY, SETTINGS_KEY, SHORTCUTS_KEY, SYNC_CHUNK_PREFIX, SYNC_META_KEY, SYNC_STATE_KEY } from '../data/storageKeys'
import { parseSettings } from '../model/settings'
import { parseShortcuts } from '../model/shortcuts'
import { parseReadLater } from '../model/readLater'
import { parseState, type EnableResult, type SyncState } from './state'
import { buildPayload, hashText, mergePayload, parsePayload, splitChunks, type SyncPayload } from '../utils/syncPayload'

export type { EnableResult, SyncRequest, SyncState } from './state'

export const DATA_KEYS = [SETTINGS_KEY, SHORTCUTS_KEY, READ_LATER_KEY]
const PUSH_DELAY = 1500

interface Meta {
  chunks: number
  hash: string
  device: string
  updatedAt: number
}

export const parseMeta = (raw: unknown): Meta | null => {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Partial<Meta>
  return typeof m.chunks === 'number' && typeof m.hash === 'string' && typeof m.updatedAt === 'number'
    ? { chunks: m.chunks, hash: m.hash, device: String(m.device ?? ''), updatedAt: m.updatedAt }
    : null
}

const local = () => chrome.storage.local
const cloud = () => chrome.storage.sync

let stateCache: SyncState | null = null

export async function readState(): Promise<SyncState> {
  if (stateCache) return stateCache
  const stored = parseState((await local().get(SYNC_STATE_KEY))[SYNC_STATE_KEY])
  stateCache = stored ?? {
    enabled: false,
    device: crypto.randomUUID(),
    pendingAt: 0,
    lastAt: null,
    error: '',
    knownHash: '',
  }
  if (!stored) await local().set({ [SYNC_STATE_KEY]: stateCache })
  return stateCache
}

async function writeState(patch: Partial<SyncState>) {
  const next = { ...(await readState()), ...patch }
  stateCache = next
  await local().set({ [SYNC_STATE_KEY]: next })
}

// 本地存储里现在的内容
async function readLocalData() {
  const stored = await local().get(DATA_KEYS)
  return {
    settings: parseSettings(stored[SETTINGS_KEY]),
    shortcuts: parseShortcuts(stored[SHORTCUTS_KEY]),
    readLater: parseReadLater(stored[READ_LATER_KEY]),
  }
}

const textOf = (data: Awaited<ReturnType<typeof readLocalData>>) =>
  JSON.stringify(buildPayload(data.settings, data.shortcuts, data.readLater))

async function readRemote(): Promise<{ meta: Meta; payload: SyncPayload } | null> {
  const all = await cloud().get(null)
  const meta = parseMeta(all[SYNC_META_KEY])
  if (!meta) return null
  let text = ''
  for (let i = 0; i < meta.chunks; i++) {
    const part = all[SYNC_CHUNK_PREFIX + i]
    if (typeof part !== 'string') return null // 还没传完，等下一次变化
    text += part
  }
  if (hashText(text) !== meta.hash) return null
  try {
    const payload = parsePayload(JSON.parse(text))
    return payload ? { meta, payload } : null
  } catch {
    return null
  }
}

// 同一时间只做一件事，免得推和拉交错
let queue: Promise<unknown> = Promise.resolve()
const serial = <T>(task: () => Promise<T>): Promise<T> => {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}

let timer: ReturnType<typeof setTimeout> | undefined

async function pushNow(): Promise<void> {
  const state = await readState()
  if (!state.enabled) return
  const startedAt = Date.now()
  const text = textOf(await readLocalData())
  const hash = hashText(text)
  // 推上去的内容已经包含了 startedAt 之前的所有改动
  const clearPending = () => (state.pendingAt <= startedAt ? 0 : state.pendingAt)
  if (hash === state.knownHash) {
    if (state.pendingAt) await writeState({ pendingAt: clearPending() })
    return
  }
  const chunks = splitChunks(text)
  const items: Record<string, unknown> = {}
  chunks.forEach((chunk, i) => (items[SYNC_CHUNK_PREFIX + i] = chunk))
  const meta: Meta = { chunks: chunks.length, hash, device: state.device, updatedAt: startedAt }
  try {
    const old = parseMeta((await cloud().get(SYNC_META_KEY))[SYNC_META_KEY])
    if (old?.hash === hash) {
      await writeState({ knownHash: hash, lastAt: old.updatedAt, pendingAt: clearPending(), error: '' })
      return
    }
    // 内容和 meta 一次写进去，别的电脑看到新 meta 时内容已经齐了
    await cloud().set({ ...items, [SYNC_META_KEY]: meta })
    // 内容变短了，清掉多出来的旧块
    if (old && old.chunks > chunks.length) {
      const extra = Array.from({ length: old.chunks - chunks.length }, (_, i) => SYNC_CHUNK_PREFIX + (chunks.length + i))
      await cloud().remove(extra)
    }
    await writeState({ knownHash: hash, lastAt: meta.updatedAt, pendingAt: clearPending(), error: '' })
  } catch (error) {
    const message = String((error as Error)?.message ?? error)
    if (/quota/i.test(message)) {
      await writeState({ error: '同步空间不够了，快捷方式太多或网址太长' })
    } else if (/MAX_WRITE_OPERATIONS/i.test(message)) {
      // 写得太频繁，过一会儿再试（后台脚本被关掉的话，下次启动或下次改动时再推）
      await writeState({ error: '改动太频繁，稍后再同步' })
      clearTimeout(timer)
      timer = setTimeout(() => void push(), 60_000)
    } else {
      await writeState({ error: '同步失败，稍后会再试' })
    }
  }
}

export const push = () => serial(pushNow)

// 本地存储变了：记一笔，稍后推上去（连续改动合成一次）
export async function schedulePush(): Promise<void> {
  const state = await readState()
  if (!state.enabled) return
  await writeState({ pendingAt: Date.now() })
  clearTimeout(timer)
  timer = setTimeout(() => void push(), PUSH_DELAY)
}

// 把云端的内容合进本地（没同步的图片保留这台电脑自己的）
async function apply(payload: SyncPayload, hash: string) {
  const data = await readLocalData()
  const merged = mergePayload(payload, data.settings, data.shortcuts, data.readLater)
  await writeState({ knownHash: hash })
  await local().set({
    [SETTINGS_KEY]: merged.settings,
    [SHORTCUTS_KEY]: merged.shortcuts,
    [READ_LATER_KEY]: merged.readLater,
  })
}

async function pullNow(): Promise<boolean> {
  const state = await readState()
  if (!state.enabled) return false
  const remote = await readRemote()
  if (!remote) return false
  if (remote.meta.hash === state.knownHash) {
    await writeState({ lastAt: remote.meta.updatedAt })
    return true
  }
  if (remote.meta.hash === hashText(textOf(await readLocalData()))) {
    await writeState({ knownHash: remote.meta.hash, lastAt: remote.meta.updatedAt, pendingAt: 0 })
    return true
  }
  // 这台电脑有比云端更新、还没推上去的改动（比如上次没等推完就关了浏览器）：推本地的
  if (state.pendingAt && state.pendingAt > remote.meta.updatedAt) {
    await pushNow()
    return true
  }
  await apply(remote.payload, remote.meta.hash)
  await writeState({ lastAt: remote.meta.updatedAt, pendingAt: 0 })
  return true
}

export const pull = () => serial(pullNow)

// 浏览器启动、扩展更新时：先和云端对一下，云端没有就推本地的
export const startup = () =>
  serial(async () => {
    const found = await pullNow().catch(() => false)
    if (!found) await pushNow()
  })

// 打开同步：云端已有数据就用云端的（新标签页会给一个撤销），没有就把这台电脑的传上去
export const enable = () =>
  serial(async (): Promise<EnableResult> => {
    await writeState({ enabled: true, error: '' })
    const remote = await readRemote().catch(() => null)
    if (remote && remote.meta.hash !== hashText(textOf(await readLocalData()))) {
      await apply(remote.payload, remote.meta.hash)
      await writeState({ lastAt: remote.meta.updatedAt, pendingAt: 0 })
      return { replaced: true }
    }
    await pushNow()
    return { replaced: false }
  })

export const disable = () =>
  serial(async () => {
    clearTimeout(timer)
    await writeState({ enabled: false, pendingAt: 0, error: '' })
  })

export const migrate = (enabled: boolean, device: string | null, pendingAt: number) =>
  serial(async () => {
    const state = await readState()
    await writeState({ enabled: enabled || state.enabled, device: device || state.device, pendingAt: Math.max(pendingAt, state.pendingAt) })
  }).then(() => startup())

// 别的电脑推上来了新内容
export async function onCloudChanged(metaRaw: unknown): Promise<void> {
  const meta = parseMeta(metaRaw)
  const state = await readState()
  if (!meta || !state.enabled || meta.device === state.device) return
  await pull()
}
