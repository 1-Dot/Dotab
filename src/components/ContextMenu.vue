<template>
  <div v-if="visible" class="context-menu context-menu-content no-select" :style="{ top: `${y}px`, left: `${x}px` }" @click.stop>
    <!-- 每一项的 li 是点击范围，铺满到相邻项和菜单边缘，中间不留缝；看得见的高亮、按下缩放都画在里面的 .mi 上，外观和以前一样 -->
    <template v-if="shortcut">
      <!-- 有搜索或副链接时，编辑、子页面、删除这几个不常用的操作排成一排图标（Win11 那样），放在离鼠标远的那一头：
           菜单往下开时在最下面，贴着屏幕底边往上翻开时在最上面 -->
      <template v-for="(part, i) in parts" :key="part">
        <hr v-if="i > 0">
        <ul v-if="part === 'list'">
          <!-- 搜索在子链接上方 -->
          <li v-if="isSearchable" @click="emit('search', shortcut)"><span class="mi"><FluentIcon name="search" :size="20" />搜索</span></li>
          <hr v-if="subLinks.length && isSearchable">
          <!-- 副链接：直接去这个网站的子页面。Ctrl 或中键点击在新标签页打开 -->
          <li v-for="link in subLinkItems" :key="link.url" class="sub-link" :title="link.url"
            @click="(e: MouseEvent) => emit('open', link.url, e.ctrlKey || e.metaKey || e.shiftKey)"
            @auxclick="(e: MouseEvent) => e.button === 1 && emit('open', link.url, true)"><span class="mi"><SubLinkIcon :name="subLinkIcon(link)" /><span class="sub-link-name">{{ link.name }}</span><span
                v-if="link.count" class="sub-link-count" :class="{ accent: link.count.accent, 'is-dot': !link.count.text }"
                :title="link.count.title">{{ link.count.text }}</span></span></li>
        </ul>
        <!-- 没有搜索和副链接时，菜单里只剩这三项，照普通菜单项竖着排开、带文字 -->
        <ul v-else-if="part === 'plain'">
          <li @click="emit('edit', shortcut)"><span class="mi"><FluentIcon name="edit" :size="20" />编辑</span></li>
          <li @click="emit('subLinks', shortcut)"><span class="mi"><FluentIcon name="link" :size="20" />子页面</span></li>
          <li @click="emit('delete', shortcut)"><span class="mi"><FluentIcon name="delete" :size="20" />删除</span></li>
        </ul>
        <ul v-else class="action-row">
          <li title="编辑" aria-label="编辑" @click="emit('edit', shortcut)"><span class="mi"><FluentIcon name="edit" :size="20" /></span></li>
          <li title="子页面" aria-label="子页面" @click="emit('subLinks', shortcut)"><span class="mi"><FluentIcon name="link" :size="20" /></span></li>
          <li title="删除" aria-label="删除" @click="emit('delete', shortcut)"><span class="mi"><FluentIcon name="delete" :size="20" /></span></li>
        </ul>
      </template>
    </template>
    <!-- 在空白处右键 -->
    <ul v-else>
      <li @click="emit('add')"><span class="mi"><FluentIcon name="add" :size="20" />添加快捷方式</span></li>
      <hr>
      <li @click="emit('settings')"><span class="mi"><FluentIcon name="settings" :size="20" />设置</span></li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from './FluentIcon.vue'
import SubLinkIcon from './SubLinkIcon.vue'
import { computed } from 'vue'
import type { Shortcut } from '../stores/shortcuts'
import { findSiteSearchPattern } from '../data/siteSearch'
import { subLinksOf } from '../data/subLinks'
import { subLinkIcon } from '../data/subLinkIcons'
import { useUnreadBadges } from '../composables/useUnreadBadges'

const props = defineProps<{
  visible: boolean
  x: number
  y: number
  shortcut: Shortcut | null
  // 菜单贴着屏幕底边、改成在鼠标上方打开
  flipUp?: boolean
}>()

const emit = defineEmits<{
  close: []
  edit: [shortcut: Shortcut]
  delete: [shortcut: Shortcut]
  search: [shortcut: Shortcut]
  subLinks: [shortcut: Shortcut]
  open: [url: string, newTab: boolean]
  add: []
  settings: []
}>()

// 菜单不要太长，多了只显示前 6 个
const subLinks = computed(() => (props.shortcut ? subLinksOf(props.shortcut).slice(0, 6) : []))
// 消息、通知、稍后再看这几个子链接右边挂数字（设置 → 外观 → 快捷方式上显示未读数里打开）
const { subLinkCountFor } = useUnreadBadges()
const subLinkItems = computed(() => subLinks.value.map((link) => ({ ...link, count: subLinkCountFor(link.url) })))

const isSearchable = computed(() => {
  if (!props.shortcut) return false
  return !!findSiteSearchPattern(props.shortcut.url)
})

// 列表（搜索、副链接）和图标排的先后：图标排总在离鼠标远的一头；
// 没有搜索和副链接时不收成图标排，编辑、子页面、删除直接作为普通菜单项展开
const parts = computed(() => {
  if (!subLinks.value.length && !isSearchable.value) return ['plain']
  return props.flipUp ? ['row', 'list'] : ['list', 'row']
})
</script>

<style lang="scss" scoped>
@use '@/styles/variables' as *;

.context-menu {
  position: fixed;
  background-color: var(--context-menu-bg-color);
  border-radius: 20px;
  corner-shape: superellipse(1.5);
  border: 0.5px solid var(--search-border-color); // 设计稿边框
  box-shadow: var(--shadow-flyout);
  padding: 0;
  z-index: 1000;
  min-width: 140px;
  backdrop-filter: blur(10px);

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  // 分隔线不接鼠标，正好压在上下两项点击范围的交界上（各压 0.25px），线的位置和以前一样
  hr {
    margin: -0.25px 0;
    border: 0;
    background-color: var(--search-border-color);
    height: 0.5px;
    pointer-events: none;
  }

  // 点击范围：以前项与项之间的空隙（上下各 2px 合成 2px、贴着分隔线 4px、菜单上下 4px、左右 4px）
  // 现在都变成 li 的内边距，看得见的那一块（.mi）位置、大小一分不差
  li {
    padding: 1px 4px;

    &:first-child {
      padding-top: 4px;
    }

    &:last-child {
      padding-bottom: 4px;
    }

    &:has(+ hr) {
      padding-bottom: 4.25px;
    }
  }

  hr + li,
  hr + ul > li:first-child {
    padding-top: 4.25px;
  }

  ul:has(+ hr) > li:last-child {
    padding-bottom: 4.25px;
  }

  // 图标排：三个按钮平分一行，按钮之间、和菜单边缘之间同样没有点不到的缝（看得见的间距 2px，和上下项之间一样）
  .action-row {
    display: flex;

    > li {
      flex: 1 1 0;
      min-width: 0;
      padding: 4px 1px;

      &:first-child {
        padding-left: 4px;
      }

      &:last-child {
        padding-right: 4px;
      }
    }

    .mi {
      justify-content: center;
      padding: 8px 12px;
    }

    // 图标按钮很窄，列表项那种「先往两边放 2px 再缩到 94%」放到这里反而比松开时还宽，
    // 所以只缩小、不外扩，按下去是整个按钮往里收
    li:active > .mi,
    li.is-pressed > .mi {
      margin: 0;
    }
  }

  hr + .action-row > li {
    padding-top: 4.25px;
  }

  .action-row:has(+ hr) > li {
    padding-bottom: 4.25px;
  }

  .mi {
    display: flex;
    align-items: center;
    gap: 11px;
    border-radius: 15px;
    corner-shape: superellipse(1.5);
    padding: 8px 16px;
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary-color);
    transition: all 0.08s ease;
  }

  // 鼠标在整个点击范围里都算悬停
  li:hover > .mi {
    background-color: var(--context-menu-hover-bg-color);
  }

  // is-pressed：按住右键滑到这一项，或在这一项上按下右键时，和左键按下一样
  // 以前是外边距从 4px 收到 2px 再缩小；现在用负外边距往两边各放 2px，效果相同
  li:active > .mi,
  li.is-pressed > .mi {
    background-color: var(--context-menu-hover-bg-color);
    margin: 0 -2px;
    transform: scale(0.94);
  }

  // 副链接的名字可能比较长，不让菜单被撑得太宽
  .sub-link .mi {
    max-width: 240px;

    .sub-link-name {
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    // 数字靠右：未读用和图标角标一样的主题色底，稍后再看这种总数用普通灰字
    .sub-link-count {
      flex-shrink: 0;
      margin-left: auto;
      padding-left: 4px;
      font-size: 12.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--text-secondary-color);

      &.accent {
        box-sizing: border-box;
        min-width: 20px;
        height: 20px;
        padding: 0 5px;
        border-radius: 10px;
        line-height: 20px;
        text-align: center;
        color: var(--button-primary-text-color);
        background-color: var(--accent-color);
      }

      &.accent.is-dot {
        min-width: 10px;
        width: 10px;
        height: 10px;
        padding: 0;
        margin-right: 5px;
      }
    }
  }
}
</style>
