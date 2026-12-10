<template>
  <Teleport to="body">
    <Transition name="modal-fade" @enter="showModal">
      <!-- 原生 <dialog> 充当全屏遮罩：showModal() 自带焦点困在框内、背景不可操作 -->
      <dialog v-if="props.isOpen" class="modal-backdrop" tabindex="-1" @click.self="emit('close')"
        @cancel.prevent="emit('close')" @close="onNativeClose">
        <div class="modal-content">
          <slot></slot>
        </div>
      </dialog>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

const props = defineProps<{
  isOpen: boolean
}>()

const emit = defineEmits(['close'])

// 在 enter 钩子里打开：元素已插入并带上了过渡的起始样式。
// showModal() 会把焦点交给第一个输入框并显示焦点样式，原来打开时没有这个效果，
// 所以把焦点放回 dialog 本身（它没有焦点样式），需要聚焦的面板自己会去聚焦
const showModal = (el: Element) => {
  const dialog = el as HTMLDialogElement
  if (dialog.open) return
  dialog.showModal()
  dialog.focus({ preventScroll: true })
}

// 浏览器在极少数情况下会绕过 cancel 直接关闭 dialog，这时同步状态
const onNativeClose = () => {
  if (props.isOpen) emit('close')
}

// 按 Esc 键关闭模态框。阻止默认行为，让浏览器不直接关掉 dialog，离场动画照常播放
const handleKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && props.isOpen) {
    event.preventDefault()
    emit('close')
  }
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onUnmounted(() => window.removeEventListener('keydown', handleKeydown))
</script>

<style lang="scss" scoped>
@use '../styles/variables' as *;
@use '../styles/mixins' as *;

.modal-backdrop {
  // 去掉 <dialog> 的默认样式
  inset: auto;
  margin: 0;
  padding: 0;
  border: none;
  max-width: none;
  max-height: none;
  overflow: visible;
  color: inherit;
  outline: none;

  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background-color: var(--modal-backdrop-color);
  backdrop-filter: blur(4px);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 999;

  &::backdrop {
    background: transparent;
  }

  &:not([open]) {
    display: none;
  }
}

.modal-content {
  background-color: var(--modal-action-bg-color);
  border-radius: 40px;
  corner-shape: superellipse(1.5);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1), 0 16px 36px rgb(0, 0, 0, 0.12);
  width: 100%;
  max-width: 435px;
  max-height: 90vh;
  overflow-y: auto;
}

.modal-fade-enter-active {
  transition: all 0.3s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.modal-fade-leave-active {
  transition: all 0.1s cubic-bezier(0.9, 0.03, 0.69, 0.22);
}

.modal-fade-enter-active .modal-content {
  transition:
    transform 0.3s cubic-bezier(0.17, 0.84, 0.44, 1),
    opacity 0.3s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.modal-fade-leave-active .modal-content {
  transition:
    transform 0.1s cubic-bezier(0.9, 0.03, 0.69, 0.22),
    opacity 0.1s cubic-bezier(0.9, 0.03, 0.69, 0.22);
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  background-color: transparent;
  backdrop-filter: blur(0px);
}

.modal-fade-enter-from .modal-content {
  opacity: 0;
  transform: scale(1.2);
}

.modal-fade-leave-to .modal-content {
  opacity: 0.5;
  transform: scale(1.1);
}
</style>
