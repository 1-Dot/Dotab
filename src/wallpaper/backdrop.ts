// 页面这边拿壁纸成品：先看缓存里有没有现成的（后台早就做好了），没有才让 Worker 现做。
// 主线程上不算任何像素，只把做好的图铺上去。
import { nextTick, ref } from 'vue'
import type { BackdropMeta, BackdropRecipe } from './compose'
import type { ComposeJob, ComposeReply } from './composeWorker'
import {
  encodeBackdrop,
  findBackdrop,
  findSimilarBackdrop,
  recipeKey,
  saveBackdrop,
  type StoredBackdrop,
} from './backdropStore'
import type { AccentPair } from '../utils/autoAccent'

export interface Backdrop {
  bitmap: ImageBitmap
  meta: BackdropMeta
}

// 现在这张图画不了柔化层（图坏了之类）：页面直接显示原图
export const backdropBroken = ref(false)

const decode = async (stored: StoredBackdrop | null): Promise<Backdrop | null> => {
  if (!stored) return null
  try {
    // 解码在浏览器的后台线程里做
    return { bitmap: await createImageBitmap(stored.blob), meta: stored.meta }
  } catch {
    return null
  }
}

// 页面挂载前就开始拿，等组件要的时候往往已经解码好了
let primed: { key: string; result: Promise<Backdrop | null> } | null = null
const accents = new Map<string, AccentPair>()

const load = async (imageKey: string, recipe: BackdropRecipe) => {
  const found = await decode(await findBackdrop(imageKey, recipe))
  if (found?.meta.accent) accents.set(imageKey, found.meta.accent)
  return found
}

export const primeBackdrop = (imageKey: string, recipe: BackdropRecipe) => {
  primed = { key: `${imageKey}|${recipeKey(recipe)}`, result: load(imageKey, recipe) }
}

// 缓存里现成的成品，没有是 null
export const loadBackdrop = (imageKey: string, recipe: BackdropRecipe): Promise<Backdrop | null> => {
  const hit = primed?.key === `${imageKey}|${recipeKey(recipe)}` ? primed.result : null
  // 图交出去一次就由拿到的人负责，不能再给第二个人
  primed = null
  return hit ?? load(imageKey, recipe)
}

// 窗口大小不一样的成品，先拉伸着顶一下
export const loadSimilarBackdrop = async (imageKey: string, recipe: BackdropRecipe) =>
  decode(await findSimilarBackdrop(imageKey, recipe))

// 页面正在为哪张图准备成品
let work: { key: string; done: Promise<unknown> } | null = null
export const trackBackdrop = (imageKey: string, done: Promise<unknown>) => {
  work = { key: imageKey, done }
}

// “跟随背景”的强调色：做成品时已经按原图取好了。正在拿（或现做）成品就等它；没开柔化时是 null
export const backdropAccent = async (imageKey: string): Promise<AccentPair | null> => {
  if (!accents.has(imageKey)) {
    if (primed?.key.startsWith(`${imageKey}|`)) await primed.result
    await nextTick()
    if (work?.key === imageKey) await work.done
  }
  return accents.get(imageKey) ?? null
}

// --- 现做 ---
type Job = Omit<ComposeJob, 'id'>
interface Pending {
  job: Job
  done: (result: Backdrop | null) => void
}

const IDLE_CLOSE = 20_000
let worker: Worker | null = null
let workerBroken = false
let running: (Pending & { id: number }) | null = null
let waiting: Pending | null = null
let nextId = 0
let idleTimer: ReturnType<typeof setTimeout> | undefined

// Worker 起不来，或者它解不了这种图（SVG 只有页面里的 img 能解）时在页面里做，结果一样，只是会占主线程
const composeHere = async ({ key, blob, recipe }: Job): Promise<Backdrop | null> => {
  const url = URL.createObjectURL(blob)
  try {
    const { createComposer } = await import('./compose')
    const image = new Image()
    image.src = url
    await image.decode()
    const { canvas, meta } = createComposer()({ key, image, width: image.naturalWidth, height: image.naturalHeight }, recipe)
    const bitmap = await createImageBitmap(canvas)
    void encodeBackdrop(canvas).then((file) => saveBackdrop(key, recipe, file, meta)).catch(() => undefined)
    return { bitmap, meta }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

const finish = (result: Backdrop | null) => {
  const done = running?.done
  if (running && result?.meta.accent) accents.set(running.job.key, result.meta.accent)
  running = null
  done?.(result)
  const next = waiting
  waiting = null
  if (next) start(next)
  // 闲一会儿就关掉，把里面留着的大图放掉（这时已经存好了）
  else idleTimer = setTimeout(() => {
    worker?.terminate()
    worker = null
  }, IDLE_CLOSE)
}

const openWorker = () => {
  if (worker || workerBroken) return worker
  if (typeof Worker === 'undefined') return null
  try {
    worker = new Worker(new URL('./composeWorker.ts', import.meta.url), { type: 'module' })
  } catch {
    workerBroken = true
    return null
  }
  worker.onmessage = ({ data }: MessageEvent<ComposeReply>) => {
    if (data.id !== running?.id) return
    if ('failed' in data) void composeHere(running.job).then(finish)
    else finish({ bitmap: data.bitmap, meta: data.meta })
  }
  worker.onerror = () => {
    worker?.terminate()
    worker = null
    workerBroken = true
    const job = running?.job
    if (job) void composeHere(job).then(finish)
  }
  return worker
}

const start = (pending: Pending) => {
  clearTimeout(idleTimer)
  running = { ...pending, id: ++nextId }
  const target = openWorker()
  if (target) target.postMessage({ ...pending.job, id: running.id } satisfies ComposeJob)
  else void composeHere(pending.job).then(finish)
}

// 现做一份。一次只做一个，等着的只留最新的（拖滑块时中间那些直接跳过，返回 null）
export const makeBackdrop = (key: string, blob: Blob, recipe: BackdropRecipe): Promise<Backdrop | null> =>
  new Promise((resolve) => {
    const pending: Pending = { job: { key, blob, recipe }, done: resolve }
    if (!running) return start(pending)
    waiting?.done(null)
    waiting = pending
  })
