<template>
  <div v-if="visible" class="context-menu context-menu-content" :style="{ top: `${y}px`, left: `${x}px` }" @click.stop>
    <ul v-if="shortcut">
      <!-- 副链接：直接去这个网站的子页面。Ctrl 或中键点击在新标签页打开 -->
      <li v-for="link in subLinks" :key="link.url" class="sub-link" :title="link.url"
        @click="(e: MouseEvent) => emit('open', link.url, e.ctrlKey || e.metaKey || e.shiftKey)"
        @auxclick="(e: MouseEvent) => e.button === 1 && emit('open', link.url, true)"><SubLinkIcon :name="subLinkIcon(link)" /><span class="sub-link-name">{{ link.name }}</span></li>
      <hr v-if="subLinks.length">
      <li v-if="isSearchable" @click="emit('search', shortcut)"><FluentIcon name="search" :size="20" />搜索</li>
      <hr v-if="isSearchable">
      <li @click="emit('edit', shortcut)"><FluentIcon name="edit" :size="20" />编辑</li>
      <li @click="emit('subLinks', shortcut)"><FluentIcon name="link" :size="20" />子页面</li>
      <li @click="emit('delete', shortcut)"><FluentIcon name="delete" :size="20" />删除</li>
    </ul>
    <!-- 在空白处右键 -->
    <ul v-else>
      <li @click="emit('add')"><FluentIcon name="add" :size="20" />添加快捷方式</li>
      <hr>
      <li @click="emit('settings')"><FluentIcon name="settings" :size="20" />设置</li>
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

const props = defineProps<{
  visible: boolean
  x: number
  y: number
  shortcut: Shortcut | null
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

const isSearchable = computed(() => {
  if (!props.shortcut) return false
  return !!findSiteSearchPattern(props.shortcut.url)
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
  box-shadow: $contextMenu-shadow;
  padding: 0;
  z-index: 1000;
  min-width: 140px;
  backdrop-filter: blur(10px);

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  hr {
    margin: 4px 0;
    border: 0;
    background-color: var(--search-border-color);
    height: 0.5px;
  }

  li {
    display: flex;
    align-items: center;
    gap: 11px;
    border-radius: 15px;
    corner-shape: superellipse(1.5);
    margin: 2px 4px;
    padding: 8px 16px;
    font-size: 14px;
    font-weight: 600;
    color: var(--text-primary-color);
    transition: all 0.08s ease;

    &:hover {
      background-color: var(--context-menu-hover-bg-color);
    }

    // is-pressed：按住右键滑到这一项，或在这一项上按下右键时，和左键按下一样
    &:active,
    &.is-pressed {
      background-color: var(--context-menu-hover-bg-color);
      margin: 2px 2px;
      transform: scale(0.94);
    }

    &::before {
      margin-right: 8px;
    }
  }

  // 副链接的名字可能比较长，不让菜单被撑得太宽
  .sub-link {
    max-width: 240px;

    .sub-link-name {
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  li:first-child {
    margin-top: 4px;
  }

  li:last-child {
    margin-bottom: 4px;
  }
}
</style>
