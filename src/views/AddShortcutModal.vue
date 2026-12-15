<template>
  <div class="add-shortcut-modal">

    <form @submit.prevent="handleSubmit">
      <div class="modal-body">
        <h2>{{ isEditing ? '编辑快捷方式' : '添加快捷方式' }}</h2>

        <div class="form-group">
          <input ref="urlInputRef" type="text" inputmode="url" autocomplete="off" spellcheck="false" id="shortcut-url"
            class="input-field" v-model="formData.url" placeholder="URL" required @input="clearUrlError" />
          <FluentIcon name="link" :size="20" class="input-icon" />
        </div>

        <div class="form-group">
          <div class="input-button-group">
            <input type="text" id="shortcut-name" class="input-field" v-model="formData.name" placeholder="标签"
              style="max-width: 274px;" required />
            <FluentIcon name="rename_a" :size="20" class="input-icon" />
            <button type="button" class="btn btn--secondary input-button" style="flex-grow: 1;" @click="autoFillLabel">
              <FluentIcon name="sparkle" :size="20" /> 自动
            </button>
          </div>

        </div>

        <div class="form-group">
          <div class="input-button-group">
            <input type="text" class="input-field" v-model="formData.customFavicon" placeholder="图标 (auto)" />
            <FluentIcon name="image" :size="20" class="input-icon" />
            <button type="button" class="btn btn--secondary input-button circle-button" @click="pasteIconFromClipboard">
              <FluentIcon name="clipboard_paste" :size="20" />
            </button>
            <label for="favicon-upload" class="btn btn--secondary input-button circle-button">
              <FluentIcon name="arrow_upload" :size="20" />
              <input type="file" id="favicon-upload" @change="handleFaviconUpload" accept="image/*"
                class="visually-hidden-input" />
            </label>
          </div>
          <p v-if="faviconFileName" class="favicon-file-name">Selected: {{ faviconFileName }}</p>
        </div>
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn--secondary" @click="$emit('close')">取消</button>
        <button type="submit" class="btn btn--primary"><FluentIcon :name="isEditing ? 'save' : 'add'" :size="20" />{{ isEditing ? '保存' : '添加'
            }}</button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from '../components/FluentIcon.vue'
import { ref, reactive, watch, computed } from 'vue'
import { useShortcutsStore, type Shortcut } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { useToastStore } from '../stores/toast'
import { shrinkIcon } from '../utils/imageResize'
import { findSameUrl, shortcutUrlFromInput } from '../utils/newShortcut'

const emit = defineEmits(['close'])

const shortcutsStore = useShortcutsStore()
const uiStore = useUiStore()
const toastStore = useToastStore()
const urlInputRef = ref<HTMLInputElement | null>(null)

const isEditing = computed(() => !!uiStore.editingShortcut)

// ✨ [修复] 确保 faviconFile 类型为 File | undefined, 初始值为 undefined
const initialFormData = (): Omit<Shortcut, 'id'> & { faviconFile?: File | undefined } => ({
  name: '',
  url: '',
  customFavicon: '',
  faviconFile: undefined, // 从 null 改为 undefined
})

const formData = reactive(initialFormData())
const faviconFileName = ref('')

watch(
  () => uiStore.editingShortcut,
  (shortcutToEdit) => {
    if (shortcutToEdit) {
      formData.name = shortcutToEdit.name
      formData.url = shortcutToEdit.url
      formData.customFavicon = shortcutToEdit.customFavicon || ''
      formData.faviconFile = undefined // ✨ [修复] 从 null 改为 undefined
      faviconFileName.value = ''
    } else {
      Object.assign(formData, initialFormData()) // formData 会被重置为包含 faviconFile: undefined
      faviconFileName.value = ''
    }
  },
  { immediate: true },
)

const handleFaviconUpload = (event: Event) => {
  const target = event.target as HTMLInputElement
  if (target.files && target.files[0]) {
    const file = target.files[0]
    formData.faviconFile = file
    faviconFileName.value = file.name
    formData.customFavicon = ''
  }
}

import { nameFromUrl } from '../utils/shortcutName'

const autoFillLabel = () => {
  if (!formData.url) return
  // 提取域名并清理: www.google.com -> Google；优先使用更正表，否则首字母大写。URL 无效时不做处理
  const name = nameFromUrl(formData.url)
  if (name) formData.name = name
}

// 网址认不出来时用浏览器自带的提示气泡，和原来 type="url" 的效果一样
const clearUrlError = () => urlInputRef.value?.setCustomValidity('')
const showUrlError = (message: string) => {
  const input = urlInputRef.value
  if (!input) return
  input.setCustomValidity(message)
  input.reportValidity()
}

const pasteIconFromClipboard = async () => {
  try {
    const items = await navigator.clipboard.read()
    for (const item of items) {
      // 优先查找图片类型
      const imageType = item.types.find((type) => type.startsWith('image/'))
      if (imageType) {
        const blob = await item.getType(imageType)
        formData.customFavicon = await shrinkIcon(blob)
        faviconFileName.value = '(clipboard image)'
        return
      }
    }
    // 没有图片，尝试读取文本作为 URL
    const text = await navigator.clipboard.readText()
    if (text && (text.startsWith('http://') || text.startsWith('https://') || text.startsWith('data:'))) {
      formData.customFavicon = text.trim()
      faviconFileName.value = '(clipboard url)'
    }
  } catch {
    // 剪贴板 API 可能被拒绝，尝试 readText 降级
    try {
      const text = await navigator.clipboard.readText()
      if (text && (text.startsWith('http://') || text.startsWith('https://') || text.startsWith('data:'))) {
        formData.customFavicon = text.trim()
        faviconFileName.value = '(clipboard url)'
      }
    } catch {
      // 剪贴板访问被拒绝
    }
  }
}

const handleSubmit = async () => {
  // github.com 这样不带 https:// 的也认
  const url = shortcutUrlFromInput(formData.url)
  if (!url) {
    showUrlError('请输入网址，比如 github.com')
    return
  }
  const editingId = isEditing.value ? uiStore.editingShortcut?.id : undefined
  const existing = findSameUrl(shortcutsStore.shortcuts, url, editingId)
  if (existing) {
    toastStore.show(`“${existing.name}”已经在这里了`)
    return
  }

  let finalFaviconUrl = formData.customFavicon
  // 上传的图标缩到图标用得上的大小再存
  if (formData.faviconFile) finalFaviconUrl = await shrinkIcon(formData.faviconFile)

  const shortcutData = {
    name: formData.name,
    url,
    customFavicon: finalFaviconUrl,
  }

  // 存不下时保持对话框打开
  const saved = await (
    isEditing.value && uiStore.editingShortcut
      ? shortcutsStore.updateShortcut({ ...uiStore.editingShortcut, ...shortcutData })
      : shortcutsStore.addShortcut(shortcutData))
  if (saved) emit('close')
}
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

.add-shortcut-modal {
  padding: 18px;

  .modal-body {
    margin: -18px;
    padding: 27px;
    padding-bottom: 14px;
    margin-bottom: -14px;
    border-bottom-left-radius: 40px;
    border-bottom-right-radius: 40px;
    outline: 1px solid var(--modal-body-border-color);
    corner-shape: superellipse(1.5);
    background-color: var(--modal-bg-color);
    max-height: 70vh;
    overflow-y: auto;
  }

  h2 {
    font-size: 22px;
    font-weight: 600;
    color: var(--text-primary-color);
    margin-top: 0;
    margin-bottom: 24px;
  }

  .form-group {
    margin-bottom: 20px;
    position: relative;
    height: 43px;

    label {
      display: block;
      font-size: 13px;
      font-weight: 500;
    }

    .input-icon {
      position: absolute;
      pointer-events: none;
      top: 50%;
      left: 16px;
      transform: translateY(-50%);
    }

    .input-field {
      padding-left: 42px;
    }
  }

  .input-button-group {
    display: flex;
    align-items: center;
    gap: 9px;

    .input-field {
      flex-grow: 1;
      margin-right: 3px;
    }

    .input-button {
      white-space: nowrap;
    }

    .circle-button {
      display: inline-block;
      min-width: 43px;
      padding: 0;
      border-radius: 50%;
      corner-shape: superellipse(1) !important;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  }

  .favicon-file-name {
    font-size: 12px;
    color: var(--text-secondary-color);
    margin-top: 8px;
  }

  .modal-actions {
    display: flex;
    //水平居中
    justify-content: center;
    gap: 12px;
    margin-top: 30px;

    .btn {
      min-width: 192px;
    }
  }
}
</style>
