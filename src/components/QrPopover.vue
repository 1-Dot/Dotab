<template>
  <!-- 挂到 body 上：页面容器会裁掉超出的部分 -->
  <Teleport to="body">
  <div class="qr-popover" role="dialog" aria-label="二维码" :style="position">
    <div class="qr-code">
      <svg :viewBox="`-2 -2 ${size + 4} ${size + 4}`" shape-rendering="crispEdges" aria-hidden="true">
        <rect x="-2" y="-2" :width="size + 4" :height="size + 4" fill="#fff" />
        <path :d="path" fill="#111" />
      </svg>
    </div>
    <div class="qr-text">
      <span class="qr-title">用手机扫码打开</span>
      <span class="qr-link no-autospace" :title="href">{{ short }}</span>
      <span class="qr-hint"><kbd>Esc</kbd>关闭</span>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { qrMatrix, qrPath } from '../utils/qr'
import { shortLink } from '../utils/linkText'

const props = defineProps<{ href: string; anchor: HTMLElement | null }>()

// 放在搜索框正下方
const position = ref<Record<string, string>>({})
const place = () => {
  const rect = props.anchor?.getBoundingClientRect()
  if (!rect) return
  position.value = { top: `${rect.bottom + 10}px`, left: `${rect.left + rect.width / 2}px` }
}
onMounted(() => {
  place()
  window.addEventListener('resize', place)
  window.addEventListener('scroll', place, true)
})
onUnmounted(() => {
  window.removeEventListener('resize', place)
  window.removeEventListener('scroll', place, true)
})

const matrix = computed(() => qrMatrix(props.href))
const size = computed(() => matrix.value.length)
const path = computed(() => qrPath(matrix.value))
const short = computed(() => shortLink(props.href, 40))
</script>

<style lang="scss" scoped>
@use '@/styles/variables' as *;

// 和右键菜单同一种材质
.qr-popover {
  position: fixed;
  transform: translateX(-50%);
  z-index: 900;
  animation: qr-in 0.22s cubic-bezier(0.17, 0.84, 0.44, 1);
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px 22px 14px 14px;
  background-color: var(--context-menu-bg-color);
  border: 0.5px solid var(--search-border-color);
  border-radius: 24px;
  corner-shape: superellipse(1.5);
  box-shadow: var(--shadow-flyout);
  backdrop-filter: blur(10px);
  white-space: nowrap;
}

@keyframes qr-in {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(-6px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .qr-popover {
    animation: none;
  }
}

.qr-code {
  width: 148px;
  height: 148px;
  border-radius: 14px;
  corner-shape: superellipse(1.5);
  overflow: hidden;
  flex-shrink: 0;

  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
}

.qr-text {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.qr-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary-color);
}

.qr-link {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  color: var(--text-secondary-color);
}

.qr-hint kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 6px;
  border: 0.5px solid var(--search-border-color);
  background: var(--search-suggestion-hover-bg-color);
  font-family: var(--font-primary);
  font-size: 11px;
  font-weight: 600;
  color: var(--text-primary-color);
}

.qr-hint {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 6px;
  font-size: 12.5px;
  color: var(--text-secondary-color);
}
</style>
