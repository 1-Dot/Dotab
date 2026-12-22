// 拖动结束时浏览器还会补发一次 click，拦掉它，免得打开链接、点中菜单项或关掉对话框
export function suppressNextClick() {
  const stop = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener('click', stop, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0)
}
