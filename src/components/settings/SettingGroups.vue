<script setup lang="ts">
import { computed } from 'vue'
import SettingCard from './SettingCard.vue'
import { isShown, type SettingGroup } from '../../settings/types'

// 一栏里的几组设置；一项都没有的组不显示
const props = defineProps<{ groups: SettingGroup[] }>()

const shown = computed(() =>
  props.groups
    .map((group) => ({ title: group.title, items: group.items.filter(isShown) }))
    .filter((group) => group.items.length > 0),
)
</script>

<template>
  <div v-for="group in shown" :key="group.title ?? ''" class="sgroup">
    <h4 v-if="group.title" class="sgroup-title">{{ group.title }}</h4>
    <div class="sgroup-body">
      <SettingCard v-for="item in group.items" :key="item.id" :item="item" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.sgroup {
  margin-bottom: 24px;
}

.sgroup-title {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary-color);
}
</style>
