<template>
  <Teleport to="body">
    <Transition :css="false" @enter="motion.enter" @leave="motion.leave" @enter-cancelled="motion.enterCancelled"
      @after-leave="onAfterLeave">
      <!-- 原生 <dialog> 充当遮罩：showModal() 把焦点困在侧栏里，背后的页面不能操作 -->
      <dialog v-if="uiStore.isSettingsModalOpen" class="settings-layer" :class="{ 'is-aside': motion.aside.value }"
        aria-label="设置" @click.self="close()" @cancel.prevent="close()" @close="onNativeClose">
        <div class="pane">
          <div class="pside">
            <h2>设置</h2>
            <SettingsSearch v-model="query" @enter="focusFirst" />
            <SettingsNav ref="navRef" :pages="pages" :current="pageId" :searching="searching" @pick="pickPage" />
          </div>

          <div class="pmain">
            <button type="button" class="pane-close" aria-label="关闭设置" @click="close()"><FluentIcon name="dismiss" :size="16" /></button>
            <div ref="contentRef" class="pcont" @input.capture="onControlEvent" @change="onControlEvent"
              @focusout="onControlEvent">
              <Transition name="section" mode="out-in" @enter="settle">
                <section v-if="searching" key="results">
                  <h3>搜索结果</h3>
                  <SettingGroups :groups="results" />
                  <p v-if="!results.length" class="none-found" role="status">没有找到“{{ query.trim() }}”</p>
                </section>
                <section v-else :key="page.id">
                  <h3>{{ page.label }}</h3>
                  <AboutSection v-if="page.id === 'about'" />
                  <SettingGroups v-else :groups="page.groups" />
                </section>
              </Transition>
            </div>
          </div>
        </div>
      </dialog>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
// 设置面板的外壳：打开关闭、分区、整个撤销。有哪些设置见 settings/list.ts，怎么存见 settings/useSettingsForm.ts
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import FluentIcon from '../components/FluentIcon.vue'
import AboutSection from '../components/settings/AboutSection.vue'
import SettingGroups from '../components/settings/SettingGroups.vue'
import SettingsNav from '../components/settings/SettingsNav.vue'
import SettingsSearch from '../components/settings/SettingsSearch.vue'
import { createHistory } from '../settings/history'
import { useSettingsList } from '../settings/list'
import { searchSettings } from '../settings/search'
import type { SettingPage } from '../settings/types'
import { usePaneMotion } from '../settings/usePaneMotion'
import { usePaneReveal } from '../settings/usePaneReveal'
import { useFormHistory } from '../settings/useFormHistory'
import { useSettingsForm } from '../settings/useSettingsForm'
import { isMac } from '../composables/useModifierHint'
import { useSettingsStore, DEFAULT_GREETING, type SettingsState } from '../stores/settings'
import { useToastStore } from '../stores/toast'
import { useUiStore } from '../stores/ui'

const uiStore = useUiStore()
const settingsStore = useSettingsStore()
const toastStore = useToastStore()

const history = createHistory()
const { form, fill, save } = useSettingsForm(() => steps.restart())
const { pages, refresh, unfinished } = useSettingsList(form, history, { save, close: () => close({ silent: true }) })
const steps = useFormHistory(form, pages, history, unfinished)

const navRef = ref<InstanceType<typeof SettingsNav> | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const pageId = ref<SettingPage['id']>('me')
const page = computed(() => pages.find((p) => p.id === pageId.value)!)

// --- 查找：左边打字，右边就换成找到的那几项 ---
const query = ref('')
const searching = computed(() => !!query.value.trim())
const { reveal, point, settle } = usePaneReveal({ pages, pageId, query, content: contentRef })
const results = computed(() => searchSettings(pages, query.value, reveal))
watch([pageId, query], () => {
  if (contentRef.value) contentRef.value.scrollTop = 0
})
const pickPage = (id: SettingPage['id']) => {
  query.value = ''
  pageId.value = id
}
const focusFirst = () =>
  contentRef.value?.querySelector<HTMLElement>('section :is(button, input, a[href]):not(:disabled)')?.focus()

const motion = usePaneMotion({
  isOpen: () => uiStore.isSettingsModalOpen,
  onShown: () => navRef.value?.ready(),
})

// --- 打开和关闭 ---
let returnFocus: HTMLElement | null = null
// 打开时的样子，关掉时可以在通知里整个撤销回来
let before: SettingsState | null = null

watch(
  () => uiStore.isSettingsModalOpen,
  (open) => {
    if (!open) return
    returnFocus = document.activeElement as HTMLElement | null
    before = JSON.parse(JSON.stringify(settingsStore.$state))
    pageId.value = 'me'
    query.value = ''
    motion.measure()
    fill()
    refresh()
  },
)

const onAfterLeave = () => {
  returnFocus?.focus?.({ preventScroll: true })
  returnFocus = null
}

const close = async (options: { silent?: boolean } = {}) => {
  if (!uiStore.isSettingsModalOpen) return
  uiStore.closeSettingsModal()
  await save()
  if (!form.greeting.trim() && settingsStore.greetingMessage !== DEFAULT_GREETING) {
    await settingsStore.applySettings({ greetingMessage: DEFAULT_GREETING })
  }
  const previous = before
  before = null
  if (options.silent || !previous) return
  if (JSON.stringify(previous) === JSON.stringify(settingsStore.$state)) return
  toastStore.show('设置已更新', {
    actionLabel: '撤销',
    duration: 8000,
    action: () => void settingsStore.applySettings(previous),
  })
}

// --- 一步步撤销：Ctrl+Z（Mac 上 ⌘Z）撤，加 Shift 或 Ctrl+Y 重做 ---
// 从打开设置开始记，关掉就清空；同步、导入导出这类不算。光标在输入框里时归输入框自己
const BUTTON_LIKE = new Set(['checkbox', 'radio', 'range', 'color', 'file', 'button'])
const isTyping = (el: Element | null) =>
  (el instanceof HTMLInputElement && !BUTTON_LIKE.has(el.type)) || el instanceof HTMLTextAreaElement

const onUndoKey = (event: KeyboardEvent) => {
  if (event.altKey || event.isComposing || !(isMac ? event.metaKey : event.ctrlKey)) return
  const key = event.key.toLowerCase()
  const back = key === 'z' && !event.shiftKey
  if (!back && !(key === 'z' || (key === 'y' && !isMac && !event.shiftKey))) return
  if (isTyping(document.activeElement)) return
  event.preventDefault()
  const step = back ? history.undo() : history.redo()
  if (!step) return
  toastStore.show(`${back ? '已撤销' : '已重做'}“${step.label}”`, { duration: 2500 })
  // 等撤回来的那一项画出来，再带过去
  void nextTick(() => point(step.id))
}

// 拖滑块、开着取色窗、打字时会连着发 input，到松手、关窗、离开才发 change：中间都算一步
const onControlEvent = (event: Event) => {
  const el = event.target
  if (el instanceof HTMLInputElement && el.type !== 'checkbox') steps.hold(event.type === 'input')
}

// 浏览器在极少数情况下会绕过 cancel 直接关闭 dialog，这时同步状态
const onNativeClose = () => {
  if (uiStore.isSettingsModalOpen) void close()
}

const onKeydown = (event: KeyboardEvent) => {
  // 输入法选字时的 Esc 归输入法
  if (event.key === 'Escape' && !event.isComposing && uiStore.isSettingsModalOpen) {
    event.preventDefault()
    void close()
  } else if (uiStore.isSettingsModalOpen) onUndoKey(event)
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<style lang="scss" scoped>
.settings-layer {
  // 去掉 <dialog> 的默认样式
  inset: 0;
  margin: 0;
  padding: 0;
  border: none;
  width: 100vw;
  height: 100vh;
  max-width: none;
  max-height: none;
  overflow: hidden;
  color: inherit;
  outline: none;
  position: fixed;
  z-index: 999;
  background-color: var(--modal-backdrop-color);

  &.is-aside {
    background-color: transparent;
  }

  &::backdrop {
    background: transparent;
  }

  &:not([open]) {
    display: none;
  }
}

.pane {
  position: absolute;
  top: 12px;
  right: 12px;
  bottom: 12px;
  width: min(660px, calc(100vw - 24px));
  display: grid;
  grid-template-columns: 188px minmax(0, 1fr);
  background-color: var(--modal-action-bg-color);
  border-radius: 40px;
  corner-shape: superellipse(1.5);
  box-shadow: var(--shadow-dialog);
  overflow: hidden;
}

.pside {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 27px 10px 18px 12px;

  h2 {
    margin: 0;
    padding: 0 0 16px 14px;
    font-size: 22px;
    font-weight: 600;
    color: var(--text-primary-color);
  }
}

.pmain {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background-color: var(--modal-bg-color);
  border-radius: 40px 0 0 40px;
  corner-shape: superellipse(1.5);
  outline: 1px solid var(--modal-body-border-color);
  user-select: text;
}

.pane-close {
  position: absolute;
  top: 20px;
  right: 16px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 50%;
  background: none;
  color: var(--text-secondary-color);
  cursor: default;
  transition:
    background-color 0.15s ease,
    transform 0.08s ease;

  &:hover {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    transform: scale(0.92);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
  }
}

.pcont {
  // 设置项卡片（SettingRow、关于页）共用的底色：不画描边，只靠比面板深一点（深色下亮一点）的底分出来
  --settings-card-bg: color-mix(in srgb, var(--text-primary-color) 5%, var(--modal-bg-color));
  --settings-card-hover-bg: color-mix(in srgb, var(--text-primary-color) 8%, var(--modal-bg-color));
  --settings-card-press-bg: color-mix(in srgb, var(--text-primary-color) 3.5%, var(--modal-bg-color));
  // 卡片里放图的空位、正在取图的底：比卡片再深（亮）一档
  --settings-well-bg: color-mix(in srgb, var(--text-primary-color) 10%, var(--modal-bg-color));
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 27px;

  h3 {
    margin: 0 44px 24px 0;
    font-size: 22px;
    font-weight: 600;
    color: var(--text-primary-color);
  }
}

.none-found {
  margin: 0;
  font-size: 14px;
  color: var(--text-secondary-color);
}

.section-enter-active {
  transition:
    opacity 0.28s cubic-bezier(0.17, 0.84, 0.44, 1),
    transform 0.28s cubic-bezier(0.17, 0.84, 0.44, 1);
}

.section-leave-active {
  transition: opacity 0.08s ease;
}

.section-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.section-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .section-enter-active {
    transition: none;
  }
}

@media (max-width: 620px) {
  .pane {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .pside {
    padding-bottom: 10px;
  }

  .pmain {
    border-radius: 40px 40px 0 0;
  }
}
</style>

<style lang="scss">
// 宽屏时页面往左让开半个侧栏，改动不被挡住
#app {
  transition: transform 0.42s cubic-bezier(0.17, 0.84, 0.44, 1);
}

// 页面往右让开时会伸出窗口右边，浏览器就给整页加一条水平滚动条（往左让时伸出去的部分不算可滚动区域，以前没这个问题）。
// body 横向裁掉伸出去的部分，裁剪不产生滚动区域，打开、打开中、关闭全程都不会出现滚动条
html {
  overflow-x: hidden;
}

body {
  overflow-x: clip;
}

html.settings-aside #app {
  transform: translateX(calc((min(660px, 100vw - 24px) / 2 + 6px) * -1));
}

@media (prefers-reduced-motion: reduce) {
  #app {
    transition: none;
  }
}
</style>
