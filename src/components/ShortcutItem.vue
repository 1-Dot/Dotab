<template>
  <a :href="shortcut.url" class="shortcut-item-wrapper context-menu-trigger" :class="{ 'persist-active': isClicked }"
    @mousedown="handleMouseDown" @click="handleClick" @contextmenu.prevent="$emit('contextmenu', $event)"
    :draggable="linkDrag ? 'true' : 'false'">
    <div class="shortcut-icon-container">
      <img v-if="displayFaviconUrl" :src="displayFaviconUrl" :alt="shortcut.name" @error="onFaviconError"
        class="favicon-img" draggable="false" />
      <div v-else class="favicon-placeholder">
        {{ shortcut.name.substring(0, 1).toUpperCase() }}
      </div>
    </div>
    <span class="shortcut-name">{{ shortcut.name }}</span>
  </a>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Shortcut } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui' // 导入 UI store
import { useSettingsStore } from '../stores/settings'
import { playOpenAnimation } from '../utils/openAnimation'

const props = defineProps<{
  shortcut: Shortcut
  // 可以拖出页面：拖到书签栏、别的窗口或应用里就是一个真链接
  linkDrag?: boolean
}>()

defineEmits(['contextmenu'])

const uiStore = useUiStore() // 使用 UI store
const settingsStore = useSettingsStore()
const faviconLoadFailed = ref(false)
// const isClicked = ref(false) // 移除本地 isClicked状态

const isClicked = computed(() => uiStore.activeShortcutId === props.shortcut.id) // 计算属性，判断是否为活动快捷方式

const handleMouseDown = () => {
  // 如果当前有活动的快捷方式，并且不是当前项，则清除它
  if (uiStore.activeShortcutId && uiStore.activeShortcutId !== props.shortcut.id) {
    uiStore.setActiveShortcut(null);
  }
}

const handleClick = (event: MouseEvent) => {
  // isClicked.value = true // 移除旧逻辑
  uiStore.setActiveShortcut(props.shortcut.id) // 设置当前快捷方式为活动状态
  // 实验功能：打开动画。关闭时、按着修饰键或不是普通点击时，保持原来的打开方式
  if (
    settingsStore.openAnimation !== 'off' &&
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
    event.currentTarget instanceof HTMLElement
  ) {
    const url = props.shortcut.url
    if (playOpenAnimation(settingsStore.openAnimation, event.currentTarget, () => { window.location.href = url })) {
      event.preventDefault()
    }
  }
  // Optional: if you want the link to still navigate,
  // you might need to manually trigger navigation if event.preventDefault() was used elsewhere
  // or ensure this click handler doesn't prevent default navigation.
  // For a simple <a> tag, it should navigate by default.
  /*if (props.shortcut.url) {
    window.open(props.shortcut.url, '_self'); // 在当前标签页中打开链接
  }*/
}

const defaultFaviconServiceUrl = (url: string) => {
  try {
    const domain = new URL(url).hostname
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=128` // Request larger favicon
  } catch (error) {
    console.warn(`Invalid URL for favicon: ${url}`, error)
    return ''
  }
}

const displayFaviconUrl = computed(() => {
  if (faviconLoadFailed.value) return ''
  if (props.shortcut.customFavicon) {
    return props.shortcut.customFavicon
  }
  if (!props.shortcut.url) return ''
  return defaultFaviconServiceUrl(props.shortcut.url)
})

const onFaviconError = (event: Event) => {
  // Prevent broken image icon, fallback to placeholder
  ; (event.target as HTMLImageElement).style.display = 'none' // Hide broken image
  // Or better, trigger placeholder by setting faviconLoadFailed,
  // but need to ensure placeholder is visible when img is hidden.
  // For simplicity, we'll rely on the v-else for placeholder.
  // To re-trigger placeholder, we need to make displayFaviconUrl return empty.
  faviconLoadFailed.value = true
}
</script>

<style lang="scss" scoped>

@use '../styles/variables' as *;
@use '../styles/mixins' as *;

@keyframes match-dot-in {
  from {
    transform: scale(0);
  }
}

.shortcut-item-wrapper {
  position: relative;
  outline: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: $shortcut-wrapper-width;
  padding: 14px 0;
  text-decoration: none;
  cursor: default;
  user-select: none;
  border-radius: 37.5px;
  corner-shape: superellipse(1.5);
  background-color: transparent;
  transition:
    transform 0.15s ease-out,
    filter 0.15s ease-out,
    background-color 0.1s ease-out;

  &:hover {
    transform: scale(1.03);
    filter: brightness(1.05);
    background-color: var(--shortcut-item-hover-bg-color);

    .shortcut-icon-container {
      box-shadow: $shortcutItem-shadow; // 增强阴影
    }
  }

  &:active {
    transform: scale(0.97);
    filter: brightness(0.95);
    transition-duration: 0.05s;

    .shortcut-icon-container {
      border: 2px solid var(--accent-color); // 使用 CSS 变量
    }
  }

  // 键盘移到这里
  &:focus-visible {
    background-color: var(--shortcut-item-hover-bg-color);

    .shortcut-icon-container {
      outline: 2px solid var(--accent-color);
      outline-offset: 3px;
    }
  }

  // 搜索框补全命中这一项：图标下亮一个小点
  &.is-match::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 5px;
    width: 5px;
    height: 5px;
    margin-left: -2.5px;
    border-radius: 50%;
    background-color: var(--accent-color);
    animation: match-dot-in 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  &.persist-active {
    filter: brightness(0.95);
    background-color: var(--shortcut-item-hover-bg-color);
    transform: scale(0.97);
    transition-duration: 0.05s;

    .shortcut-icon-container {
      border: 2px solid var(--accent-color); // 使用 CSS 变量
    }
  }
}

.shortcut-icon-container {
  @include flex-center;
  width: $shortcut-icon-container-size; // 设计稿尺寸
  height: $shortcut-icon-container-size; // 设计稿尺寸
  background: var(--shortcut-icon-bg-color); // 使用 CSS 变量
  box-shadow:
    0px 1px 4px 0px rgba(0, 0, 0, 0.12),
    0px 4px 16px 0px rgba(39, 49, 74, 0.1);
  border-radius: 25px; // 设计稿圆角
  corner-shape: superellipse(1.5);
  border: 0.5px var(--search-border-color) solid; // 使用 CSS 变量
  transition:
    transform 0.15s ease-out,
    box-shadow 0.15s ease-out,
    border 0.08s ease-out,
    background-color 0.3s ease; // 添加 background-color 过渡
  flex-shrink: 0;
  overflow: hidden; // 确保内部图片圆角生效
  pointer-events: none;


  .favicon-img {
    width: 35.7px; // 设计稿图标尺寸
    height: 35.7px; // 设计稿图标尺寸
    border-radius: 12px; // 设计稿图标圆角
    corner-shape: superellipse(1.5);
    object-fit: cover;
    pointer-events: none;
  }

  .favicon-placeholder {
    font-size: 24px; // 调整占位符字体大小
    color: var(--text-primary-color); // 使用 CSS 变量
  }
}

.shortcut-name {
  text-align: center;
  color: var(--shortcut-name-text-color); // 使用 CSS 变量
  font-size: 12.5px; // 设计稿字体大小
  font-weight: 500; // 设计稿字重
  word-wrap: break-word;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap; // 如果需要单行显示
  pointer-events: none;
}
</style>
