<template>
  <a :href="shortcut.url" class="shortcut-item-wrapper context-menu-trigger" :class="{ 'persist-active': isClicked, 'is-renaming': renaming }"
    @mousedown="handleMouseDown" @click="handleClick" @contextmenu.prevent="$emit('contextmenu', $event)"
    :draggable="linkDrag && !renaming ? 'true' : 'false'">
    <div class="shortcut-icon-container">
      <img v-if="displayFaviconUrl" :src="displayFaviconUrl" :alt="shortcut.name" @error="onFaviconError" @load="onFaviconLoad"
        class="favicon-img" draggable="false" />
      <div v-else class="favicon-placeholder">
        {{ shortcut.name.substring(0, 1).toUpperCase() }}
      </div>
    </div>
    <span class="shortcut-name">{{ shortcut.name }}</span>
    <InlineEdit v-if="renaming" class="name-edit" :value="shortcut.name" label="名称" select-all @done="$emit('rename', $event)" />
    <!-- 250 开着几页就分成几段。五段一直在，用不到的收成零宽，增减时一起平滑伸缩 -->
    <span v-if="siteTabs.length" class="open-indicator" aria-hidden="true" :style="{ '--segment': `${tabSegmentWidth(siteTabs.length)}px` }">
      <i v-for="n in MAX_TAB_SEGMENTS" :key="n" :class="{ 'is-on': n <= siteTabs.length }" />
    </span>
    <!-- B站、YouTube、GitHub 未读：图标右上角的数字（数不出条数时是一个点），点它打开消息页（点图标本身照常打开快捷方式） -->
    <span v-if="unreadBadge" class="unread-badge" :class="{ 'is-dot': !unreadBadge.text }" role="link" :title="unreadBadge.title"
      :aria-label="unreadBadge.title" @pointerdown="stopPrimary" @mousedown="stopPrimary" @click.stop.prevent="openMessages"
      @auxclick="openMessages">{{ unreadBadge.text }}</span>
    <Transition name="mod-badge">
      <span v-if="badge" :key="badge.label" class="mod-badge" aria-hidden="true">
        <FluentIcon :name="badge.icon" :size="16" />
        <span>{{ badge.label }}</span>
      </span>
    </Transition>
  </a>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Shortcut } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { useSettingsStore } from '../stores/settings'
import { playOpenAnimation } from '../utils/openAnimation'
import { rememberForReturn } from '../utils/openReturn'
import FluentIcon from './FluentIcon.vue'
import InlineEdit from './InlineEdit.vue'
import { useOpenTabs } from '../composables/useOpenTabs'
import { MAX_TAB_SEGMENTS, openTabsOf, tabSegmentWidth } from '../utils/openTabMatch'
import { switchToTab } from '../utils/suggest/browser'
import type { ModifierHint } from '../composables/useModifierHint'
import type { DropHint } from '../composables/useShortcutReorder'
import { chromeFavicon, googleFavicon, isDefaultChromeFavicon } from '../utils/favicon'
import { useUnreadBadges } from '../composables/useUnreadBadges'

const props = defineProps<{
  shortcut: Shortcut
  // 可以拖出页面：拖到书签栏、别的窗口或应用里就是一个真链接
  linkDrag?: boolean
  // 190 修饰键预览：按住修饰键时，点下去会怎样
  modHint?: ModifierHint | null
  // 拖着的东西正停在这个图标上：图标描边放大，上面写着松手会怎样（254 收成子页面、262 换图标）
  dropHint?: DropHint | null
  // 271 正在原地改名
  renaming?: boolean
}>()

defineEmits<{ contextmenu: [event: MouseEvent]; rename: [name: string | null] }>()

const uiStore = useUiStore()
const settingsStore = useSettingsStore()

const isClicked = computed(() => uiStore.activeShortcutId === props.shortcut.id)

// 189 已打开就切过去：这个网站已经开在别的标签页里时，图标下有一道短横，点击切过去（开着几页就分成几段）
const { openTabs, ownWindowId } = useOpenTabs()
const siteTabs = computed(() =>
  settingsStore.switchToOpenTab ? openTabsOf(props.shortcut.url, openTabs.value, ownWindowId.value) : [],
)
const openTab = computed(() => siteTabs.value[0] ?? null)

// B站、YouTube、GitHub 的未读数（设置 → 外观里打开）
const { badgeFor } = useUnreadBadges()
const unreadBadge = computed(() => badgeFor(props.shortcut.url))
// 左键按在数字上不算拖动快捷方式；右键照常弹出快捷方式的菜单
const stopPrimary = (event: MouseEvent) => {
  if (event.button === 0) event.stopPropagation()
}
const openMessages = (event: MouseEvent) => {
  const target = unreadBadge.value
  if (!target || (event.type === 'auxclick' && event.button !== 1)) return
  event.preventDefault()
  event.stopPropagation()
  // 中键或按着 Ctrl/⌘ 时在新标签页打开，和普通链接一样
  if (event.button === 1 || event.ctrlKey || event.metaKey) window.open(target.url, '_blank')
  else window.location.href = target.url
}

const BADGES: Record<ModifierHint, { icon: string; label: string }> = {
  background: { icon: 'tab_desktop_multiple', label: '后台打开' },
  newTab: { icon: 'tab_desktop', label: '新标签页' },
  window: { icon: 'window_new', label: '新窗口' },
  here: { icon: 'arrow_enter', label: '当前页打开' },
}
const badge = computed(() => {
  if (props.dropHint) return props.dropHint
  return props.modHint ? BADGES[props.modHint] : null
})

const handleMouseDown = () => {
  // 如果当前有活动的快捷方式，并且不是当前项，则清除它
  if (uiStore.activeShortcutId && uiStore.activeShortcutId !== props.shortcut.id) {
    uiStore.setActiveShortcut(null)
  }
}

const handleClick = (event: MouseEvent) => {
  uiStore.setActiveShortcut(props.shortcut.id)
  if (event.defaultPrevented || event.button !== 0) return
  const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
  // Alt 点击：浏览器默认会下载链接，这里改成在当前页打开（已开着也不切过去）
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    event.preventDefault()
    window.location.href = props.shortcut.url
    return
  }
  const tab = openTab.value
  if (plain && tab) {
    event.preventDefault()
    const url = props.shortcut.url
    void switchToTab({ url: tab.url, title: '', tabId: tab.id, windowId: tab.windowId }).then((ok) => {
      // 标签页刚好关了：照常在这里打开
      if (!ok) window.location.href = url
      else uiStore.setActiveShortcut(null)
    })
    return
  }
  // 实验功能：打开动画。关闭时、按着修饰键或不是普通点击时，保持原来的打开方式
  if (
    settingsStore.openAnimation !== 'off' &&
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey &&
    event.currentTarget instanceof HTMLElement
  ) {
    const url = props.shortcut.url
    const link = event.currentTarget
    if (playOpenAnimation(settingsStore.openAnimation, link, () => { window.location.href = url })) {
      event.preventDefault()
      // 243 记下是从哪个图标打开的，后退回来时页面收回到它
      const icon = link.querySelector<HTMLElement>('.shortcut-icon-container')
      if (icon) rememberForReturn(settingsStore.openAnimation, props.shortcut.id, icon)
    }
  }
}

// 图标依次试：自己设的图标、Google 的图标服务、Chrome 缓存的图标，都拿不到就显示首字母
const ICON_SIZE = 128
const sources = computed(() => {
  const { customFavicon, url } = props.shortcut
  const list: string[] = []
  if (customFavicon) list.push(customFavicon)
  if (url) {
    const google = googleFavicon(url, ICON_SIZE)
    if (google) list.push(google)
    const local = chromeFavicon(url, ICON_SIZE)
    if (local) list.push(local)
  }
  return list
})
const sourceIndex = ref(0)
// 改了网址或图标就从头再试
watch(sources, () => (sourceIndex.value = 0))

const displayFaviconUrl = computed(() => sources.value[sourceIndex.value] ?? '')

const onFaviconError = () => {
  sourceIndex.value++
}

const onFaviconLoad = (event: Event) => {
  const img = event.target as HTMLImageElement
  if (!img.src.includes('/_favicon/')) return
  const src = img.src
  void isDefaultChromeFavicon(img, ICON_SIZE).then((isDefault) => {
    if (isDefault && displayFaviconUrl.value === src) sourceIndex.value++
  })
}
</script>

<style lang="scss" scoped>

@use '../styles/variables' as *;
@use '../styles/mixins' as *;

@keyframes open-indicator-in {
  from {
    transform: scaleX(0);
    opacity: 0;
  }
}

.mod-badge-enter-active {
  transition:
    opacity 0.15s ease-out,
    transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.mod-badge-leave-active {
  transition: opacity 0.1s ease-in;
}

.mod-badge-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(4px) scale(0.92);
}

.mod-badge-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .mod-badge-enter-from {
    transform: translateX(-50%);
  }

  .shortcut-item-wrapper .unread-badge {
    animation: none;
  }
}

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
      box-shadow: var(--shadow-raised); // 增强阴影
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

  .open-indicator {
    position: absolute;
    left: 50%;
    top: 14px + $shortcut-icon-container-size + 2px;
    display: flex;
    height: 3px;
    transform: translateX(-50%);
    opacity: 0.7;
    pointer-events: none;

    > i {
      width: 0;
      height: 3px;
      border-radius: 1.5px;
      background-color: var(--text-secondary-color);

      &.is-on {
        width: var(--segment);

        + .is-on {
          margin-left: 2px;
        }
      }

      @media (prefers-reduced-motion: no-preference) {
        transition:
          width 0.25s cubic-bezier(0.17, 0.84, 0.44, 1),
          margin 0.25s cubic-bezier(0.17, 0.84, 0.44, 1);

        &:first-child {
          animation: open-indicator-in 0.25s cubic-bezier(0.17, 0.84, 0.44, 1);
        }
      }
    }
  }

  // 松手就收进这个图标，或者换成它的图标
  &.is-taking-in {
    background-color: var(--shortcut-item-hover-bg-color);

    .shortcut-icon-container {
      border: 2px solid var(--accent-color);
      transform: scale(1.06);
    }
  }

  // 未读角标整体往左下挪一点，多压在图标角上
  $unread-shift: 4px;

  .unread-badge {
    position: absolute;
    top: 14px - 8px + $unread-shift;
    left: calc(50% + #{$shortcut-icon-container-size * 0.5} - 14px - #{$unread-shift});
    z-index: 1;
    box-sizing: border-box;
    min-width: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: 10px;
    font-size: 12.5px;
    font-weight: 600;
    line-height: 20px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    // 主题色底，字色和主按钮一样（浅色白字、深色深字），换强调色时跟着变
    color: var(--button-primary-text-color);
    background-color: var(--accent-color);
    cursor: pointer;
    animation: match-dot-in 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);

    // 数字小，点的范围往外放一圈
    &::before {
      content: '';
      position: absolute;
      inset: -6px;
    }

    // 只知道有未读、不知道几条：一个点，圆心和一位数的数字对齐
    &.is-dot {
      top: 14px - 3px + $unread-shift;
      left: calc(50% + #{$shortcut-icon-container-size * 0.5} - 9px - #{$unread-shift});
      min-width: 10px;
      width: 10px;
      height: 10px;
      padding: 0;

      &::before {
        inset: -10px;
      }
    }
  }

  .mod-badge {
    position: absolute;
    left: 50%;
    top: 2px;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 8px 0 6px;
    white-space: nowrap;
    font-size: 11px;
    font-weight: 500;
    color: var(--text-primary-color);
    background-color: var(--context-menu-bg-color);
    border: 0.5px solid var(--search-border-color);
    border-radius: 12px;
    box-shadow: var(--shadow-flyout);
    backdrop-filter: blur(10px);
    transform: translateX(-50%);
    pointer-events: none;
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

  // 271 原地改名：整格保持悬停的底色、不缩放，只有输入框接鼠标。
  // 输入框和对话框里正在用的文本框一样：露出面板的颜色，一圈强调色。盖在名字上，字的大小和位置不变，
  // 名字长时往两边撑开，压在旁边的格子上面
  &.is-renaming {
    z-index: 3;
    pointer-events: none;
    background-color: var(--shortcut-item-hover-bg-color);

    &,
    &:hover,
    &:active {
      transform: none;
      filter: none;
    }

    .shortcut-icon-container {
      border: 0.5px var(--search-border-color) solid;
    }

    .shortcut-name {
      visibility: hidden;
    }
  }

  .name-edit {
    position: absolute;
    z-index: 1;
    left: 50%;
    bottom: 14px - 4px;
    transform: translateX(-50%);
    field-sizing: content;
    min-width: 100%;
    max-width: 184px;
    height: calc(1lh + 8px);
    padding: 0 8px;
    border-radius: 10px;
    corner-shape: superellipse(1.5);
    background-color: var(--modal-bg-color);
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
    font-size: 12.5px;
    font-weight: 500;
    text-align: center;
    color: var(--shortcut-name-text-color);
    pointer-events: auto;
  }
}

.shortcut-icon-container {
  @include flex-center;
  width: $shortcut-icon-container-size; // 设计稿尺寸
  height: $shortcut-icon-container-size; // 设计稿尺寸
  background: var(--shortcut-icon-bg-color); // 使用 CSS 变量
  box-shadow:
    var(--shadow-contact),
    var(--shadow-ambient);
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
