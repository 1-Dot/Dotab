<script setup lang="ts">
import { computed } from 'vue'
import { subLinkIconUrl } from '../data/subLinkIcons'

// 子页面图标：官方 20px Color 图标，保留原色。文件单独打包，显示时才加载
const props = defineProps<{ name: string }>()
const style = computed(() => ({ '--icon': `url("${subLinkIconUrl(props.name) ?? subLinkIconUrl('link')}")` }))
</script>

<template>
  <span class="sub-link-icon" :style="style" aria-hidden="true" />
</template>

<style scoped>
.sub-link-icon {
  flex: none;
  display: inline-block;
  width: 20px;
  height: 20px;
  vertical-align: middle;
  background: var(--icon) center / 20px 20px no-repeat;
}
</style>
