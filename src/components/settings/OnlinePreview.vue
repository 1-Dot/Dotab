<script setup lang="ts">
import { computed } from 'vue'
import FluentIcon from '../FluentIcon.vue'
import { creditOf } from '../../model/wallpaper'
import { favoriteIds, toggleFavorite } from '../../wallpaper/favorites'
import { askWallpaper, canRotate, liveWallpaper, shownWallpaper } from '../../wallpaper/page'

// 在线壁纸：这一页正在显示的那张，下面是标题、出处和几个按钮
const props = defineProps<{ source: 'bing' | 'spotlight'; favoritesOnly: boolean }>()

const preview = computed(() => {
  const shown = shownWallpaper.value
  const live = liveWallpaper.value
  if (!shown || !live) return null
  // 轮换来的那张要和选的来源对得上（选聚焦时，拿不到图用的必应替补也算；轮换收藏时哪个来源的都算）。
  // 在右下角往回翻时显示的可能是以前别的来源的，不看它
  const matches = live.favorite
    ? props.favoritesOnly
    : props.source === 'bing'
      ? live.source === 'bing' && !live.fallback
      : live.source === 'spotlight' || live.fallback
  return matches ? { src: shown.src, ...shown.entry, rotates: canRotate(live) } : null
})

// 预览下面的两行：标题（没有就用地点），再一行地点和出处
const credit = computed(() => {
  if (!preview.value) return { head: '', sub: '' }
  const info = creditOf(preview.value)
  return { head: info.title || info.place, sub: [info.title ? info.place : '', info.credit].filter(Boolean).join(' · ') }
})

const isFavorite = computed(() => !!preview.value && favoriteIds.value.has(preview.value.id))
const toggle = () => {
  const shown = shownWallpaper.value
  if (shown) void toggleFavorite(shown.entry, shown.src)
}
</script>

<template>
  <div class="bg-online-card">
    <img v-if="preview" :src="preview.src" alt="" class="bg-online-preview" draggable="false" />
    <div v-else class="bg-online-preview is-loading">正在取图…</div>
    <div v-if="preview" class="bg-online-info">
      <span class="bg-online-text">
        <span v-if="credit.head" class="bg-online-title">{{ credit.head }}</span>
        <span v-if="credit.sub" class="bg-online-copyright">{{ credit.sub }}</span>
      </span>
      <button type="button" class="btn btn--secondary btn--row bg-online-fav" :class="{ 'is-on': isFavorite }"
        :aria-pressed="isFavorite" :title="isFavorite ? '取消收藏' : '收藏这张壁纸'" @click="toggle">
        <FluentIcon name="heart" :size="16" :filled="isFavorite" />
      </button>
      <a v-if="preview.link" :href="preview.link" target="_blank" rel="noopener noreferrer"
        class="btn btn--secondary btn--row">了解这张图</a>
      <button v-if="preview.rotates" type="button" class="btn btn--secondary btn--row"
        @click="askWallpaper('next')">换一张</button>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/mixins' as *;

@include row-button;

.bg-online-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 2px;
}

.bg-online-preview {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 10px;
  corner-shape: superellipse(1.5);
  object-fit: cover;

  &.is-loading {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    color: var(--text-secondary-color);
    background: var(--settings-well-bg);
  }
}

.bg-online-info {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 12.5px;
  line-height: 1.5;
}

.bg-online-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.bg-online-title {
  color: var(--text-primary-color);
  font-weight: 600;
}

.bg-online-copyright {
  color: var(--text-secondary-color);
}

// 收藏按钮：只有一个心形
.bg-online-fav {
  width: 32px;
  padding: 0;
  justify-content: center;

  &.is-on {
    color: var(--accent-color);
  }
}
</style>
