<template>
  <div v-if="visible" class="context-menu context-menu-content" :style="{ top: `${y}px`, left: `${x}px` }" @click.stop>
    <ul v-if="shortcut">
      <li v-if="isSearchable" @click="emit('search', shortcut)"><span class="font-icon"></span>搜索</li>
      <hr v-if="isSearchable">
      <li @click="emit('edit', shortcut)"><span class="font-icon"></span>编辑</li>
      <li @click="emit('delete', shortcut)"><span class="font-icon"></span>删除</li>
    </ul>
    <!-- 在空白处右键 -->
    <ul v-else>
      <li @click="emit('add')"><span class="font-icon"></span>添加快捷方式</li>
      <hr>
      <li @click="emit('settings')"><span class="font-icon"></span>设置</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Shortcut } from '../stores/shortcuts'
import { findSiteSearchPattern } from '../data/siteSearch'

const props = defineProps<{
  visible: boolean
  x: number
  y: number
  shortcut: Shortcut | null
}>()

const emit = defineEmits(['close', 'edit', 'delete', 'search', 'add', 'settings'])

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

    .font-icon {
      margin-top: 0px;
    }

    &:hover {
      background-color: var(--context-menu-hover-bg-color);
    }

    &:active {
      background-color: var(--context-menu-hover-bg-color);
      margin: 2px 2px;
      transform: scale(0.94);
    }

    &::before {
      margin-right: 8px;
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
