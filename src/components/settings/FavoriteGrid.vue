<script setup lang="ts">
import FluentIcon from '../FluentIcon.vue'
import { creditOf, type FavoriteWallpaper } from '../../model/wallpaper'

// 收藏的壁纸：一排小缩略图
defineProps<{ items: FavoriteWallpaper[]; thumbs: Record<string, string>; broken: Set<string> }>()
const emit = defineEmits<{ broken: [id: string]; remove: [fav: FavoriteWallpaper] }>()

const labelOf = (fav: FavoriteWallpaper) => {
  const info = creditOf(fav)
  return [info.place, info.title, info.credit].filter(Boolean).join('\n')
}
</script>

<template>
  <ul class="fav-grid" aria-label="收藏的壁纸">
    <li v-for="fav in items" :key="fav.id" class="fav-item" :title="labelOf(fav)">
      <img v-if="!broken.has(fav.id)" :src="thumbs[fav.id] || fav.remote" alt="" class="fav-thumb" loading="lazy"
        decoding="async" draggable="false" @error="emit('broken', fav.id)" />
      <span v-else class="fav-missing">{{ creditOf(fav).place }}</span>
      <button type="button" class="fav-remove" title="取消收藏" @click="emit('remove', fav)">
        <FluentIcon name="dismiss" :size="12" />
      </button>
    </li>
  </ul>
</template>

<style lang="scss" scoped>
// 收藏的壁纸：悬停出现取消收藏的叉
.fav-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 8px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.fav-item {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  corner-shape: superellipse(1.5);
  overflow: hidden;
  background: var(--settings-well-bg);

  &:hover .fav-remove,
  .fav-remove:focus-visible {
    opacity: 1;
  }
}

.fav-thumb {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fav-missing {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  padding: 0 8px;
  font-size: 11px;
  line-height: 1.3;
  text-align: center;
  color: var(--text-secondary-color);
}

.fav-remove {
  position: absolute;
  top: 4px;
  right: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0.5px solid var(--search-border-color);
  border-radius: 7px;
  corner-shape: superellipse(1.5);
  background-color: var(--context-menu-bg-color);
  backdrop-filter: blur(10px);
  color: var(--text-primary-color);
  opacity: 0;
  cursor: default;
  transition:
    opacity 0.12s ease,
    transform 0.08s ease;

  &:active {
    transform: scale(0.9);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }
}
</style>
