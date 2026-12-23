<template>
  <!-- 稍后读架：一直贴在页面底部，空的时候藏起来，拖着链接时出现落点 -->
  <Transition name="shelf">
    <div v-if="visible" class="read-later no-select" :class="{ 'is-dragging': linkDragging, 'is-over': over }" role="region"
      aria-label="稍后读">
      <TransitionGroup ref="listRef" tag="div" name="rl" class="rl-list" @before-leave="pinForLeave"
        @wheel="onWheel">
        <div v-for="item in store.items" :key="item.id" class="rl-item">
          <a class="rl-link" :href="item.url" :title="`${displayTitle(item)}\n${item.url}`"
            @click="onOpen($event, item)" @auxclick="onAuxOpen($event, item)" @keydown="onKeydown($event, item)">
            <span class="rl-icon">
              <img v-if="!failedIcons.has(item.id)" :src="faviconOf(item.url)" alt="" draggable="false"
                @error="failedIcons.add(item.id)" @load="onIconLoad($event, item.id)" />
              <span v-else class="rl-letter">{{ letterOf(item) }}</span>
            </span>
            <span class="rl-title">{{ displayTitle(item) }}</span>
          </a>
          <button type="button" class="rl-remove" title="从稍后读里拿掉" aria-label="从稍后读里拿掉"
            @click="remove(item)"><FluentIcon name="dismiss" :size="12" /></button>
        </div>
        <div v-if="linkDragging" key="__drop" class="rl-drop" :class="{ 'is-over': over }">
          <FluentIcon name="library" :size="20" />
          <span>{{ store.items.length ? '放进稍后读' : '放到这里，稍后读' }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { isDefaultChromeFavicon, localFirstFavicon } from '../utils/favicon'
import FluentIcon from './FluentIcon.vue'
import { computed, nextTick, reactive, ref, watch, watchEffect, onUnmounted, type ComponentPublicInstance } from 'vue'
import { clipTitle, displayTitle, useReadLaterStore, type ReadLaterItem } from '../stores/readLater'
import { useToastStore } from '../stores/toast'
import { pinForLeave } from '../utils/pinLeave'
import { openPage } from '../open/openPage'
import { boxSpot } from '../open/spot'

const props = defineProps<{
  // 页面上正拖着一个链接，或者从右键菜单里拖出来的一个标签页
  linkDragging: boolean
  // 它正停在架子上
  over: boolean
}>()

const store = useReadLaterStore()
const toastStore = useToastStore()
const listRef = ref<ComponentPublicInstance | null>(null)
const failedIcons = reactive(new Set<string>())

const visible = computed(() => store.items.length > 0 || props.linkDragging)

// 架子出现时把通知条和页面底部往上让一让。打开的是最后一项时先不收，免得页面在展开的窗口后面跳一下
const opening = ref(false)
watchEffect(() => {
  document.documentElement.style.setProperty('--shelf-space', store.items.length > 0 || opening.value ? '66px' : '0px')
})
onUnmounted(() => document.documentElement.style.removeProperty('--shelf-space'))

// 稍后读里多是去过的网页，先用 Chrome 缓存的图标，不联网
const faviconOf = (url: string) => localFirstFavicon(url, 64)

// Chrome 缓存里没有这个网站的图标时给的是默认地球，那就和拿不到一样显示首字母
const onIconLoad = (event: Event, id: string) => {
  const img = event.target as HTMLImageElement
  if (!img.src.includes('/_favicon/')) return
  void isDefaultChromeFavicon(img, 64).then((isDefault) => isDefault && failedIcons.add(id))
}

const letterOf = (item: ReadLaterItem) => displayTitle(item).trim().charAt(0).toUpperCase() || '·'

const shortTitle = (item: ReadLaterItem) => clipTitle(displayTitle(item))

const listElement = () => listRef.value?.$el as HTMLElement | undefined

// 新放进来的在最右边，放不下时滚过去让它露出来；拖着链接时滚到落点
watch(
  () => [store.items.length, props.linkDragging] as const,
  ([length, dragging], [oldLength]) => {
    if (length <= (oldLength ?? 0) && !dragging) return
    void nextTick(() => {
      const el = listElement()
      if (el) el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' })
    })
  },
)

// 拿掉一项，通知里可以撤销
const offerUndo = (removed: { item: ReadLaterItem; index: number }, message: string) => {
  toastStore.show(message, {
    actionLabel: '撤销',
    action: () => void store.restore(removed.item, removed.index),
  })
}
const remove = async (item: ReadLaterItem, message = `已从稍后读里拿掉“${shortTitle(item)}”`) => {
  const removed = await store.remove(item.id)
  if (removed) offerUndo(removed, message)
}

const hasModifier = (event: MouseEvent) => event.ctrlKey || event.metaKey || event.shiftKey || event.altKey

// 打开过就从架子上拿掉。普通点击在当前标签页打开，正开着这一页就切过去：都等拿掉存好了再走
const onOpen = (event: MouseEvent, item: ReadLaterItem) => {
  if (event.button !== 0) return
  if (hasModifier(event)) {
    // 在新标签页或新窗口打开，这一页还在，给个可以撤销的通知
    void remove(item, `已在新标签页打开，从稍后读里拿掉了`)
    return
  }
  event.preventDefault()
  const from = boxSpot(event.currentTarget as HTMLElement, { plate: '.rl-icon', glyph: 'img, .rl-letter' })
  opening.value = true
  setTimeout(() => (opening.value = false), 1000)
  const removed = store.remove(item.id)
  openPage({
    url: item.url,
    from,
    switchTo: 'page',
    after: removed,
    onSwitched: () => void removed.then((done) => done && offerUndo(done, '这一页开着，已切过去，从稍后读里拿掉了')),
  })
}

// 中键在新标签页打开
const onAuxOpen = (event: MouseEvent, item: ReadLaterItem) => {
  if (event.button !== 1) return
  void remove(item, `已在新标签页打开，从稍后读里拿掉了`)
}

// 键盘：左右键在架子上移动，Delete 或 Backspace 拿掉
const onKeydown = (event: KeyboardEvent, item: ReadLaterItem) => {
  const links = Array.from(listElement()?.querySelectorAll<HTMLElement>('.rl-item:not(.rl-leave-active) .rl-link') ?? [])
  const index = links.indexOf(event.currentTarget as HTMLElement)
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    const next = links[index + (event.key === 'ArrowRight' ? 1 : -1)]
    next?.focus()
    next?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    return
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    const neighbor = links[index + 1] ?? links[index - 1]
    void remove(item).then(() => nextTick(() => neighbor?.focus()))
  }
}

// 放不下时横向滚动，竖着滚滚轮也能左右移动
const onWheel = (event: WheelEvent) => {
  const el = listElement()
  if (!el || el.scrollWidth <= el.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
  event.preventDefault()
  el.scrollLeft += event.deltaY
}
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

.read-later {
  position: fixed;
  left: 50%;
  bottom: 16px;
  z-index: 900;
  transform: translateX(-50%);
  max-width: min(782px, calc(100vw - 32px));
  padding: 6px;
  // 和右键菜单同一种材质
  background-color: var(--context-menu-bg-color);
  backdrop-filter: blur(10px);
  border: 0.5px solid var(--search-border-color);
  border-radius: 21px;
  corner-shape: superellipse(1.5);
  box-shadow: var(--shadow-flyout);
  transition: box-shadow 0.15s ease-out;

  &.is-over {
    box-shadow:
      0 0 0 2px var(--accent-color),
      var(--shadow-flyout);
  }
}

.rl-list {
  position: relative;
  display: flex;
  gap: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  border-radius: 15px;
  corner-shape: superellipse(1.5);

  &::-webkit-scrollbar {
    display: none;
  }
}

.rl-item {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  transition: background-color 0.08s ease-out;

  &:hover,
  &:focus-within {
    background-color: var(--context-menu-hover-bg-color);

    .rl-remove {
      opacity: 1;
    }
  }
}

.rl-link {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 38px;
  padding: 0 2px 0 6px;
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  color: var(--text-primary-color);
  text-decoration: none;
  cursor: default;
  outline: none;

  &:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent-color);
  }

  &:active .rl-icon {
    transform: scale(0.92);
  }
}

.rl-icon {
  flex: none;
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background-color: var(--shortcut-icon-bg-color);
  border: 0.5px solid var(--search-border-color);
  border-radius: 9px;
  corner-shape: superellipse(1.5);
  transition: transform 0.1s ease-out;

  img {
    width: 16px;
    height: 16px;
    border-radius: 4px;
  }
}

.rl-letter {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-primary-color);
}

.rl-title {
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
}

.rl-remove {
  flex: none;
  width: 26px;
  height: 26px;
  margin: 0 6px 0 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--text-secondary-color);
  margin-top: 0;
  opacity: 0;
  transition:
    opacity 0.12s ease-out,
    background-color 0.12s ease-out;

  &:hover {
    background-color: var(--context-menu-hover-bg-color);
    color: var(--text-primary-color);
  }

  &:focus-visible {
    opacity: 1;
    outline: 2px solid var(--accent-color);
  }
}

// 没有鼠标悬停的设备上，移除按钮一直显示
@media (hover: none) {
  .rl-remove {
    opacity: 1;
  }
}

// 拖着链接时的落点
.rl-drop {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 38px;
  padding: 0 16px;
  border: 1.5px dashed rgba(var(--accent-color-rgb), 0.5);
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  color: var(--text-secondary-color);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
  transition:
    color 0.12s ease-out,
    background-color 0.12s ease-out,
    border-color 0.12s ease-out;

  &.is-over {
    border-style: solid;
    border-color: var(--accent-color);
    background-color: rgba(var(--accent-color-rgb), 0.08);
    color: var(--accent-color);
  }
}

// 架子整体出现和消失，和通知条一样的曲线
.shelf-enter-active,
.shelf-leave-active {
  transition:
    opacity 0.25s cubic-bezier(0.17, 0.84, 0.44, 1),
    transform 0.3s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.shelf-enter-from,
.shelf-leave-to {
  opacity: 0;
  transform: translate(-50%, 12px) scale(0.97);
}

.shelf-leave-active {
  transition-duration: 0.15s;
}

// 架子上的项：放进来时弹出，拿掉时原地缩小淡出，其余平滑补位
.rl-move {
  transition: transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.rl-enter-active {
  transition:
    opacity 0.25s cubic-bezier(0.17, 0.84, 0.44, 1),
    transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.rl-enter-from {
  opacity: 0;
  transform: scale(0.85);
}

.rl-leave-active {
  transition:
    opacity 0.15s ease-in,
    transform 0.15s ease-in;
  pointer-events: none;
}

.rl-leave-to {
  opacity: 0;
  transform: scale(0.85);
}

@media (prefers-reduced-motion: reduce) {

  .shelf-enter-active,
  .shelf-leave-active,
  .rl-move,
  .rl-enter-active,
  .rl-leave-active {
    transition: none;
  }
}
</style>
