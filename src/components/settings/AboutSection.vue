<template>
  <div class="about">
    <div class="about-head">
      <img src="/images/icon128.png" alt="" class="about-logo" draggable="false" />
      <div class="about-title">
        <span class="about-name">Micatab</span>
        <span class="about-version">版本 {{ version }}</span>
      </div>
    </div>

    <a class="about-link" data-setting="source" :href="REPO_URL" target="_blank" rel="noopener">
      <FluentIcon name="link" :size="20" />
      <span>源代码</span>
      <span class="about-link-note no-autospace">github.com/1-Dot/Micatab</span>
    </a>
    <a class="about-link" data-setting="controls" href="controls.html" target="_blank" rel="noopener">
      <FluentIcon name="textbox" :size="20" />
      <span>控件样张</span>
      <span class="about-link-note">每种控件的每种状态，深浅色并排</span>
    </a>

    <span class="about-label" data-setting="changelog">更新记录</span>
    <div class="changelog">
      <div v-for="(entry, index) in CHANGELOG" :key="entry.version" class="change">
        <button type="button" class="change-head" :aria-expanded="openIndex === index"
          @click="openIndex = openIndex === index ? -1 : index">
          <span class="change-version">{{ entry.version }}</span>
          <span class="change-date">{{ entry.date }}</span>
          <FluentIcon name="chevron_down" :size="12" class="change-chevron" :class="{ open: openIndex === index }" />
        </button>
        <ul v-if="openIndex === index">
          <li v-for="item in entry.items" :key="item">{{ item }}</li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import FluentIcon from '../FluentIcon.vue'
import { ref } from 'vue'
import { CHANGELOG } from '../../data/changelog'

const REPO_URL = 'https://github.com/1-Dot/Micatab'

const manifestVersion = (): string | null => {
  try {
    return globalThis.chrome?.runtime?.getManifest?.().version ?? null
  } catch {
    return null
  }
}

const version = manifestVersion() ?? CHANGELOG[0].version
const openIndex = ref(0)
</script>

<style lang="scss" scoped>
.about-head {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.about-logo {
  width: 64px;
  height: 64px;
}

.about-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.about-name {
  font-size: 20px;
  font-weight: 600;
  color: var(--text-primary-color);
}

.about-version {
  font-size: 13px;
  color: var(--text-secondary-color);
}

.about-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  margin-bottom: 24px;
  border-radius: 14px;
  corner-shape: superellipse(1.5);
  // 和设置项卡片同一种：不画描边，只靠底色
  background: var(--settings-card-bg);
  font-size: 14px;
  color: var(--text-primary-color);
  transition: background-color 0.12s ease;

  &:hover {
    background: var(--settings-card-hover-bg);
  }

  &:active {
    background: var(--settings-card-press-bg);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }

  // 两条链接挨着，间隔和下面的更新记录一样
  &:has(+ .about-link) {
    margin-bottom: 4px;
  }

  .about-link-note {
    margin-left: auto;
    font-size: 12.5px;
    color: var(--text-secondary-color);
  }
}

.about-label {
  display: block;
  margin-bottom: 10px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary-color);
}

.changelog {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.change {
  border-radius: 14px;
  corner-shape: superellipse(1.5);
  background: var(--settings-card-bg);
  overflow: hidden;

  ul {
    margin: 0;
    padding: 0 16px 12px 32px;
    font-size: 13px;
    line-height: 1.7;
    color: var(--text-primary-color);
  }
}

.change-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px 14px;
  border: none;
  border-radius: 14px;
  corner-shape: superellipse(1.5);
  background: transparent;
  font-family: inherit;
  color: var(--text-primary-color);
  cursor: default;
  text-align: left;
  transition: background-color 0.12s ease;

  // 展开时下面接着内容，底下两个角是直的
  &[aria-expanded='true'] {
    border-bottom-left-radius: 0;
    border-bottom-right-radius: 0;
  }

  // 悬停、按下、键盘聚焦和上面的链接一样
  &:hover {
    background-color: var(--settings-card-hover-bg);
  }

  &:active {
    background-color: var(--settings-card-press-bg);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: -2px;
  }

  .change-version {
    font-size: 14px;
    font-weight: 600;
  }

  .change-date {
    font-size: 12.5px;
    color: var(--text-secondary-color);
  }

  .change-chevron {
    margin-left: auto;
    color: var(--text-secondary-color);
    transition: transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);

    &.open {
      transform: rotate(180deg);
    }
  }
}
</style>
