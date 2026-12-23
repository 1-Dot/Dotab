import { defineStore } from 'pinia'

export interface Toast {
  id: number
  message: string
  actionLabel?: string
  action?: (button?: HTMLElement) => void // button：点的那个按钮，要打开网页时从这里展开
  // 第二个按钮，放在主按钮前面
  secondaryLabel?: string
  secondaryAction?: () => void
  duration: number
}

interface ToastState {
  current: Toast | null
}

let nextId = 1

export const useToastStore = defineStore('toast', {
  state: (): ToastState => ({
    current: null,
  }),
  actions: {
    // 同一时间只显示一条，新的替换旧的
    show(
      message: string,
      options: {
        actionLabel?: string
        action?: (button?: HTMLElement) => void
        secondaryLabel?: string
        secondaryAction?: () => void
        duration?: number
      } = {},
    ) {
      const toast: Toast = {
        id: nextId++,
        message,
        actionLabel: options.actionLabel,
        action: options.action,
        secondaryLabel: options.secondaryLabel,
        secondaryAction: options.secondaryAction,
        duration: options.duration ?? 5000,
      }
      this.current = toast
      return toast.id
    },
    dismiss(id?: number) {
      if (!this.current) return
      if (id === undefined || this.current.id === id) this.current = null
    },
  },
})
