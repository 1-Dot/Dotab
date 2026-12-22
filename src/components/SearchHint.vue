<template>
  <div class="search-hint" :class="{ 'is-visible': visible, 'is-compact': compact }"
    :style="room !== null ? { maxWidth: room + 'px' } : undefined" aria-live="polite">
    <template v-if="smart?.kind === 'color'">
      <span class="hint-swatch" :style="{ '--swatch': smart.css }" aria-hidden="true"></span>
      <span v-for="(item, i) in smart.items" :key="item.format" class="hint-color-item"
        :class="{ 'is-selected': i === pick.color }" :title="'复制 ' + item.text" @mousedown.prevent
        @click="emit('copy', item.text)">{{ item.text }}</span>
      <span class="hint-item"><kbd>↵</kbd>复制</span>
    </template>
    <template v-else-if="smart?.kind === 'char'">
      <span v-for="(item, i) in smart.items" :key="item.label" class="hint-color-item"
        :class="{ 'is-selected': smart.explicit && i === pick.char, 'hint-char-glyph': item.label === '字符', 'hint-char-name': item.label === '名称' }"
        :title="'复制' + item.label + '：' + item.text" @mousedown.prevent
        @click="emit('copy', item.text, '已复制' + item.label + (item.label === '字符' ? '' : ' ' + clip40(item.text)))">{{ item.display }}</span>
      <span v-if="smart.pendingName" class="hint-zone-detail">…</span>
      <span class="hint-item"><kbd>{{ smart.explicit ? '↵' : 'Tab' }}</kbd>{{ smart.explicit ? '复制' : '复制码点' }}</span>
    </template>
    <template v-else-if="smart?.kind === 'media'">
      <CurvePreview v-if="smart.curve" :curve="smart.curve" />
      <span v-for="(item, i) in smart.items" :key="item.display" class="hint-color-item"
        :class="{ 'is-selected': i === pick.media }" :title="'复制 ' + item.text" @mousedown.prevent
        @click="emit('copy', item.text)">{{ item.display }}</span>
      <span class="hint-item"><kbd>↵</kbd>复制</span>
    </template>
    <template v-else-if="smart?.kind === 'json'">
      <span v-if="smart.result.ok" class="hint-zone">JSON <b>{{ smart.result.summary }}</b></span>
      <span v-else class="hint-zone">{{ smart.result.error }}</span>
      <template v-if="smart.result.ok">
        <span class="hint-item"><kbd>↵</kbd>复制格式化</span>
        <span class="hint-item"><kbd>Tab</kbd>复制压缩</span>
      </template>
    </template>
    <template v-else-if="smart?.kind === 'calc'">
      <span class="hint-calc">= {{ smart.value }}</span>
      <span class="hint-item"><kbd>↵</kbd>复制</span>
    </template>
    <template v-else-if="smart?.kind === 'convert'">
      <span class="hint-calc" :title="smart.source">{{ smart.text }}</span>
      <span v-if="smart.copy !== null" class="hint-item"><kbd>{{ smart.explicit ? '↵' : 'Tab' }}</kbd>复制</span>
    </template>
    <template v-else-if="smart?.kind === 'link'">
      <span class="hint-item"><kbd>↵</kbd>打开 {{ smart.short }}</span>
      <span v-if="!smart.onlyLink" class="hint-item"><kbd>⇧↵</kbd>搜索</span>
      <span class="hint-item"><kbd>Tab</kbd>二维码</span>
    </template>
    <template v-else-if="smart?.kind === 'zone'">
      <span class="hint-zone">{{ smart.glance.name }} <b>{{ smart.glance.time }}</b></span>
      <span class="hint-zone-detail">{{ [smart.glance.day, smart.glance.weekday].filter(Boolean).join(' ') }} · {{
        smart.glance.diff }}</span>
    </template>
    <template v-else>
      <span v-if="extraSite" class="hint-item"><kbd>Tab</kbd>同时在 {{ extraSite }} 中搜索</span>
      <span v-else-if="tabs" class="hint-item"><kbd>↵</kbd>打开 {{ tabs }} 个标签页</span>
      <span v-if="keyword" class="hint-item"><kbd>{{ keyword.key }}</kbd>在 {{ keyword.name }} 中搜索</span>
      <span v-else-if="site" class="hint-item"><kbd>Tab</kbd>在 {{ site }} 中搜索</span>
      <span v-if="opens" class="hint-item"><kbd>↵</kbd>打开</span>
      <span v-else-if="qr && !keyword && !site" class="hint-item"><kbd>Tab</kbd>二维码</span>
    </template>
  </div>
</template>

<script setup lang="ts">
// 输入框右边的提示：认出来的东西（颜色、算式、链接……）和现在能按的键。
// 加一种提示：search/smartHint.ts 里认出它、写明回车和 Tab 做什么，再在上面加一段怎么画
import CurvePreview from './CurvePreview.vue'
import { clip40, type Smart, type SmartSelection } from '../search/smartHint'

defineProps<{
  visible: boolean
  smart: Smart | null
  pick: SmartSelection // 颜色、字符、拍速和曲线选中第几种写法
  // 没有智能提示时，现在能按的键
  extraSite?: string // Tab 再加一个标签
  tabs: number // 回车开几个标签页，0 是不提示
  keyword: { name: string; key: string } | null
  site?: string // Tab 进这个站
  opens: boolean // 回车直接打开
  qr: boolean
  // 放不下时：先收起次要的，再限宽从左边截掉
  compact: boolean
  room: number | null
}>()

const emit = defineEmits<{ copy: [text: string, message?: string] }>()
</script>

<style lang="scss" scoped>
.search-hint {
  position: absolute;
  right: 112px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-secondary-color);
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s ease;

  &.is-visible {
    opacity: 1;
  }

  // 放不下时从左边截掉，右边的按键提示总留着
  justify-content: flex-end;
  overflow: clip;
  overflow-clip-margin: 4px;

  &.is-compact {
    .hint-color-item:not(.is-selected):not(.hint-char-glyph),
    .hint-zone-detail,
    :deep(.curve-graph) {
      display: none;
    }
  }

  > * {
    flex-shrink: 0;
  }

  .hint-item {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .hint-calc {
    font-size: 16px;
    font-weight: 600;
    color: var(--text-primary-color);
  }

  // 时区一瞥
  .hint-zone {
    font-size: 14px;
    color: var(--text-primary-color);

    b {
      font-size: 16px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      margin-left: 2px;
    }
  }

  .hint-zone-detail {
    margin-left: -4px;
  }

  // 颜色预览：色块 + 几种写法，选中的那种像按键一样有底
  .hint-swatch {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background:
      linear-gradient(var(--swatch), var(--swatch)),
      repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 8px 8px;
    box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.2);
    flex: none;
  }

  .hint-color-item {
    height: 24px;
    display: inline-flex;
    align-items: center;
    padding: 0 8px;
    margin: 0 -4px;
    border-radius: 8px;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary-color);
    transition:
      background-color 0.15s ease,
      color 0.15s ease;

    &.is-selected {
      color: var(--text-primary-color);
      background: var(--search-suggestion-hover-bg-color);
      box-shadow: inset 0 0 0 0.5px var(--search-border-color);
    }
  }

  .hint-char-glyph {
    font-size: 15px;
    color: var(--text-primary-color);
  }

  .hint-char-name {
    max-width: 220px;
    display: inline-block;
    line-height: 24px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &.is-visible .hint-color-item {
    pointer-events: auto;

    &:hover {
      color: var(--text-primary-color);
    }
  }

  kbd {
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
}
</style>
