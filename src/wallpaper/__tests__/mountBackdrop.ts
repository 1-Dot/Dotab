// 在 jsdom 里挂上 PageBackdrop：画布、解码和 Worker 都是假的，只记下谁被叫了几次
import { createApp, h, nextTick, type App } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { vi } from 'vitest'
import type { BackdropMeta } from '../compose'
import type { ComposeJob } from '../composeWorker'

export interface Mounted {
  jobs: ComposeJob[]
  fetched: string[]
  draws: number
  reads: number
  settings: { overlayStrength: number; backgroundOverlay: boolean }
  ready: () => boolean
  answer: (meta: BackdropMeta) => void
  fail: () => void
  unmount: () => void
}

export const mountApp = async ({ id }: { id: string }): Promise<Mounted> => {
  vi.resetModules()
  const state = { jobs: [] as ComposeJob[], fetched: [] as string[], draws: 0, reads: 0 }
  let worker: { onmessage: ((event: { data: unknown }) => void) | null } | null = null
  const bitmap = () => ({ width: 1024, height: 768, close: () => undefined })
  vi.stubGlobal('createImageBitmap', async () => bitmap())
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }))
  vi.stubGlobal('Worker', class {
    onmessage = null
    onerror = null
    constructor() {
      worker = this
    }
    postMessage(job: ComposeJob) {
      state.jobs.push(job)
    }
    terminate() {}
  })
  vi.stubGlobal('fetch', async (url: string) => {
    state.fetched.push(url)
    return { ok: true, blob: async () => ({}) }
  })
  // jsdom 的 img 不会解码
  HTMLImageElement.prototype.decode ??= () => Promise.reject(new Error('jsdom'))
  URL.createObjectURL ??= () => 'blob:made'
  URL.revokeObjectURL ??= () => undefined
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        drawImage: () => void state.draws++,
        getImageData: () => {
          state.reads++
          throw new Error('主线程不该读像素')
        },
      }) as unknown as RenderingContext,
  )

  localStorage.setItem(
    'dotab-settings',
    JSON.stringify({ backgroundLight: { type: 'spotlight', value: '' }, backgroundDark: { type: 'spotlight', value: '' }, wallpaperEntrance: false }),
  )
  setActivePinia(createPinia())
  const { shownWallpaper } = await import('../page')
  const { parseEntry } = await import('../../model/wallpaper')
  const { useSettingsStore } = await import('../../stores/settings')
  const { usePageBackground } = await import('../../composables/usePageBackground')
  const { default: PageBackdrop } = await import('../../components/PageBackdrop.vue')
  shownWallpaper.value = { entry: parseEntry({ source: 'spotlight', id, cached: true, remote: id })!, src: 'blob:wallpaper' }

  const host = document.createElement('div')
  document.body.append(host)
  const app: App = createApp({
    setup() {
      usePageBackground()
      return () => h(PageBackdrop)
    },
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  app.use(pinia).mount(host)
  await nextTick()
  return Object.assign(state, {
    settings: useSettingsStore(pinia) as unknown as Mounted['settings'],
    ready: () => !!document.querySelector('.page-backdrop.is-ready'),
    answer: (meta: BackdropMeta) => worker?.onmessage?.({ data: { id: state.jobs.at(-1)!.id, bitmap: bitmap(), meta } }),
    fail: () => worker?.onmessage?.({ data: { id: state.jobs.at(-1)!.id, failed: true } }),
    unmount: () => {
      app.unmount()
      host.remove()
      vi.restoreAllMocks()
      localStorage.clear()
      document.body.style.backgroundImage = ''
    },
  })
}
