<template>
  <div class="sync">
    <label class="check-row">
      <input type="checkbox" :checked="syncEnabled" :disabled="!syncAvailable || busy" @change="toggle" />
      <span>在电脑之间同步</span>
    </label>
    <p class="sync-note">
      快捷方式和设置会同步到登录同一 Google 账号、开着 Chrome 同步的电脑。上传的头像、背景图和图标只留在这台电脑上。
    </p>
    <p v-if="!syncAvailable" class="sync-status">只有作为扩展安装后才能同步。</p>
    <p v-else-if="syncEnabled && syncError" class="sync-status is-error">{{ syncError }}</p>
    <p v-else-if="syncEnabled && syncLastAt" class="sync-status">上次同步：{{ lastText }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { syncAvailable, syncControls, syncEnabled, syncError, syncLastAt } from '../../composables/useSync'

const busy = ref(false)

const toggle = async (event: Event) => {
  const on = (event.target as HTMLInputElement).checked
  if (!on) {
    syncControls.disable?.()
    return
  }
  busy.value = true
  try {
    await syncControls.enable?.()
  } finally {
    busy.value = false
  }
}

const lastText = computed(() => {
  if (!syncLastAt.value) return ''
  const date = new Date(syncLastAt.value)
  const sameDay = date.toDateString() === new Date().toDateString()
  return sameDay
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
})
</script>

<style lang="scss" scoped>
.check-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--text-primary-color);

  input {
    width: 16px;
    height: 16px;
    margin: 0;
    accent-color: var(--accent-color);
  }
}

.sync-note {
  margin: 8px 0 0 24px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-secondary-color);
}

.sync-status {
  margin: 6px 0 0 24px;
  font-size: 12.5px;
  color: var(--text-secondary-color);

  &.is-error {
    color: var(--danger-color, #c42b1c);
  }
}
</style>
