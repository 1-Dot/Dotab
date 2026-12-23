<template>
  <Transition name="wp-credit" appear>
    <div v-if="view" class="wp-credit"
      :class="{ 'is-favorite': view.favorite, 'is-raw': !settingsStore.backgroundOverlay, 'can-flip': canFlip }" role="group"
      aria-label="壁纸信息">
      <!-- 平时只有右下角一行地点；鼠标移上去（或键盘移进来）才铺开底板，上面多一行标题和出处，左边出两个按钮 -->
      <div class="wp-credit-actions">
        <div class="wp-credit-actions-inner">
          <!-- 翻到头的那边变淡，不用 disabled：焦点还留着，键盘翻到头时不会突然收起来 -->
          <template v-if="canFlip">
            <button type="button" class="wp-credit-btn" :aria-disabled="!flipTargets.older"
              :title="flipTargets.older ? '上一张壁纸' : '再早的没有留着'" @click="onFlip('older')">
              <FluentIcon name="chevron_left" :size="16" />
            </button>
            <button type="button" class="wp-credit-btn wp-credit-newer" :aria-disabled="!flipTargets.newer"
              :title="flipTargets.newer ? '下一张壁纸' : '已经是最新的一张'" @click="onFlip('newer')">
              <FluentIcon name="chevron_right" :size="16" />
            </button>
          </template>
          <button type="button" class="wp-credit-btn" :class="{ 'is-on': view.favorite }" :aria-pressed="view.favorite"
            :title="view.favorite ? '取消收藏' : '收藏这张壁纸'" @click="onToggle">
            <FluentIcon name="heart" :size="16" :filled="view.favorite" />
          </button>
          <a v-if="view.link" class="wp-credit-btn" :href="view.link" target="_blank" rel="noopener noreferrer"
            title="了解这张图" draggable="false">
            <FluentIcon name="open" :size="16" />
          </a>
          <!-- 这张没有网页、翻到别的有：空着它的位置，两个翻页按钮不挪 -->
          <span v-else-if="room.link" class="wp-credit-btn wp-credit-gap" aria-hidden="true" />
        </div>
      </div>
      <div class="wp-credit-text">
        <Transition name="wp-credit-swap" mode="out-in">
          <div :key="view.id" class="wp-credit-info">
            <div v-if="view.title || view.credit || room.lines" class="wp-credit-more">
              <div class="wp-credit-more-inner">
                <div class="wp-credit-lines" :style="{ minHeight: `${room.lines * 18}px` }">
                  <span v-if="view.title" class="wp-credit-title">{{ view.title }}</span>
                  <span v-if="view.credit" class="wp-credit-by">{{ view.credit }}</span>
                </div>
              </div>
            </div>
            <div class="wp-credit-place">
              <FluentIcon v-if="view.favorite" name="heart" :size="12" filled class="wp-credit-mark" />
              <span class="wp-credit-place-text">{{ view.place }}</span>
            </div>
          </div>
        </Transition>
        <!-- 只占宽度、看不见：把能翻到的几张的文字都排一遍，底板按最长的铺开，翻的时候按钮不会跟着文字长短左右跑 -->
        <div v-if="canFlip" class="wp-credit-room" aria-hidden="true">
          <span v-for="(text, i) in room.texts" :key="i" :class="{ 'is-place': text.place }">{{ text.value }}</span>
        </div>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import FluentIcon from './FluentIcon.vue'
import { useSettingsStore } from '../stores/settings'
import { useIsDark } from '../composables/useTheme'
import { isOnlineBackground } from '../model/settings'
import { creditOf } from '../model/wallpaper'
import { flipTargets, flipWallpaper, recentWallpapers, shownWallpaper } from '../wallpaper/page'
import { favoriteIds, loadFavorites, toggleFavorite } from '../wallpaper/favorites'

// 在线壁纸（必应、聚焦）的地点和出处，放在右下角，不抢画面。展开时能往回翻最近显示过的几张
const settingsStore = useSettingsStore()
const isDark = useIsDark()
loadFavorites()

// --- 往回翻 ---
const flipping = ref(false)
const canFlip = computed(() => !!(flipTargets.value.older || flipTargets.value.newer))
const onFlip = (to: 'older' | 'newer') => {
  if (!flipTargets.value[to]) return
  flipping.value = true
  void flipWallpaper(to)
}

// 能翻到的几张里，文字最多占多大地方：几行、哪些字、有没有带网页的
const room = computed(() => {
  if (!canFlip.value) return { lines: 0, texts: [], link: false }
  const all = recentWallpapers.value.map(creditOf)
  return {
    lines: Math.max(...all.map((c) => Number(!!c.title) + Number(!!c.credit))),
    texts: all
      .flatMap((c) => [
        { value: c.title, place: false },
        { value: c.credit, place: false },
        { value: c.place, place: true },
      ])
      .filter((t) => t.value),
    link: recentWallpapers.value.some((e) => e.link),
  }
})

const view = computed(() => {
  const shown = shownWallpaper.value
  if (!shown || !settingsStore.wallpaperCredit) return null
  const bg = isDark.value ? settingsStore.backgroundDark : settingsStore.backgroundLight
  if (!isOnlineBackground(bg)) return null
  const info = creditOf(shown.entry)
  // 什么都没写的图平时不显示这一块；正翻着时留着，不然按钮没了翻不回来
  if (!info.place && !info.credit && !flipping.value) return null
  return {
    id: shown.entry.id,
    ...info,
    place: info.place || (info.credit ? '' : '没有写地点'),
    link: shown.entry.link,
    favorite: favoriteIds.value.has(shown.entry.id),
  }
})

const onToggle = () => {
  const shown = shownWallpaper.value
  if (shown) void toggleFavorite(shown.entry, shown.src)
}
</script>

<style lang="scss" scoped>
// 平时：一行小字，没有底板。展开：和右键菜单同一种材质的底板淡入，地点那一行不动，
// 标题和出处从上面长出来，按钮从左边长出来（贴着右下角，往左上展开）
$ease: cubic-bezier(0.2, 0, 0, 1);

.wp-credit {
  position: fixed;
  right: 16px;
  bottom: 14px;
  z-index: 5;
  display: grid;
  grid-template-columns: 0fr auto;
  align-items: end;
  max-width: min(440px, calc(100vw - 32px));
  padding: 6px 10px 6px 8px;
  color: var(--text-secondary-color);
  font-family: var(--font-primary);
  user-select: none;
  transition: grid-template-columns 0.2s $ease;

  // 底板：单独一层，只改透明度，文字不跟着动
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border: 0.5px solid var(--search-border-color);
    border-radius: 14px;
    corner-shape: superellipse(1.5);
    background-color: var(--context-menu-bg-color);
    backdrop-filter: blur(10px);
    box-shadow: var(--shadow-flyout);
    opacity: 0;
    transition: opacity 0.15s $ease;
  }

  // 键盘移进来时也展开；鼠标点过按钮后焦点还留着，那时不算（不然移开了还开着）
  &:hover,
  &:has(:focus-visible) {
    grid-template-columns: 1fr auto;

    &::before {
      opacity: 1;
    }

    .wp-credit-more {
      grid-template-rows: 1fr;
    }

    .wp-credit-room {
      width: max-content;
    }

    .wp-credit-more-inner,
    .wp-credit-actions-inner {
      opacity: 1;
    }

    .wp-credit-place {
      color: var(--text-primary-color);
      text-shadow: none;
    }
  }
}

// 多了两个翻页按钮：放宽一点，给文字留的还和原来一样多（左右内边距 18，四个按钮连间距 148）
.can-flip {
  --credit-max: min(514px, calc(100vw - 32px));
  max-width: var(--credit-max);

  .wp-credit-text {
    max-width: calc(var(--credit-max) - 166px);
  }
}

.wp-credit-actions {
  align-self: center;
  min-width: 0;
  overflow: hidden;
}

.wp-credit-actions-inner {
  display: flex;
  gap: 2px;
  padding-right: 8px;
  opacity: 0;
  transition: opacity 0.15s $ease;
}

.wp-credit-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  border-radius: 10px;
  corner-shape: superellipse(1.5);
  background: none;
  color: var(--text-primary-color);
  cursor: default;
  transition:
    background-color 0.08s ease,
    transform 0.08s ease;

  &:hover,
  &:focus-visible {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    transform: scale(0.92);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }

  &.is-on {
    color: var(--accent-color);
  }

  // 翻到头了
  &[aria-disabled='true'] {
    transform: none;

    &:not(:focus-visible) {
      background: none;
    }

    :deep(.fluent-icon) {
      opacity: 0.35;
    }
  }
}

.wp-credit-newer {
  margin-right: 6px;
}

.wp-credit-gap {
  visibility: hidden;
}

.wp-credit-text,
.wp-credit-info,
.wp-credit-lines {
  min-width: 0;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  text-align: right;
}

// 行数少的靠下，和地点挨着
.wp-credit-lines {
  justify-content: flex-end;
}

.wp-credit-room {
  // 宽度从 0 过渡到文字的宽度
  interpolate-size: allow-keywords;
  width: 0;
  max-width: 100%;
  height: 0;
  overflow: hidden;
  visibility: hidden;
  font-size: 12px;
  white-space: nowrap;
  transition: width 0.2s $ease;

  span {
    display: block;
  }

  // 收藏过的前面多一个心形
  .is-place {
    padding-left: 17px;
    font-weight: 600;
  }
}

// 标题和出处：用 0fr → 1fr 的行高长出来
.wp-credit-more {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.2s $ease;
}

.wp-credit-more-inner {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  padding-bottom: 1px;
  font-size: 12px;
  line-height: 1.5;
  opacity: 0;
  // 出处可以选中复制
  user-select: text;
  transition: opacity 0.15s $ease;
}

.wp-credit-title {
  color: var(--text-primary-color);
}

.wp-credit-title,
.wp-credit-by {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wp-credit-place {
  display: flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  font-size: 12px;
  font-weight: 600;
  line-height: 20px;
  user-select: text;
  transition: color 0.15s $ease;
}

// 柔化背景图关掉时，图上没有提亮的那层，靠一圈很淡的底色光晕把字托出来
.is-raw .wp-credit-place {
  text-shadow: 0 0 12px color-mix(in srgb, var(--bg-color) 60%, transparent);
}

.wp-credit-place-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wp-credit-mark {
  flex-shrink: 0;
  color: var(--accent-color);
}

// 出现：等页面入场差不多了再淡入；换图时旧的先走
.wp-credit-enter-active {
  transition: opacity 0.4s $ease 0.25s;
}

.wp-credit-leave-active {
  transition: opacity 0.12s ease;
}

.wp-credit-enter-from,
.wp-credit-leave-to {
  opacity: 0;
}

// 换图时只换文字，这一块不动，连着点翻页时按钮一直在鼠标底下
.wp-credit-swap-enter-active {
  transition: opacity 0.2s $ease;
}

.wp-credit-swap-leave-active {
  transition: opacity 0.1s ease;
}

.wp-credit-swap-enter-from,
.wp-credit-swap-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .wp-credit,
  .wp-credit::before,
  .wp-credit-more,
  .wp-credit-more-inner,
  .wp-credit-room,
  .wp-credit-actions-inner,
  .wp-credit-swap-enter-active,
  .wp-credit-swap-leave-active {
    transition: none;
  }
}
</style>
