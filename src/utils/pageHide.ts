// 页面关掉、切走或刷新前，把还没写完的改动马上写下去。
//
// 两个阶段按顺序跑：先 commit（把还在等待中的改动放进 store 并写进本地存储），
// 再 sync（把 store 里最新的内容推到云端）。都在同一个同步调用里依次执行，
// 这样后面的阶段一定能看到前面阶段放进 store 的改动。

type Phase = 'commit' | 'sync'

const hooks: Record<Phase, Set<() => void>> = { commit: new Set(), sync: new Set() }
let installed = false

const run = () => {
  for (const fn of hooks.commit) fn()
  for (const fn of hooks.sync) fn()
}

const install = () => {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('pagehide', run)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') run()
  })
}

export function onPageHide(fn: () => void, phase: Phase = 'commit'): () => void {
  install()
  hooks[phase].add(fn)
  return () => hooks[phase].delete(fn)
}
