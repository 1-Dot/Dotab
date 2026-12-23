<template>
  <!-- 原地改字：盖在原来的文字上，字体、字号都跟着外面。点它、按键都留在里面，不会带动底下的图标 -->
  <input ref="input" class="inline-edit" type="text" :aria-label="label" autocomplete="off" spellcheck="false"
    @keydown.stop="onKeydown" @blur="finish(true)" @pointerdown.stop @mousedown.stop @click.stop.prevent
    @auxclick.stop.prevent @dblclick.stop @contextmenu.stop />
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

const props = defineProps<{
  value: string
  label: string
  // 一开始全选（改名字），不然光标放在最后
  selectAll?: boolean
}>()

// 改好了给去掉首尾空格的新文字；按 Esc、或者一个字没动时是 null
const emit = defineEmits<{ done: [text: string | null] }>()

const input = ref<HTMLInputElement | null>(null)
// 收起时输入框还会再失一次焦点，只算第一次
let finished = false

const finish = (save: boolean) => {
  if (finished) return
  finished = true
  const text = input.value?.value.trim() ?? ''
  emit('done', save && text !== props.value.trim() ? text : null)
}

const onKeydown = (event: KeyboardEvent) => {
  // 输入法正在选字：这时的回车和 Esc 是给输入法的
  if (event.isComposing || event.keyCode === 229) return
  if (event.key !== 'Enter' && event.key !== 'Escape') return
  event.preventDefault()
  finish(event.key === 'Enter')
}

onMounted(() => {
  const el = input.value
  if (!el) return
  // 只在开始时填一次：改到一半时外面的值变了，不把正在打的字冲掉
  el.value = props.value
  el.focus({ preventScroll: true })
  if (props.selectAll) el.select()
  else el.setSelectionRange(el.value.length, el.value.length)
})
</script>

<style lang="scss" scoped>
.inline-edit {
  box-sizing: border-box;
  margin: 0;
  border: 0;
  outline: none;
  font: inherit;
  letter-spacing: inherit;
  text-autospace: inherit;
  color: inherit;
  caret-color: var(--accent-color);
}
</style>
