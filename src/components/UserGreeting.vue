<template>
  <div class="user-greeting">
    <!-- 头像就是设置入口：悬停时右下角出现小齿轮 -->
    <button type="button" class="avatar-button" title="设置" aria-label="设置" @click="uiStore.openSettingsModal()">
      <img :src="imageUrl(settingsStore.avatarUrl)" alt="" class="avatar-img" draggable="false" />
      <span class="avatar-badge" aria-hidden="true"><FluentIcon name="settings" :size="16" /></span>
    </button>
    <h1>{{ greeting }}<span v-if="showDot" class="greeting-dot" aria-hidden="true"></span></h1>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from './FluentIcon.vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { useUiStore } from '../stores/ui'
import { imageUrl } from '../utils/imageStore'
import { nextPeriodChange, renderGreeting } from '../utils/greeting'

const settingsStore = useSettingsStore()
const uiStore = useUiStore()

// 问候语可以写 {greeting}、{time} 这类占位符，按时段替换；到了下一个时段自动换
const now = ref(new Date())
let timer: ReturnType<typeof setTimeout> | null = null
const schedule = () => {
  const delay = Math.max(nextPeriodChange(now.value).getTime() - Date.now(), 1000) + 500
  timer = setTimeout(() => {
    now.value = new Date()
    schedule()
  }, delay)
}
// 电脑睡眠醒来或切回这个标签页时，时间可能早就过了
const refresh = () => {
  if (document.visibilityState !== 'visible') return
  now.value = new Date()
  if (timer) clearTimeout(timer)
  schedule()
}
onMounted(() => {
  schedule()
  document.addEventListener('visibilitychange', refresh)
})
onUnmounted(() => {
  if (timer) clearTimeout(timer)
  document.removeEventListener('visibilitychange', refresh)
})

const greeting = computed(() => renderGreeting(settingsStore.greetingMessage, now.value))

// 问候语末尾的强调色小点，就是 Dotab 的“点”。本身以标点或表情结尾时不加
const showDot = computed(() => {
  const text = greeting.value.trim()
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

  .avatar-button {
    position: relative;
    flex: none;
    display: flex;
    padding: 0;
    border: 0;
    background: none;
    border-radius: 25px;
    corner-shape: superellipse(1.5);
    cursor: default;
    outline: none;

    // 头像边上一圈很浅的内描边（1px，画在头像里面，大小和圆角不变），浅色头像贴着浅色背景时不会融在一起。
    // 浅色模式黑色 8%，深色模式白色 10%；背景是图片时按头像周围叠加后的明暗略微加减
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 25px;
      corner-shape: superellipse(1.5);
      box-shadow: inset 0 0 0 1px var(--greeting-avatar-ring-color);
      pointer-events: none;
      transition: transform 0.15s ease-out;
    }

    &:hover::after {
      transform: scale(1.03);
    }

    &:active::after {
      transform: scale(0.96);
      transition-duration: 0.05s;
    }

    &:hover .avatar-img {
      transform: scale(1.03);
      box-shadow: var(--shadow-avatar);
    }

    &:active .avatar-img {
      transform: scale(0.96);
      transition-duration: 0.05s;
    }

    &:focus-visible .avatar-img {
      outline: 2px solid var(--accent-color);
      outline-offset: 3px;
    }

    &:hover .avatar-badge,
    &:focus-visible .avatar-badge {
      opacity: 1;
      transform: none;
    }
  }

  .avatar-img {
    // 修改为 img 标签
    width: 62px; // 设计稿尺寸
    height: 62px; // 设计稿尺寸
    border-radius: 25px;
    corner-shape: superellipse(1.5);
    transition:
      transform 0.15s ease-out,
      box-shadow 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);
  }

  .avatar-badge {
    position: absolute;
    z-index: 1;
    right: -5px;
    bottom: -5px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background-color: var(--search-bg-color);
    border: 0.5px solid var(--search-border-color);
    box-shadow: var(--shadow-contact);
    color: var(--text-secondary-color);
    opacity: 0;
    transform: scale(0.6) rotate(-60deg);
    transition:
      opacity 0.15s ease,
      transform 0.3s cubic-bezier(0.17, 0.84, 0.44, 1);
    pointer-events: none;
  }

  h1 {
    padding-top: 2px;
    font-size: 36px; // 设计稿字体大小
    font-weight: 800; // 设计稿字重
    color: var(--text-primary-color); // Reverted to CSS variable
    margin: 0;
  }

  // 小一号、稍透明的强调色点，不做动画
  .greeting-dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 3px;
    border-radius: 50%;
    background-color: var(--accent-color);
    opacity: 0.85;
    vertical-align: baseline;
  }
}
</style>
