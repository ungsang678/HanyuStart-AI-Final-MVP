import { defineStore } from 'pinia'

const DEFAULT_DURATION_MS = 4200

export const useToastStore = defineStore('toast', {
  state: () => ({
    items: [],
  }),

  actions: {
    addToast(type, title, message = '', options = {}) {
      const id = `${type}-${Date.now()}-${Math.random().toString(16).slice(2)}`
      const toast = {
        id,
        type,
        title,
        message,
        durationMs: options.durationMs ?? DEFAULT_DURATION_MS,
      }

      this.items = [...this.items, toast]
      if (toast.durationMs > 0) {
        window.setTimeout(() => {
          this.dismiss(id)
        }, toast.durationMs)
      }

      return id
    },

    success(title, message = '', options = {}) {
      return this.addToast('success', title, message, options)
    },

    error(title, message = '', options = {}) {
      return this.addToast('error', title, message, options)
    },

    warning(title, message = '', options = {}) {
      return this.addToast('warning', title, message, options)
    },

    info(title, message = '', options = {}) {
      return this.addToast('info', title, message, options)
    },

    showSuccess(message, options = {}) {
      return this.success(options.title || 'Thành công', message, options)
    },

    showError(message, options = {}) {
      return this.error(options.title || 'Có lỗi xảy ra', message, options)
    },

    showWarning(message, options = {}) {
      return this.warning(options.title || 'Cần chú ý', message, options)
    },

    showInfo(message, options = {}) {
      return this.info(options.title || 'Thông tin', message, options)
    },

    dismiss(id) {
      this.items = this.items.filter((toast) => toast.id !== id)
    },

    clear() {
      this.items = []
    },
  },
})
