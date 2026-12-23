<template>
  <!-- 和添加快捷方式对话框同一个样子：标题、带描边的白色主体、灰色操作区 -->
  <div class="lens-panel">
    <form @submit.prevent="submit">
      <div class="modal-body">
        <h2 class="lens-title">
          <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26" fill="none"
        class="lens-logo">
        <path
        d="M21.3083 24.3027C22.8456 24.3027 24.0917 23.0565 24.0917 21.5193C24.0917 19.982 22.8456 18.7358 21.3083 18.7358C19.7711 18.7358 18.5249 19.982 18.5249 21.5193C18.5249 23.0565 19.7711 24.3027 21.3083 24.3027Z"
        fill="currentColor" />
        <path
        d="M12.9581 18.7358C15.2639 18.7358 17.1332 16.8665 17.1332 14.5606C17.1332 12.2548 15.2639 10.3855 12.9581 10.3855C10.6522 10.3855 8.78296 12.2548 8.78296 14.5606C8.78296 16.8665 10.6522 18.7358 12.9581 18.7358Z"
        fill="currentColor" />
        <path
        d="M0.42041 19.9883C0.42041 23.1388 2.97594 25.6943 6.12642 25.6943H12.9458V22.9109L5.96985 22.8935C4.43897 22.8935 3.20383 21.4687 3.20383 19.7795V16.6482H0.42041V19.9883Z"
        fill="currentColor" />
        <path
        d="M25.4712 9.13301C25.4712 5.98253 22.9156 3.427 19.7652 3.427H16.425L19.9043 6.21042C21.4352 6.21042 22.6877 7.65258 22.6877 9.34177V14.5607H25.4712V9.13301Z"
        fill="currentColor" />
        <path
        d="M15.7292 0.643799H10.1624L8.07481 3.42722H6.12642C2.97594 3.42722 0.42041 5.98275 0.42041 9.13323V12.4733H3.20383V9.34198C3.20383 7.6528 4.45637 6.21064 5.98725 6.21064H19.9043L15.7292 0.643799Z"
        fill="currentColor" />
        </svg>
          <span>用 Google 智能镜头搜索</span>
        </h2>

        <div class="lens-drop" :class="{ 'is-over': isDragOver, 'has-image': previewUrl }" @dragover.prevent="onDragOver"
          @dragleave.prevent="onDragLeave" @drop.prevent="onDrop">
          <template v-if="previewUrl">
            <img :src="previewUrl" alt="待识别的图片" class="preview-image" />
            <button type="button" class="lens-link" @click="clearPreview">换一张</button>
          </template>
          <template v-else>
            <FluentIcon name="image_multiple" :size="32" class="drop-icon" />
            <p class="drop-text">把图片拖到这里，或按 Ctrl+V 粘贴</p>
            <button type="button" class="btn btn--secondary upload-button" @click="triggerFileUpload">
              <FluentIcon name="arrow_upload" :size="20" />上传图片
            </button>
          </template>
        </div>

        <div class="form-group">
          <div class="input-button-group">
            <input ref="urlInputRef" type="text" class="input-field" v-model="imageUrl" placeholder="或者粘贴图片链接" />
            <FluentIcon name="link" :size="20" class="input-icon" />
            <button type="button" class="btn btn--secondary input-button circle-button" title="从剪贴板粘贴"
              aria-label="从剪贴板粘贴" @click="pasteFromClipboard">
              <FluentIcon name="clipboard_paste" :size="20" />
            </button>
          </div>
        </div>

        <input ref="fileInputRef" type="file" accept="image/*" style="display: none" @change="onFileSelected" />
      </div>

      <div class="modal-actions">
        <button type="button" class="btn btn--secondary" @click="emit('close')">取消</button>
        <button type="submit" class="btn btn--primary" :disabled="!previewFile && !imageUrl.trim()">
          <FluentIcon name="search" :size="20" />搜索
        </button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from '../components/FluentIcon.vue'
import { ref, onMounted, onUnmounted } from 'vue'
import { useUiStore } from '../stores/ui'
import { openPage } from '../open/openPage'

const GOOGLE_LENS_UPLOAD_URL = 'https://lens.google.com/uploadbyurl?url='
const GOOGLE_LENS_SEARCH_URL = 'https://lens.google.com/v3/upload'

const emit = defineEmits(['close'])
const uiStore = useUiStore()

const urlInputRef = ref<HTMLInputElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const imageUrl = ref('')
const isDragOver = ref(false)
const previewUrl = ref<string | null>(null)
const previewFile = ref<File | null>(null)

onMounted(() => {
    window.addEventListener('paste', onGlobalPaste)
    // 在页面上粘贴或拖进来的图片：直接预览并搜索
    const pending = uiStore.takePendingLensImage()
    if (pending) {
        handleImageFile(pending)
        return
    }
    // 自动聚焦到URL输入框
    setTimeout(() => urlInputRef.value?.focus(), 100)
})

onUnmounted(() => {
    window.removeEventListener('paste', onGlobalPaste)
    // 清理 Object URL
    if (previewUrl.value && previewUrl.value.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl.value)
    }
})

// --- 全局粘贴处理 (Ctrl+V) ---
const onGlobalPaste = (e: ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return

    for (const item of items) {
        if (item.type.startsWith('image/')) {
            e.preventDefault()
            const file = item.getAsFile()
            if (file) {
                handleImageFile(file)
            }
            return
        }
    }
}

// --- 拖放处理 ---
const onDragOver = () => {
    isDragOver.value = true
}

const onDragLeave = () => {
    isDragOver.value = false
}

const onDrop = (e: DragEvent) => {
    isDragOver.value = false
    const files = e.dataTransfer?.files
    if (files && files.length > 0) {
        const file = files[0]
        if (file.type.startsWith('image/')) {
            handleImageFile(file)
            return
        }
    }
    // 尝试从拖放的URL获取
    const url = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain')
    if (url && isImageUrl(url)) {
        imageUrl.value = url
        searchByUrl()
    }
}

// --- 文件选择处理 ---
const triggerFileUpload = () => {
    fileInputRef.value?.click()
}

const onFileSelected = (e: Event) => {
    const target = e.target as HTMLInputElement
    const file = target.files?.[0]
    if (file && file.type.startsWith('image/')) {
        handleImageFile(file)
    }
    // 重置input以便重复选择同一文件
    target.value = ''
}

// --- 图片处理 ---
const handleImageFile = (file: File) => {
    previewFile.value = file
    // 清理之前的URL
    if (previewUrl.value && previewUrl.value.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl.value)
    }
    previewUrl.value = URL.createObjectURL(file)

    // 立即自动搜索，不需要确认
    setTimeout(() => {
        performLensSearch()
    }, 100)
}

const clearPreview = () => {
    if (previewUrl.value && previewUrl.value.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl.value)
    }
    previewUrl.value = null
    previewFile.value = null
}

// --- 剪贴板：有图片就用图片，否则把文字当作图片链接 ---
const pasteFromClipboard = async () => {
    try {
        const items = await navigator.clipboard.read()
        for (const item of items) {
            const imageType = item.types.find((type) => type.startsWith('image/'))
            if (imageType) {
                const blob = await item.getType(imageType)
                handleImageFile(new File([blob], 'clipboard-image', { type: imageType }))
                return
            }
        }
        const text = (await navigator.clipboard.readText()).trim()
        if (text) imageUrl.value = text
    } catch {
        urlInputRef.value?.focus()
    }
}

// --- 搜索 ---
const submit = () => {
    if (previewFile.value) performLensSearch()
    else searchByUrl()
}

const searchByUrl = () => {
    const url = imageUrl.value.trim()
    if (!url) return
    openPage({ url: GOOGLE_LENS_UPLOAD_URL + encodeURIComponent(url) })
}

const performLensSearch = () => {
    if (previewFile.value) {
        // 通过表单提交文件到 Google Lens
        const form = document.createElement('form')
        form.method = 'POST'
        form.enctype = 'multipart/form-data'
        form.action = GOOGLE_LENS_SEARCH_URL
        form.target = '_self'
        form.style.display = 'none'

        const fileInput = document.createElement('input')
        fileInput.type = 'file'
        fileInput.name = 'encoded_image'

        // 使用 DataTransfer 设置 File
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(previewFile.value)
        fileInput.files = dataTransfer.files

        form.appendChild(fileInput)
        document.body.appendChild(form)
        form.submit()
        document.body.removeChild(form)

        emit('close')
    }
}

const isImageUrl = (url: string): boolean => {
    try {
        const parsed = new URL(url)
        return /\.(jpg|jpeg|png|gif|webp|bmp|svg)(\?.*)?$/i.test(parsed.pathname)
            || parsed.hostname.includes('image')
    } catch {
        return false
    }
}
</script>

<style lang="scss" scoped>
.lens-panel {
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

    .modal-actions {
        display: flex;
        justify-content: center;
        gap: 12px;
        margin-top: 30px;

        .btn {
            min-width: 192px;
        }

        .btn:disabled {
            opacity: 0.45;
            pointer-events: none;
        }
    }
}

.lens-title {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 22px;
    font-weight: 600;
    color: var(--text-primary-color);
    margin-top: 0;
    margin-bottom: 24px;

    .lens-logo {
        width: 24px;
        height: 24px;
        flex: none;
        color: var(--text-primary-color);
    }
}

// 放图片的地方：和输入框同一种底色，虚线；放进图片后换成输入框的实线描边。
// 虚线用 control-border-color，深色下是亮的，不然在暗底上看不出能往里放
.lens-drop {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 168px;
    margin-bottom: 20px;
    box-sizing: border-box;
    border-radius: 25px;
    corner-shape: superellipse(1.5);
    outline: 1px dashed var(--control-border-color);
    outline-offset: -1px;
    background-color: var(--input-bg-color);
    transition:
        outline-color 0.15s ease,
        background-color 0.15s ease;

    &.is-over {
        outline: 2px solid var(--accent-color);
        outline-offset: -2px;
        background-color: color-mix(in srgb, var(--accent-color) 6%, var(--input-bg-color));
    }

    &.has-image {
        padding: 14px;
        outline-style: solid;

        &:not(.is-over) {
            outline-color: var(--input-border-color);
        }
    }
}

.drop-icon {
    color: var(--text-secondary-color);
}

.drop-text {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary-color);
}

.upload-button {
    display: flex;
    align-items: center;
    gap: 8px;
}

.preview-image {
    max-width: 100%;
    max-height: 220px;
    border-radius: 18px;
    corner-shape: superellipse(1.5);
    object-fit: contain;
}

.lens-link {
    border: none;
    background: none;
    padding: 4px 8px;
    border-radius: 10px;
    color: var(--accent-color);
    font-family: var(--font-primary);
    font-size: 13px;
    font-weight: 600;
    transition:
        background-color 0.08s ease,
        transform 0.08s ease;

    &:hover {
        background-color: var(--context-menu-hover-bg-color);
    }

    // 和右键菜单里的一项按下时一样
    &:active {
        transform: scale(0.94);
    }

    &:focus-visible {
        outline: 2px solid var(--accent-color);
        outline-offset: -2px;
    }
}

// 下面三段和添加快捷方式对话框一致
.form-group {
    margin-bottom: 20px;
    position: relative;
    height: 43px;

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

    .circle-button {
        min-width: 43px;
        padding: 0;
        border-radius: 50%;
        corner-shape: superellipse(1) !important;
        display: flex;
        align-items: center;
        justify-content: center;
    }
}
</style>
