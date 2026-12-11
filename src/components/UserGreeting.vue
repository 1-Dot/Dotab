<template>
  <div class="user-greeting">
    <img :src="settingsStore.avatarUrl" alt="User Avatar" class="avatar-img" draggable="false" />
    <h1>{{ settingsStore.greetingMessage }}<span v-if="showDot" class="greeting-dot" aria-hidden="true"></span></h1>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useSettingsStore } from '../stores/settings'

const settingsStore = useSettingsStore()

// 问候语末尾的强调色小点，就是 Dotab 的“点”。本身以标点或表情结尾时不加
const showDot = computed(() => {
  const text = settingsStore.greetingMessage.trim()
  return text !== '' && /[\p{L}\p{N}]$/u.test(text)
})
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;

.user-greeting {
  display: flex;
  align-items: center;
  gap: 20px; // 设计稿间距
  margin-bottom: 34px; // 与搜索框的间距
  width: 100%; // 确保占满父容器宽度以实现左对齐

  .avatar-img {
    // 修改为 img 标签
    width: 62px; // 设计稿尺寸
    height: 62px; // 设计稿尺寸
    border-radius: 25px;
    corner-shape: superellipse(1.5);
  }

  h1 {
    padding-top: 2px;
    font-size: 36px; // 设计稿字体大小
    font-weight: 800; // 设计稿字重
    color: var(--text-primary-color); // Reverted to CSS variable
    margin: 0;
  }

  .greeting-dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-left: 3px;
    border-radius: 50%;
    background-color: var(--accent-color);
    vertical-align: baseline;
    transform-origin: 50% 100%;
    animation: greeting-dot-drop 0.7s cubic-bezier(0.34, 1.56, 0.64, 1) 0.25s backwards;
  }
}

@keyframes greeting-dot-drop {
  from {
    transform: translateY(-22px) scale(0.4);
    opacity: 0;
  }
}
</style>
