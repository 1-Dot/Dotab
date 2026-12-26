<template>
  <div v-if="visible" ref="root" class="context-menu context-menu-content no-select" :class="{ 'is-key-nav': keyNav }" role="menu" :style="{ top: `${y}px`, left: `${x}px` }" @click.stop>
    <!-- 每一项的 li 是点击范围，铺满到相邻项和菜单边缘，中间不留缝；看得见的高亮、按下缩放都画在里面的 .mi 上，外观和以前一样 -->
    <template v-if="shortcut">
      <!-- 有搜索或副链接时，编辑、子页面、删除这几个不常用的操作排成一排图标（Win11 那样），放在离鼠标远的那一头：
           菜单往下开时在最下面，贴着屏幕底边往上翻开时在最上面 -->
      <template v-for="(part, i) in parts" :key="part">
        <hr v-if="i > 0">
        <ul v-if="part === 'list'" :class="{ 'is-sorting-list': sort.sorting.value }">
          <!-- 搜索在子链接上方 -->
          <li v-if="isSearchable" role="menuitem" tabindex="-1" @click="emit('search', shortcut)"><span class="mi"><FluentIcon name="search" :size="20" />搜索</span></li>
          <hr v-if="subLinks.length && isSearchable">
          <!-- 副链接：直接去这个网站的子页面。Ctrl 或中键点击在新标签页打开 -->
          <!-- 按住上下拖着换顺序；拖出菜单放到网格上就变成快捷方式 -->
          <TransitionGroup name="sub-row">
            <li v-for="(link, n) in subLinkItems" :key="link.url" role="menuitem" tabindex="-1" class="sub-link" :class="sort.rowClass(n)" :style="sort.rowStyle(n)"
              :title="link.url" @pointerdown="(e: PointerEvent) => sort.start(e, n)"
              @click="(e: MouseEvent) => emit('open', link.url, e.ctrlKey || e.metaKey || e.shiftKey, e.currentTarget as HTMLElement)"
              @auxclick="(e: MouseEvent) => e.button === 1 && emit('open', link.url, true, e.currentTarget as HTMLElement)"><span class="mi"><SubLinkIcon :name="subLinkIcon(link)" /><span class="sub-link-name">{{ link.name }}</span><span
                  v-if="link.count" class="sub-link-count" :class="{ accent: link.count.accent, 'is-dot': !link.count.text }"
                  :title="link.count.title">{{ link.count.text }}</span></span></li>
          </TransitionGroup>
        </ul>
        <!-- B站 的未读按类别分开，点哪个去消息中心的哪一栏 -->
        <ul v-else-if="part === 'unread'">
          <li v-for="section in unread" :key="section.key" role="menuitem" tabindex="-1" class="unread-section" :title="section.url"
            @click="(e: MouseEvent) => emit('open', section.url, e.ctrlKey || e.metaKey || e.shiftKey, e.currentTarget as HTMLElement)"
            @auxclick="(e: MouseEvent) => e.button === 1 && emit('open', section.url, true, e.currentTarget as HTMLElement)"><span class="mi"><SubLinkIcon :name="section.icon" /><span class="sub-link-name">{{ section.name }}</span><span
                v-if="section.text" class="sub-link-count accent">{{ section.text }}</span></span></li>
        </ul>
        <!-- 这个网站开着的标签页，点哪个切到哪个。直接点图标时去的是第一个。同一页开了几个的合成一行，写着 ×几 -->
        <!-- 按住往外拖，变成快捷方式或放进稍后读；中键关掉这一页，开了几个的先关多余的（按下时拦住，免得列表能滚动时变成自动滚屏） -->
        <template v-else-if="part === 'tabs'">
          <TransitionGroup :key="shortcut.id" tag="ul" name="tab-row" class="tab-list"
            :class="{ 'is-long': tabs.length > TABS_BEFORE_SCROLL }">
            <li v-for="{ key: row, label, same, same: [tab] } in tabs" :key="row" role="menuitem" tabindex="-1" class="open-tab" :class="{ 'is-dragged-out': draggedTabId === tab.id }"
              :title="`${tab.title || label}\n${tab.url}`" @pointerdown="(e: PointerEvent) => emit('dragTab', e, tab)"
              @mousedown.middle.prevent @click="(e: MouseEvent) => emit('switchTab', tab, e.currentTarget as HTMLElement)"
              @auxclick="(e: MouseEvent) => e.button === 1 && onCloseTab(row)"><span class="mi"><span class="tab-icon"><img v-if="!noIcon.has(row)"
                    :src="localFirstFavicon(tab.url, 32)" alt="" draggable="false" @error="noIcon.add(row)"
                    @load="onTabIconLoad($event, row)" /><FluentIcon v-else name="tab_desktop" :size="16" /></span><span
                  class="sub-link-name">{{ label }}</span><span v-if="same.length > 1" class="sub-link-count" :title="`这一页开着 ${same.length} 个`">×{{ same.length }}</span></span></li>
          </TransitionGroup>
          <ul v-if="extraCount" class="tab-extra">
            <li role="menuitem" tabindex="-1" title="同一页只留一个" @click="emit('closeExtras', tabs.map(({ same }) => same))"><span class="mi"><FluentIcon name="dismiss" :size="20" />关掉多余的 {{ extraCount }} 页</span></li>
          </ul>
        </template>
        <!-- 没有搜索和副链接时，菜单里只剩这三项，照普通菜单项竖着排开、带文字 -->
        <ul v-else-if="part === 'plain'">
          <li role="menuitem" tabindex="-1" @click="emit('edit', shortcut)"><span class="mi"><FluentIcon name="edit" :size="20" />编辑</span></li>
          <li role="menuitem" tabindex="-1" @click="emit('subLinks', shortcut)"><span class="mi"><FluentIcon name="text_bullet_list_tree" :size="20" />子页面</span></li>
          <li role="menuitem" tabindex="-1" @click="emit('delete', shortcut)"><span class="mi"><FluentIcon name="delete" :size="20" />删除</span></li>
        </ul>
        <ul v-else class="action-row">
          <li role="menuitem" tabindex="-1" title="编辑" aria-label="编辑" @click="emit('edit', shortcut)"><span class="mi"><FluentIcon name="edit" :size="20" /></span></li>
          <li role="menuitem" tabindex="-1" title="子页面" aria-label="子页面" @click="emit('subLinks', shortcut)"><span class="mi"><FluentIcon name="text_bullet_list_tree" :size="20" /></span></li>
          <li role="menuitem" tabindex="-1" title="删除" aria-label="删除" @click="emit('delete', shortcut)"><span class="mi"><FluentIcon name="delete" :size="20" /></span></li>
        </ul>
      </template>
    </template>
    <!-- 在空白处右键 -->
    <ul v-else>
      <li role="menuitem" tabindex="-1" @click="emit('add')"><span class="mi"><FluentIcon name="add" :size="20" />添加快捷方式</span></li>
      <hr>
      <!-- 正用着在线壁纸时才有 -->
      <template v-if="canChange || canFavorite">
        <li v-if="canChange" role="menuitem" tabindex="-1" @click="onWallpaper(changeWallpaper)"><span class="mi"><FluentIcon name="arrow_shuffle" :size="20" />换一张壁纸</span></li>
        <li v-if="canFavorite" role="menuitem" tabindex="-1" @click="onWallpaper(favoriteWallpaper)"><span class="mi"><FluentIcon name="heart" :size="20" :filled="isFavorite" />{{ isFavorite ? '取消收藏' : '收藏这张壁纸' }}</span></li>
        <hr>
      </template>
      <li role="menuitem" tabindex="-1" @click="emit('settings')"><span class="mi"><FluentIcon name="settings" :size="20" />设置</span></li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from './FluentIcon.vue'
import SubLinkIcon from './SubLinkIcon.vue'
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import type { Shortcut } from '../stores/shortcuts'
import { siteSearchOf } from '../data/siteSearch'
import { SUB_LINK_MENU_LIMIT, subLinksOf, type SubLink } from '../data/subLinks'
import { subLinkIcon } from '../data/subLinkIcons'
import { useUnreadBadges } from '../composables/useUnreadBadges'
import { useOpenTabs } from '../composables/useOpenTabs'
import { useListSort } from '../composables/useListSort'
import { useMenuKeyboard } from '../composables/useMenuKeyboard'
import { useWallpaperMenu } from '../composables/useWallpaperMenu'
import { useSettingsStore } from '../stores/settings'
import { badgeText } from '../model/biliUnread'
import { extraTabs, groupSamePages, openTabsOf, type OpenTab } from '../utils/openTabMatch'
import { closeTab } from '../utils/suggest/browser'
import { isDefaultChromeFavicon, localFirstFavicon } from '../utils/favicon'
import { tabLabel } from '../model/siteMatch'

const props = defineProps<{
  visible: boolean
  x: number
  y: number
  shortcut: Shortcut | null
  // 菜单贴着屏幕底边、改成在鼠标上方打开
  flipUp?: boolean
  // 正被拖出去的那个标签页，菜单还开着时这一项变淡
  draggedTabId?: number | null
  // 用键盘打开的，直接选中第一项
  byKeyboard?: boolean
}>()

const emit = defineEmits<{
  close: []
  edit: [shortcut: Shortcut]
  delete: [shortcut: Shortcut]
  search: [shortcut: Shortcut]
  subLinks: [shortcut: Shortcut]
  // row：点的那一行，页面从这里展开
  open: [url: string, newTab: boolean, row: HTMLElement]
  switchTab: [tab: OpenTab, row: HTMLElement]
  tabClosed: [tab: OpenTab, label: string]
  // 每一组是同一页开着的几个
  closeExtras: [groups: OpenTab[][]]
  sortLink: [shortcut: Shortcut, link: SubLink, to: number]
  dragLink: [event: PointerEvent, link: SubLink]
  dragTab: [event: PointerEvent, tab: OpenTab]
  add: []
  settings: []
}>()

// 菜单不要太长，多了只显示前 6 个
const subLinks = computed(() => (props.shortcut ? subLinksOf(props.shortcut).slice(0, SUB_LINK_MENU_LIMIT) : []))
// 消息、通知、稍后再看这几个子链接右边挂数字（设置 → 外观 → 快捷方式上显示未读数里打开）
const { subLinkCountFor, unreadSectionsFor } = useUnreadBadges()
const subLinkItems = computed(() => subLinks.value.map((link) => ({ ...link, count: subLinkCountFor(link.url) })))

// 子页面按住上下拖着换顺序；拖出菜单交给网格那边，变成快捷方式或收进别的图标
const root = ref<HTMLElement | null>(null)
const sort = useListSort({
  root: () => root.value,
  rows: () => Array.from(root.value?.querySelectorAll<HTMLElement>('.sub-link > .mi') ?? []),
  onSort: (from, to) => props.shortcut && emit('sortLink', props.shortcut, subLinks.value[from], to),
  onLeave: (event, index) => emit('dragLink', event, subLinks.value[index]),
})

const { keyNav, selectFirst } = useMenuKeyboard({
  root: () => root.value,
  busy: () => !!sort.sorting.value || typeof props.draggedTabId === 'number',
})
onMounted(() => props.byKeyboard && selectFirst())

// 先收起菜单再动手
const { canChange, canFavorite, isFavorite, changeWallpaper, favoriteWallpaper } = useWallpaperMenu()
const onWallpaper = (act: () => unknown) => {
  emit('close')
  void act()
}

const isSearchable = computed(() => !!props.shortcut && !!siteSearchOf(props.shortcut))

// 开着的标签页：右键那一刻有哪几页就列哪几页，菜单开着时不跟着增减，免得要点的那一项在鼠标下挪走。
// 只有在菜单里用中键关掉的才从列表里收走，下一页补到鼠标下，能接着关
const TABS_BEFORE_SCROLL = 6
// B站 的几类未读也是右键那一刻有哪几类就列哪几类，只有后面的数字跟着变
const openedUnread = shallowRef<ReturnType<typeof unreadSectionsFor>>([])
const unread = computed(() => {
  const now = unreadSectionsFor(props.shortcut?.url)
  return openedUnread.value.map((section) => {
    const count = now.find(({ key }) => key === section.key)?.count
    return { ...section, text: count ? badgeText(count) : '' }
  })
})
const settingsStore = useSettingsStore()
const { openTabs, ownWindowId } = useOpenTabs()
interface TabRow {
  key: number
  label: string
  // 同一页开着的几个，第一个是点了会切过去的
  same: OpenTab[]
}
const tabs = shallowRef<TabRow[]>([])
const noIcon = reactive(new Set<number>())
watch(
  // 换了子页面的顺序时快捷方式还是那一个，标签页不用重新列
  () => props.shortcut?.id,
  () => {
    const { shortcut } = props
    noIcon.clear()
    tabs.value =
      shortcut && settingsStore.switchToOpenTab
        ? groupSamePages(openTabsOf(shortcut.url, openTabs.value, ownWindowId.value)).map((same) => ({
            key: same[0].id,
            label: tabLabel(same[0].url, same[0].title ?? '', [shortcut.name]),
            same,
          }))
        : []
    openedUnread.value = unreadSectionsFor(shortcut?.url)
  },
  { immediate: true },
)
const extraCount = computed(() => tabs.value.reduce((sum, { same }) => sum + extraTabs(same).length, 0))
const onCloseTab = async (key: number) => {
  const row = tabs.value.find((r) => r.key === key)
  if (!row) return
  const tab = extraTabs(row.same).at(-1) ?? row.same[0]
  // 菜单开着的这会儿它可能又去了别的网址，撤销时要认现在的
  const now = openTabs.value.find((t) => t.id === tab.id) ?? tab
  const closed = await closeTab(tab.id)
  // 没关成（比如正在标签栏里拖标签页）时这一行留着；早就不在了的也收走
  if (!closed && openTabs.value.some((t) => t.id === tab.id)) return
  tabs.value = tabs.value
    .map((r) => (r.key === key ? { ...r, same: r.same.filter((t) => t.id !== tab.id) } : r))
    .filter((r) => r.same.length)
  if (closed) emit('tabClosed', now, row.label)
}
// Chrome 还没存过这个网站的图标时给的是默认地球，换成标签页图标
const onTabIconLoad = (event: Event, key: number) => {
  const img = event.target as HTMLImageElement
  if (!img.src.includes('/_favicon/')) return
  void isDefaultChromeFavicon(img, 32).then((isDefault) => isDefault && noIcon.add(key))
}

// 列表（搜索、副链接）和图标排的先后：图标排总在离鼠标远的一头，未读和开着的标签页夹在中间，搜索和副链接的位置不变；
// 没有搜索和副链接时不收成图标排，编辑、子页面、删除直接作为普通菜单项展开
const parts = computed(() => {
  const near = subLinks.value.length || isSearchable.value ? ['list'] : []
  const all = [
    ...near,
    ...(unread.value.length ? ['unread'] : []),
    ...(tabs.value.length ? ['tabs'] : []),
    near.length ? 'row' : 'plain',
  ]
  return props.flipUp ? all.reverse() : all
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

  li {
    outline: none;
  }

  // 鼠标在整个点击范围里都算悬停。键盘在走时只亮键盘选中的那一项
  &:where(:not(.is-key-nav)) li:hover > .mi,
  &:where(.is-key-nav) li:focus > .mi {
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

  // 开着的标签页太多时只露出五个半，剩下的滚动看
  .tab-list.is-long {
    max-height: 212px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
  }

  // “关掉多余的”紧跟在标签页下面，中间没有分隔线，间距和两行标签页之间一样
  .tab-list:has(+ .tab-extra) > li:last-child {
    padding-bottom: 1px;
  }

  .tab-extra > li:first-child {
    padding-top: 1px;
  }

  // 关掉一页：这一行淡掉、收拢，下面的补上来
  .tab-list > li.tab-row-leave-active {
    overflow: hidden;
    pointer-events: none;
    interpolate-size: allow-keywords;
    transition:
      opacity 0.1s ease-out,
      height 0.18s cubic-bezier(0.17, 0.84, 0.44, 1),
      padding 0.18s cubic-bezier(0.17, 0.84, 0.44, 1);

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }

  .tab-list > li.tab-row-leave-to {
    height: 0;
    padding-top: 0;
    padding-bottom: 0;
    opacity: 0;
  }

  .tab-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;

    img {
      width: 16px;
      height: 16px;
      border-radius: 4px;
    }
  }

  // 正被拖出去的那一项：原位变淡，不再显示按下的样子
  li.is-dragged-out > .mi {
    margin: 0;
    opacity: 0.35;
    background-color: transparent;
    transform: none;
  }

  // 拖着换顺序：拿起来的那一行不透明、带一点影子，盖在别的行上面；经过的行让开。
  // 松手后行本身（li）从原来的格子滑到新的格子，里面这层的 --shift 同时退回 0，时长和曲线一样，看起来是一直接着动的
  .sub-link > .mi {
    translate: var(--shift, none);
    transition:
      all 0.08s ease,
      translate 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  .sub-row-move {
    transition: transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  .sub-link.is-raised {
    position: relative;
    z-index: 1;

    > .mi {
      background-color: var(--control-raised-bg-color);
      box-shadow: var(--shadow-contact);
    }
  }

  .sub-link.is-sorting > .mi {
    margin: 0;
    transform: none;
    transition: all 0.08s ease, translate 0s;
  }

  .is-sorting-list > li:not(.is-sorting) {
    pointer-events: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .sub-link > .mi,
    .sub-row-move {
      transition: none;
    }
  }

  // 副链接和标签页的名字可能比较长，不让菜单被撑得太宽
  .sub-link .mi,
  .unread-section .mi,
  .open-tab .mi {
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
