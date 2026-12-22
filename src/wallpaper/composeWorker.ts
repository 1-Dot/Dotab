// 页面的 Worker：没有现成的壁纸成品时在这里现做，不占页面的主线程。
// 做好先把图交给页面显示，过一会儿没有新的要求了再存起来（拖滑块时中间那些不用存）。
import { createBlobComposer, type BackdropMeta, type BackdropRecipe, type Composed } from './compose'
import { encodeBackdrop, pruneBackdrops, saveBackdrop } from './backdropStore'

export interface ComposeJob {
  id: number
  key: string
  blob: Blob
  recipe: BackdropRecipe
}

export type ComposeReply = { id: number; bitmap: ImageBitmap; meta: BackdropMeta } | { id: number; failed: true }

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ComposeJob>) => void) | null
  postMessage: (message: ComposeReply, transfer?: Transferable[]) => void
}

const SAVE_DELAY = 400
const composer = createBlobComposer()
let saveTimer: ReturnType<typeof setTimeout> | undefined

const save = async (job: ComposeJob, made: Composed) => {
  await saveBackdrop(job.key, job.recipe, await encodeBackdrop(made.canvas), made.meta)
  await pruneBackdrops([job.key])
}

scope.onmessage = async ({ data: job }) => {
  clearTimeout(saveTimer)
  try {
    const made = await composer.compose(job.key, job.blob, job.recipe)
    const bitmap = await createImageBitmap(made.canvas)
    scope.postMessage({ id: job.id, bitmap, meta: made.meta }, [bitmap])
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void save(job, made).catch(() => undefined), SAVE_DELAY)
  } catch {
    scope.postMessage({ id: job.id, failed: true })
  }
}
