import { defineStore } from 'pinia'

export interface Toast {
  id: number
  message: string
  actionLabel?: string
  action?: () => void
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
    show(message: string, options: { actionLabel?: string; action?: () => void; duration?: number } = {}) {
      const toast: Toast = {
        id: nextId++,
        message,
        actionLabel: options.actionLabel,
        action: options.action,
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
