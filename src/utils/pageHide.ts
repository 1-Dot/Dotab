// 页面关掉、切走或刷新前，把还没写完的改动马上写进本地存储。
// 推到云端（多设备同步）由后台脚本看到本地存储变了以后去做，页面不用等。

const hooks = new Set<() => void>()
let installed = false

const run = () => {
  for (const fn of hooks) fn()
}

const install = () => {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('pagehide', run)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') run()
  })
}

export function onPageHide(fn: () => void): () => void {
  install()
  hooks.add(fn)
  return () => hooks.delete(fn)
}
