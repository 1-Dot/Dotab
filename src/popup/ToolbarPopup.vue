<template>
  <!-- 外观照新标签页的右键菜单：同样的菜单项、悬停浅底、按下微缩、分隔线 -->
  <div v-if="page" class="toolbar-popup no-select">
    <div class="head" :title="page.url">
      <img v-if="sites.length === 1" class="favicon" :src="faviconOf(sites[0])" alt="" width="16" height="16" />
      <FluentIcon v-else name="checkmark" :size="16" class="head-check" />
      <span class="head-name">{{ headName }}</span>
      <span v-if="sites.length === 1" class="head-state">已在 Micatab</span>
    </div>
    <hr>
    <ul>
      <li v-for="site in sites" :key="site.id">
        <button type="button" class="mi" :disabled="subState(site) !== 'ready'" :title="subTitle(site)"
          @click="addSub(site)">
          <FluentIcon v-if="subState(site) !== 'ready'" name="checkmark" :size="20" />
          <img v-else-if="sites.length > 1" class="favicon" :src="faviconOf(site)" alt="" width="20" height="20" />
          <FluentIcon v-else name="text_bullet_list_tree" :size="20" />
          <span class="label">{{ subLabel(site) }}</span>
        </button>
      </li>
      <li>
        <button type="button" class="mi" :disabled="readLater !== 'ready'" @click="addReadLater">
          <FluentIcon :name="readLaterIcon" :size="20" />
          <span class="label">{{ readLaterLabel }}</span>
        </button>
      </li>
    </ul>
    <p v-if="note" class="note">{{ note }}</p>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from '../components/FluentIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { READ_LATER_KEY, SHORTCUTS_KEY } from '../data/storageKeys'
import { parseShortcuts, type Shortcut } from '../model/shortcuts'
import { findSiteShortcuts, pageLinkName, pageRelation, withSubLink } from '../model/siteMatch'
import { addReadLaterToStorage, isInReadLaterStorage } from '../model/readLater'
import { SUB_LINK_MENU_LIMIT, subLinksOf } from '../data/subLinks'
import { chromeFavicon } from '../utils/favicon'

// 右键菜单里只显示前 6 个子页面
const MENU_LIMIT = SUB_LINK_MENU_LIMIT

type SubState = 'ready' | 'self' | 'exists' | 'added' | 'failed'
type ReadLaterState = 'ready' | 'exists' | 'added' | 'failed'

const page = ref<{ url: string; title: string } | null>(null)
const sites = ref<Shortcut[]>([])
const subStates = ref<Record<string, SubState>>({})
const readLater = ref<ReadLaterState>('ready')
const note = ref('')

const headName = computed(() => (sites.value.length === 1 ? sites.value[0].name : '这个网站已在 Micatab'))

const faviconOf = (site: Shortcut) => site.customFavicon || chromeFavicon(site.url, 32) || ''

const subState = (site: Shortcut): SubState => subStates.value[site.id] ?? 'ready'

const subLabel = (site: Shortcut) => {
  const many = sites.value.length > 1
  switch (subState(site)) {
    case 'self':
      return many ? `这页就是“${site.name}”` : '这页就是这个快捷方式'
    case 'exists':
      return many ? `已是“${site.name}”的子页面` : '已是子页面'
    case 'added':
      return many ? `已加成“${site.name}”的子页面` : '已加成子页面'
    case 'failed':
      return '没能加上，存储空间可能不够'
    default:
      return many ? `加成“${site.name}”的子页面` : '加成子页面'
  }
}

const subTitle = (site: Shortcut) => (subState(site) === 'ready' ? `右键“${site.name}”时可以直接打开这页` : undefined)

const readLaterIcon = computed(() => (readLater.value === 'ready' ? 'library' : 'checkmark'))

const readLaterLabel = computed(
  () =>
    ({
      ready: '放进稍后读',
      exists: '已在稍后读',
      added: '已放进稍后读',
      failed: '没能放进去，存储空间可能不够',
    })[readLater.value],
)

const readShortcuts = async () => {
  const stored = await chrome.storage.local.get([SHORTCUTS_KEY])
  return { raw: stored[SHORTCUTS_KEY], list: parseShortcuts(stored[SHORTCUTS_KEY]) }
}

// 做完一件事后自己关掉，留一下让人看到“已加成”
let closeTimer: ReturnType<typeof setTimeout> | undefined
const closeSoon = () => {
  clearTimeout(closeTimer)
  closeTimer = setTimeout(() => window.close(), 900)
}

const addSub = async (site: Shortcut) => {
  if (!page.value || subState(site) !== 'ready') return
  try {
    // 重新读一次，弹出框开着时别处改过也不会被盖掉
    const { raw, list } = await readShortcuts()
    const current = list.find((s) => s.id === site.id)
    const rawList = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []
    const index = rawList.findIndex((s) => s?.id === site.id)
    if (!current || index === -1) throw new Error('gone')
    if (pageRelation(current, page.value.url) !== 'none') {
      subStates.value = { ...subStates.value, [site.id]: 'exists' }
      return
    }
    const link = { name: pageLinkName(page.value.url, page.value.title, [current.name]), url: page.value.url }
    const subLinks = withSubLink(current, link)
    const next = rawList.slice()
    next[index] = { ...rawList[index], subLinks }
    await chrome.storage.local.set({ [SHORTCUTS_KEY]: next })
    subStates.value = { ...subStates.value, [site.id]: 'added' }
    if (subLinks.length > MENU_LIMIT) {
      // 超出的那几个右键菜单里看不到，留着让人看清楚，不自己关
      note.value = `“${current.name}”的右键菜单只显示前 ${MENU_LIMIT} 个子页面，这一页排在最后。`
      return
    }
    closeSoon()
  } catch {
    subStates.value = { ...subStates.value, [site.id]: 'failed' }
  }
}

const addReadLater = async () => {
  if (!page.value || readLater.value !== 'ready') return
  const result = await addReadLaterToStorage(READ_LATER_KEY, page.value.url, page.value.title)
  readLater.value = result === 'added' ? 'added' : result === 'exists' ? 'exists' : 'failed'
  if (result === 'added') closeSoon()
}

onMounted(async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab?.url) return window.close()
    const { list } = await readShortcuts()
    const found = findSiteShortcuts(list, tab.url)
    // 网站刚从 Micatab 删掉、图标还没来得及换：照旧没东西可做，关掉
    if (!found.length) return window.close()
    page.value = { url: tab.url, title: tab.title ?? '' }
    sites.value = found
    const states: Record<string, SubState> = {}
    for (const site of found) {
      const relation = pageRelation(site, tab.url)
      if (relation === 'self') states[site.id] = 'self'
      else if (relation === 'subLink') states[site.id] = 'exists'
    }
    subStates.value = states
    if (await isInReadLaterStorage(READ_LATER_KEY, tab.url)) readLater.value = 'exists'
    // 子页面已经很多时先说一声
    if (found.length === 1 && states[found[0].id] === undefined && subLinksOf(found[0]).length >= MENU_LIMIT) {
      note.value = `右键菜单只显示前 ${MENU_LIMIT} 个子页面，新加的排在最后。`
    }
  } catch {
    window.close()
  }
})
</script>

<style lang="scss" scoped>
.toolbar-popup {
  min-width: 232px;
  max-width: 320px;

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  hr {
    border: 0;
    height: 0.5px;
    margin: 0;
    background-color: var(--search-border-color);
  }

  // 每一项的点击范围铺满，看得见的高亮在按钮里面，间距和右键菜单一样
  li {
    padding: 1px 4px;

    &:first-child {
      padding-top: 4.25px;
    }

    &:last-child {
      padding-bottom: 4px;
    }
  }
}

// 顶上一行说明这页属于哪个快捷方式，不能点
.head {
  display: flex;
  align-items: center;
  gap: 11px;
  padding: 12px 20px 11px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary-color);

  .head-name {
    min-width: 0;
    flex: 1 1 auto;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .head-state {
    flex: none;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text-secondary-color);
  }

  .head-check {
    color: var(--accent-color);
  }
}

.favicon {
  flex: none;
  border-radius: 4px;
  object-fit: contain;
}

.mi {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  border: 0;
  background: transparent;
  border-radius: 15px;
  corner-shape: superellipse(1.5);
  padding: 8px 16px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  color: var(--text-primary-color);
  cursor: default;
  outline: none;
  transition: all 0.08s ease;

  .label {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .favicon {
    width: 20px;
    height: 20px;
  }

  &:not(:disabled):hover,
  &:focus-visible {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:focus-visible {
    box-shadow: inset 0 0 0 2px var(--accent-color);
  }

  &:not(:disabled):active {
    background-color: var(--context-menu-hover-bg-color);
    margin: 0 -2px;
    width: calc(100% + 4px);
    transform: scale(0.94);
  }

  // 做过了、做不了的：灰字，勾用强调色
  &:disabled {
    color: var(--text-secondary-color);

    .fluent-icon {
      color: var(--accent-color);
    }
  }
}

.note {
  margin: 0;
  padding: 2px 20px 12px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-secondary-color);
}
</style>
