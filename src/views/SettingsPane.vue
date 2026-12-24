<template>
  <Teleport to="body">
    <Transition :css="false" @enter="onEnter" @leave="onLeave" @enter-cancelled="onEnterCancelled" @after-leave="onAfterLeave">
      <!-- 原生 <dialog> 充当遮罩：showModal() 把焦点困在侧栏里，背后的页面不能操作 -->
      <dialog v-if="uiStore.isSettingsModalOpen" ref="dialogRef" class="settings-layer" :class="{ 'is-aside': aside }"
        aria-label="设置" @click.self="close()" @cancel.prevent="close()" @close="onNativeClose">
        <div class="pane">
          <div class="pside">
            <h2>设置</h2>
            <nav ref="navRef" class="pnav" aria-label="设置分区" @keydown="onNavKeydown">
              <span ref="indRef" class="pnav-indicator" aria-hidden="true"></span>
              <button v-for="item in SECTIONS" :key="item.id" type="button" :data-section="item.id"
                :class="{ active: section === item.id }" :aria-current="section === item.id ? 'page' : undefined"
                @click="selectSection(item.id)">
                <FluentIcon :name="item.icon" :size="20" />{{ item.label }}
              </button>
            </nav>
          </div>

          <div class="pmain">
            <button type="button" class="pane-close" aria-label="关闭设置" @click="close()"><FluentIcon name="dismiss" :size="16" /></button>
            <div ref="contentRef" class="pcont">
              <Transition name="section" mode="out-in">
                <section v-if="section === 'me'" key="me">
                  <h3>个人</h3>
                  <div class="sgroup">
                    <div class="sgroup-body">
                      <SettingRow title="头像">
                        <template #lead>
                          <img :src="imageUrl(form.avatarUrl)" alt="" class="row-avatar" draggable="false" />
                        </template>
                        <template #control>
                          <button v-if="form.avatarUrl !== DEFAULT_AVATAR" type="button" class="btn btn--secondary btn--row"
                            @click="form.avatarUrl = DEFAULT_AVATAR">重置</button>
                          <label class="btn btn--secondary btn--row">
                            更换头像
                            <input type="file" accept="image/*" class="visually-hidden-input" @change="handleAvatarUpload" />
                          </label>
                        </template>
                      </SettingRow>
                      <SettingRow icon="chat" title="欢迎消息" :desc="greetingPreview ? '现在显示：' + greetingPreview : undefined">
                        <template #body>
                          <input ref="greetingInputRef" v-model="form.greeting" type="text" class="input-field row-input"
                            placeholder="欢迎消息" aria-label="欢迎消息" />
                          <!-- 问候语可以按时段变：点一下把占位符插到光标处 -->
                          <div class="greeting-tokens">
                            <button v-for="item in GREETING_TOKENS" :key="item.token" type="button" class="token-chip"
                              :title="'插入 ' + item.token" @click="insertToken(item.token)">{{ item.label }}</button>
                          </div>
                        </template>
                      </SettingRow>
                    </div>
                  </div>
                </section>

                <section v-else-if="section === 'look'" key="look">
                  <h3>外观</h3>
                  <div class="sgroup">
                    <h4 class="sgroup-title">颜色</h4>
                    <div class="sgroup-body">
                      <SettingRow icon="dark_theme" title="主题">
                        <template #body>
                          <div class="theme-tiles" role="radiogroup" aria-label="主题">
                            <button v-for="mode in THEME_MODES" :key="mode.value" type="button" role="radio"
                              class="theme-tile" :class="[`is-${mode.value}`, { active: form.themeMode === mode.value }]"
                              :aria-checked="form.themeMode === mode.value" @click="form.themeMode = mode.value">
                              <span class="theme-thumb" aria-hidden="true">
                                <span class="tt-clip">
                                  <span class="tt-half tt-light"><i class="tt-dot"></i><i class="tt-bar"></i><i class="tt-row"></i></span>
                                  <span class="tt-half tt-dark"><i class="tt-dot"></i><i class="tt-bar"></i><i class="tt-row"></i></span>
                                </span>
                                <span class="theme-check"><FluentIcon name="checkmark" :size="12" filled /></span>
                              </span>
                              <span class="theme-name">{{ mode.label }}</span>
                            </button>
                          </div>
                        </template>
                      </SettingRow>
                      <SettingRow icon="color" title="强调色" :desc="accentName">
                        <template #body>
                          <div class="accent-swatches" role="radiogroup" aria-label="强调色">
                            <button v-for="item in ACCENTS" :key="item.id" type="button" class="accent-swatch" role="radio"
                              :aria-checked="form.accent === item.id" :class="{ active: form.accent === item.id }"
                              :title="item.name" :aria-label="item.name"
                              :style="{ '--swatch-color': isDark ? item.dark : item.light }" @click="form.accent = item.id">
                              <i></i>
                            </button>
                            <!-- 跟随背景：颜色从当前背景里取，色块里的小圆点表示“自动” -->
                            <button type="button" class="accent-swatch is-auto" role="radio"
                              :aria-checked="form.accent === AUTO_ACCENT" :class="{ active: form.accent === AUTO_ACCENT }"
                              title="跟随背景" aria-label="跟随背景" :style="{ '--swatch-color': autoSwatch }"
                              @click="form.accent = AUTO_ACCENT">
                              <i></i>
                            </button>
                          </div>
                        </template>
                      </SettingRow>
                    </div>
                  </div>

                  <div class="sgroup">
                    <h4 class="sgroup-title">动画</h4>
                    <div class="sgroup-body">
                      <SettingRow v-model:on="form.entranceAnimation" toggle icon="sparkle" title="入场动画" />
                      <SettingRow icon="window_arrow_up" title="打开动画" experimental
                        :desc="form.openAnimation !== 'off' ? '页面从点的地方展开，后退时收回到这个网站的图标。图标、子页面、推荐、稍后读都一样；直接回车搜索、在别处打开或切到已开着的标签页时不播。' : undefined">
                        <template #control>
                          <DSelect v-model="form.openAnimation" :options="OPEN_ANIMATIONS" aria-label="打开动画" />
                        </template>
                      </SettingRow>
                      <SettingRow v-model:on="form.placeholderFade" toggle icon="text_field" title="占位文字淡出成光标" experimental
                        desc="点进搜索框时，占位文字从句末往开头一字一字淡掉，淡到开头时光标亮起。" />
                    </div>
                  </div>

                  <div class="sgroup">
                    <h4 class="sgroup-title">快捷方式</h4>
                    <div class="sgroup-body">
                      <SettingRow v-model:on="form.switchToOpenTab" toggle icon="tab_desktop_arrow_clockwise"
                        title="已经开着时切过去" desc="快捷方式看网站，子页面和稍后读要正好是那一页。开着的网站图标下面有一道短横，开着几页就分成几段，右键能看到是哪几页。按住 Alt 点击仍在当前页打开。" />
                      <SettingRow v-model:open="unreadOpen" expander icon="alert_badge" title="快捷方式上显示未读数"
                        desc="用你在 Chrome 里已经登录的账号查，不用另外登录。">
                        <template #control>
                          <span class="row-summary">{{ unreadSummary }}</span>
                        </template>
                        <template #children>
                          <SettingRow v-for="item in unreadToggles" :key="item.id" toggle :on="item.on.value"
                            :title="item.label" :desc="item.note" @update:on="item.toggle" />
                        </template>
                      </SettingRow>
                    </div>
                  </div>
                </section>

                <section v-else-if="section === 'bg'" key="bg">
                  <h3>背景</h3>
                  <div class="sgroup">
                    <div class="sgroup-body">
                      <SettingRow icon="image" title="背景" :desc="bgDesc">
                        <template #control>
                          <DSelect v-model="bgChoice" :options="BG_CHOICES" aria-label="背景" />
                        </template>
                        <template v-if="form.bgType === 'online'" #body>
                          <div class="bg-online-card">
                            <img v-if="onlinePreview" :src="onlinePreview.src" alt="" class="bg-online-preview" draggable="false" />
                            <div v-else class="bg-online-preview is-loading">正在取图…</div>
                            <div v-if="onlinePreview" class="bg-online-info">
                              <span class="bg-online-text">
                                <span v-if="previewCredit.head" class="bg-online-title">{{ previewCredit.head }}</span>
                                <span v-if="previewCredit.sub" class="bg-online-copyright">{{ previewCredit.sub }}</span>
                              </span>
                              <button type="button" class="btn btn--secondary btn--row bg-online-fav"
                                :class="{ 'is-on': previewFavorite }" :aria-pressed="previewFavorite"
                                :title="previewFavorite ? '取消收藏' : '收藏这张壁纸'" @click="togglePreviewFavorite">
                                <FluentIcon name="heart" :size="16" :filled="previewFavorite" />
                              </button>
                              <a v-if="onlinePreview.link" :href="onlinePreview.link" target="_blank" rel="noopener noreferrer"
                                class="btn btn--secondary btn--row">了解这张图</a>
                              <button v-if="onlinePreview.rotates" type="button"
                                class="btn btn--secondary btn--row" @click="askWallpaper('next')">换一张</button>
                            </div>
                          </div>
                        </template>
                      </SettingRow>

                      <template v-if="form.bgType === 'color'">
                        <SettingRow v-for="slot in colorSlots" :key="slot.key" :title="slot.label">
                          <template #lead><span class="row-lead-space"></span></template>
                          <template #control>
                            <span class="color-hex">{{ form[slot.key] }}</span>
                            <input v-model="form[slot.key]" type="color" class="color-input" :aria-label="slot.label" />
                          </template>
                        </SettingRow>
                      </template>

                      <template v-if="form.bgType === 'image'">
                        <SettingRow v-model:on="form.bgImageSeparate" toggle title="分别设置浅色和深色背景图">
                          <template #lead><span class="row-lead-space"></span></template>
                        </SettingRow>
                        <SettingRow v-for="slot in imageSlots" :key="slot.target" :title="slot.label || '背景图'"
                          :desc="slot.value ? undefined : '还没选，先用默认背景'">
                          <template #lead>
                            <img v-if="slot.value" :src="imageUrl(slot.value)" alt="" class="row-thumb" draggable="false" />
                            <span v-else class="row-thumb is-empty"><FluentIcon name="image" :size="16" /></span>
                          </template>
                          <template #control>
                            <label class="btn btn--secondary btn--row">
                              选择图片
                              <input type="file" accept="image/*" class="visually-hidden-input"
                                @change="(e) => handleBgImageUpload(e, slot.target)" />
                            </label>
                          </template>
                        </SettingRow>
                      </template>
                    </div>
                  </div>

                  <div v-if="form.bgType === 'online'" class="sgroup">
                    <h4 class="sgroup-title">地点与收藏</h4>
                    <div class="sgroup-body">
                      <SettingRow v-model:on="form.wallpaperCredit" toggle icon="location" title="右下角显示地点和出处"
                        desc="鼠标移上去能看到标题和摄影师，点心形收藏，还能往回翻最近的 10 张。" />
                      <SettingRow v-model:on="form.wallpaperFavoritesOnly" toggle icon="heart" title="只在收藏里轮换"
                        :desc="favoritesDesc">
                        <template v-if="favorites.length" #body>
                          <ul class="fav-grid" aria-label="收藏的壁纸">
                            <li v-for="fav in favorites" :key="fav.id" class="fav-item" :title="favoriteLabel(fav)">
                              <img v-if="!favBroken.has(fav.id)" :src="favThumbs[fav.id] || fav.remote" alt="" class="fav-thumb"
                                loading="lazy" decoding="async" draggable="false" @error="favBroken.add(fav.id)" />
                              <span v-else class="fav-missing">{{ creditOf(fav).place }}</span>
                              <button type="button" class="fav-remove" title="取消收藏" @click="unfavorite(fav)">
                                <FluentIcon name="dismiss" :size="12" />
                              </button>
                            </li>
                          </ul>
                        </template>
                      </SettingRow>
                    </div>
                  </div>

                  <div v-if="form.bgType === 'image' || form.bgType === 'online'" class="sgroup">
                    <h4 class="sgroup-title">效果</h4>
                    <div class="sgroup-body">
                      <SettingRow v-model:on="form.backgroundOverlay" toggle icon="blur" title="柔化背景图"
                        desc="图上盖一层上浓下淡的底色，从上往下由糊到清，画面 72% 高以下完全清楚。在页面空白处按住可以看原图。">
                        <template v-if="form.backgroundOverlay" #children>
                          <SettingRow v-model:on="form.overlayAdaptive" toggle title="按图片明暗自动调整浓淡"
                            :desc="form.overlayAdaptive ? '亮的图少提一点，暗的或花的图多提一点，字不够清楚时再加浓。' : '按原设计稿的浓淡，上面 85%，下面 50%。'" />
                          <SettingRow v-for="item in overlaySliders" :key="item.key" :title="item.label"
                            :desc="item.key === 'overlayBlur' ? '最上面的模糊，和 Figma 的数值一致，原稿是 64。双击滑块恢复默认。' : undefined">
                            <template #control>
                              <span class="slider-value">{{ item.display(form[item.key]) }}</span>
                              <input v-model.number="form[item.key]" type="range" class="slider" :min="item.min" :max="item.max"
                                :step="item.step" :aria-label="item.label"
                                :style="{ '--fill': `${((form[item.key] - item.min) / (item.max - item.min)) * 100}%` }"
                                @dblclick="form[item.key] = item.default" />
                            </template>
                          </SettingRow>
                        </template>
                      </SettingRow>
                      <SettingRow v-model:on="form.wallpaperEntrance" toggle icon="image_sparkle" title="壁纸入场动画"
                        desc="壁纸从稍大一点缩回原位，同时由糊变清。关掉入场动画时也不播。" />
                    </div>
                  </div>
                </section>

                <section v-else-if="section === 'search'" key="search">
                  <h3>搜索</h3>
                  <div class="sgroup">
                    <h4 class="sgroup-title">搜索框</h4>
                    <div class="sgroup-body">
                      <SettingRow v-model:on="form.focusSearchOnOpen" toggle icon="cursor" title="新标签页打开时光标进搜索框" experimental
                        :desc="form.focusSearchOnOpen ? '会换一次标签页，地址栏显示扩展地址。下次打开新标签页时生效。' : undefined" />
                    </div>
                  </div>
                  <div class="sgroup">
                    <h4 class="sgroup-title">搜索框下面的推荐</h4>
                    <div class="sgroup-body">
                      <SettingRow v-model:on="form.suggest.engine" toggle icon="search_sparkle" title="搜索引擎联想">
                        <template v-if="form.suggest.engine" #children>
                          <SettingRow title="联想来源">
                            <template #control>
                              <DSelect v-model="form.suggest.source" :options="suggestSourceOptions" aria-label="联想来源" />
                            </template>
                          </SettingRow>
                        </template>
                      </SettingRow>
                      <SettingRow v-model:on="form.suggest.tabs" toggle icon="tab_desktop_multiple" title="已打开的标签页" />
                      <SettingRow v-model:on="form.suggest.devices" toggle icon="phone_laptop" title="其他设备上的标签页"
                        desc="要在 Chrome 里登录并开启同步" />
                      <SettingRow v-model:on="form.suggest.bookmarks" toggle icon="bookmark" title="收藏夹" />
                      <SettingRow v-model:on="form.suggest.history" toggle icon="history" title="浏览过的网页" />
                      <SettingRow v-model:on="form.suggest.autofill" toggle icon="textbox" title="自动补全常去的网址" />
                      <SettingRow v-model:on="form.suggest.learnPicks" toggle icon="brain" title="记住我选过的网页"
                        desc="同样的开头，下次排第一">
                        <template v-if="form.suggest.learnPicks && pickCount" #children>
                          <SettingRow :title="`已经记住 ${pickCount} 条`">
                            <template #control>
                              <button type="button" class="btn btn--secondary btn--row" @click="clearPicks">清除</button>
                            </template>
                          </SettingRow>
                        </template>
                      </SettingRow>
                    </div>
                  </div>
                  <div class="sgroup">
                    <h4 class="sgroup-title">打开链接</h4>
                    <div class="sgroup-body">
                      <SettingRow v-model:on="form.suggest.stripTracking" toggle icon="link_dismiss" title="去掉链接里的跟踪参数"
                        desc="utm_、fbclid 这类" />
                    </div>
                  </div>
                </section>

                <section v-else-if="section === 'data'" key="data">
                  <h3>数据</h3>
                  <div class="sgroup">
                    <h4 class="sgroup-title">备份</h4>
                    <div class="sgroup-body">
                      <SettingRow icon="arrow_download" title="导出备份" desc="快捷方式和设置存成一个文件">
                        <template #control>
                          <button type="button" class="btn btn--secondary btn--row" @click="exportBackup">导出</button>
                        </template>
                      </SettingRow>
                      <SettingRow icon="arrow_upload" title="从文件导入">
                        <template #control>
                          <label class="btn btn--secondary btn--row">
                            选择文件
                            <input type="file" accept="application/json,.json" class="visually-hidden-input" @change="importBackup" />
                          </label>
                        </template>
                      </SettingRow>
                    </div>
                  </div>
                  <div class="sgroup">
                    <h4 class="sgroup-title">同步</h4>
                    <div class="sgroup-body">
                      <SettingRow toggle icon="arrow_sync" title="在电脑之间同步" :on="syncEnabled || syncBusy"
                        :disabled="!syncAvailable || syncBusy" @update:on="toggleSync">
                        <template #desc>
                          快捷方式和设置会同步到登录同一 Google 账号、开着 Chrome 同步的电脑。上传的头像、背景图和图标只留在这台电脑上。
                          <span v-if="!syncAvailable" class="row-status">只有作为扩展安装后才能同步。</span>
                          <span v-else-if="syncEnabled && syncError" class="row-status is-error">{{ syncError }}</span>
                          <span v-else-if="syncEnabled && syncLastAt" class="row-status">上次同步：{{ syncLastText }}</span>
                        </template>
                      </SettingRow>
                    </div>
                  </div>
                </section>

                <section v-else key="about">
                  <h3>关于</h3>
                  <AboutSection />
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
import { shrinkAvatar, shrinkBackground } from '../utils/imageResize'
import { imageUrl, inlineImages, saveImage } from '../utils/imageStore'
import FluentIcon from '../components/FluentIcon.vue'
import DSelect from '../components/DSelect.vue'
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useUiStore } from '../stores/ui'
import {
  useSettingsStore,
  DEFAULT_AVATAR,
  DEFAULT_GREETING,
  type SettingsState,
  type OpenAnimation,
  type SuggestSettings,
  defaultSuggest,
  type ThemeMode,
  OVERLAY_BLUR_RANGE,
  OVERLAY_STRENGTH_RANGE,
} from '../stores/settings'
import { useShortcutsStore } from '../stores/shortcuts'
import { useReadLaterStore } from '../stores/readLater'
import { useToastStore } from '../stores/toast'
import { ACCENTS, AUTO_ACCENT } from '../data/accents'
import { ENGINES, engineById, type EngineId } from '../data/searchEngines'
import { guessDefaultEngine } from '../utils/suggest/browser'
import { setPicks, usePicks } from '../utils/suggest/picks'
import AboutSection from '../components/settings/AboutSection.vue'
import SettingRow from '../components/settings/SettingRow.vue'
import { syncAvailable, syncControls, syncEnabled, syncError, syncLastAt } from '../composables/useSync'
import { autoAccent } from '../composables/useAutoAccent'
import { GREETING_TOKENS, hasGreetingTokens, renderGreeting } from '../utils/greeting'
import { onPageHide } from '../utils/pageHide'
import { backupFileName, createBackup, parseBackup, type BackupFile } from '../utils/backup'
import { BILI_ORIGINS } from '../model/biliUnread'
import { SITES } from '../model/siteUnread'
import { BILI_NOTIFY_KEY, BILI_TOVIEW_KEY } from '../data/storageKeys'
import { SPOTLIGHT_ORIGINS, creditOf, type FavoriteWallpaper } from '../model/wallpaper'
import { askWallpaper, canRotate, liveWallpaper, shownWallpaper } from '../wallpaper/page'
import {
  favoriteIds,
  favoriteThumb,
  favorites,
  loadFavorites,
  removeFavorite,
  setFavorites,
  toggleFavorite,
} from '../wallpaper/favorites'

const uiStore = useUiStore()
const settingsStore = useSettingsStore()
const shortcutsStore = useShortcutsStore()
const readLaterStore = useReadLaterStore()
const toastStore = useToastStore()

type SectionId = 'me' | 'look' | 'bg' | 'search' | 'data' | 'about'
const SECTIONS: { id: SectionId; label: string; icon: string }[] = [
  { id: 'me', label: '个人', icon: 'person' },
  { id: 'look', label: '外观', icon: 'color' },
  { id: 'bg', label: '背景', icon: 'image_multiple' },
  { id: 'search', label: '搜索', icon: 'search' },
  { id: 'data', label: '数据', icon: 'library' },
  { id: 'about', label: '关于', icon: 'info' },
]
const THEME_MODES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]
const OPEN_ANIMATIONS: { value: OpenAnimation; label: string }[] = [
  { value: 'off', label: '关' },
  { value: 'fade', label: '放大淡出' },
  { value: 'grow', label: '展开成页面' },
]
type BgFormType = 'default' | 'color' | 'image' | 'online'
type OnlineSource = 'bing' | 'spotlight'
// 背景只用一个下拉框选：在线壁纸的两个来源直接并进来，和 Windows 11“个性化 > 背景”一样
type BgChoice = 'default' | 'color' | 'image' | OnlineSource
const BG_CHOICES: { value: BgChoice; label: string }[] = [
  { value: 'default', label: '默认' },
  { value: 'color', label: '纯色' },
  { value: 'image', label: '图片' },
  { value: 'bing', label: '必应每日壁纸' },
  { value: 'spotlight', label: 'Windows 聚焦' },
]

// 联想来源选“跟随”时，括号里写猜到的是哪个
const detectedEngine = ref<EngineId | null>(null)
void guessDefaultEngine().then((id) => (detectedEngine.value = id))
const detectedName = computed(() => (detectedEngine.value ? engineById(detectedEngine.value).name : '还没认出来，先用 Google'))
const suggestSourceOptions = computed<{ value: 'auto' | EngineId; label: string }[]>(() => [
  { value: 'auto', label: `跟随默认搜索引擎（${detectedName.value}）` },
  ...ENGINES.map((engine) => ({ value: engine.id, label: engine.name + (engine.suggest ? '' : '（用 Google 的联想）') })),
])

const DEFAULT_LIGHT_COLOR = '#f9fafb'
const DEFAULT_DARK_COLOR = '#202124'

const dialogRef = ref<HTMLDialogElement | null>(null)
const navRef = ref<HTMLElement | null>(null)
const indRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const section = ref<SectionId>('me')

// 屏幕够宽时侧栏不挡住页面：页面往右让开，改动直接看得到
const WIDE = window.matchMedia('(min-width: 1560px)')
const aside = ref(WIDE.matches)

const systemDark = window.matchMedia('(prefers-color-scheme: dark)')
const isDark = computed(() =>
  form.themeMode === 'system' ? systemDark.matches : form.themeMode === 'dark',
)

// --- 问候语占位符 ---
const greetingInputRef = ref<HTMLInputElement | null>(null)
const insertToken = (token: string) => {
  const input = greetingInputRef.value
  const start = input?.selectionStart ?? form.greeting.length
  const end = input?.selectionEnd ?? start
  form.greeting = form.greeting.slice(0, start) + token + form.greeting.slice(end)
  void nextTick(() => {
    input?.focus()
    input?.setSelectionRange(start + token.length, start + token.length)
  })
}
const greetingPreview = computed(() =>
  hasGreetingTokens(form.greeting) ? renderGreeting(form.greeting.trim()) : '',
)

// 跟随背景的色块：还没算出来或没有背景时显示默认蓝
const autoSwatch = computed(() => {
  const pair = autoAccent.value
  const fallback = ACCENTS[0]
  return isDark.value ? (pair?.dark ?? fallback.dark) : (pair?.light ?? fallback.light)
})

// --- 未读数（B站、YouTube、GitHub）：开的时候才向 Chrome 要那个网站的权限（会弹一次授权框），关掉时把权限还回去 ---
// 开关和权限都只在这台电脑上，不跟着同步走
const extensionApi = () => (globalThis as { chrome?: typeof chrome }).chrome
const makeUnreadToggle = (options: {
  id: string
  label: string
  note: string
  name: string
  notifyKey: string
  origins: string[]
  permissions: chrome.runtime.ManifestPermission[]
}) => {
  const on = ref(false)
  const request = { origins: options.origins, permissions: options.permissions }
  const setFlag = (value: boolean) => {
    const local = extensionApi()?.storage?.local
    if (!local) return Promise.resolve()
    return local.set({ [options.notifyKey]: value }).catch(() => undefined)
  }
  const read = async () => {
    const api = extensionApi()
    if (!api?.storage?.local || !api.permissions) return
    try {
      const stored = await api.storage.local.get([options.notifyKey])
      on.value = stored[options.notifyKey] === true && (await api.permissions.contains(request))
    } catch {
      on.value = false
    }
  }
  const toggle = (want: boolean) => {
    const permissions = extensionApi()?.permissions
    if (!want) {
      on.value = false
      void setFlag(false)
      // B站 的两个开关用同一份权限：另一个还开着就不还
      const shared = unreadToggles.some(
        (other) => other.id !== options.id && other.on.value && other.origins.join() === options.origins.join(),
      )
      if (!shared) permissions?.remove(request).catch(() => undefined)
      return
    }
    // 开发模式里没有扩展 API，只切换开关
    if (!permissions) {
      on.value = true
      return
    }
    // 要在这次点击里直接调用，Chrome 才肯弹授权框；等授权时开关先显示为开，没拿到再关回去
    on.value = true
    permissions
      .request(request)
      .then(async (granted) => {
        if (!granted) {
          on.value = false
          toastStore.show(`没有拿到访问 ${options.name} 的权限，没打开`)
          return
        }
        on.value = true
        await setFlag(true)
      })
      .catch(() => {
        on.value = false
      })
  }
  return { id: options.id, label: options.label, note: options.note, origins: options.origins, on, read, toggle }
}
const unreadToggles = [
  makeUnreadToggle({
    id: 'bili',
    label: 'B站',
    note: '回复、@、赞、系统通知和关注的人的私信，大约每分钟查一次。点数字打开消息中心；右键菜单里“消息”右边也有。',
    name: 'B站',
    notifyKey: BILI_NOTIFY_KEY,
    origins: BILI_ORIGINS,
    permissions: [],
  }),
  makeUnreadToggle({
    id: 'bili-toview',
    label: 'B站稍后再看总数',
    note: '右键菜单里“稍后再看”右边显示一共几个视频，大约三分钟查一次。',
    name: 'B站',
    notifyKey: BILI_TOVIEW_KEY,
    origins: BILI_ORIGINS,
    permissions: [],
  }),
  makeUnreadToggle({
    id: 'youtube',
    label: 'YouTube',
    note: '铃铛里的新通知，大约每分钟查一次。点数字打开 YouTube。',
    name: 'YouTube',
    notifyKey: SITES.youtube.notifyKey,
    origins: SITES.youtube.origins,
    permissions: SITES.youtube.permissions,
  }),
  makeUnreadToggle({
    id: 'github',
    label: 'GitHub',
    note: '未读通知，大约两分钟查一次，数不出条数时只显示一个点。点它打开通知页；右键菜单里“通知”右边也有。',
    name: 'GitHub',
    notifyKey: SITES.github.notifyKey,
    origins: SITES.github.origins,
    permissions: SITES.github.permissions,
  }),
]
const readUnreadToggles = () => {
  for (const item of unreadToggles) void item.read()
}
readUnreadToggles()

// --- 表单：改了马上生效，关掉时可以在通知里撤销 ---
const isColor = (v: string) => /^#[0-9a-f]{6}$/i.test(v)
const isImage = (v: string) => v.startsWith('data:') || v.startsWith('http')

// 搜索框记住的“打什么字选了哪个网页”
const picks = usePicks()
const pickCount = computed(() => picks.value.length)
const clearPicks = () => {
  setPicks([])
  toastStore.show('已清除记住的选择')
}

const form = reactive({
  greeting: '',
  avatarUrl: DEFAULT_AVATAR,
  themeMode: 'system' as ThemeMode,
  accent: 'default',
  entranceAnimation: true,
  openAnimation: 'off' as OpenAnimation,
  placeholderFade: true,
  focusSearchOnOpen: false,
  switchToOpenTab: true,
  backgroundOverlay: true,
  overlayAdaptive: true,
  overlayStrength: 100,
  overlayBlur: 64,
  wallpaperEntrance: true,
  wallpaperCredit: true,
  wallpaperFavoritesOnly: false,
  suggest: defaultSuggest() as SuggestSettings,
  bgType: 'default' as BgFormType,
  bgOnline: 'bing' as OnlineSource,
  bgLight: DEFAULT_LIGHT_COLOR,
  bgDark: DEFAULT_DARK_COLOR,
  bgImageLight: '',
  bgImageDark: '',
  bgImageSeparate: false,
})

let tracking = false
let before: SettingsState | null = null

const fillForm = () => {
  tracking = false
  const s = settingsStore
  const stored =
    s.backgroundLight.type !== 'default' ? s.backgroundLight.type : s.backgroundDark.type
  const type: BgFormType = stored === 'bing' || stored === 'spotlight' ? 'online' : stored
  Object.assign(form, {
    greeting: s.greetingMessage,
    avatarUrl: s.avatarUrl,
    themeMode: s.themeMode,
    accent: s.accent,
    entranceAnimation: s.entranceAnimation,
    openAnimation: s.openAnimation,
    placeholderFade: s.placeholderFade,
    focusSearchOnOpen: s.focusSearchOnOpen,
    switchToOpenTab: s.switchToOpenTab,
    backgroundOverlay: s.backgroundOverlay,
    overlayAdaptive: s.overlayAdaptive,
    overlayStrength: s.overlayStrength,
    overlayBlur: s.overlayBlur,
    wallpaperEntrance: s.wallpaperEntrance,
    wallpaperCredit: s.wallpaperCredit,
    wallpaperFavoritesOnly: s.wallpaperFavoritesOnly,
    suggest: { ...s.suggest },
    bgType: type,
    bgOnline: stored === 'spotlight' ? 'spotlight' : 'bing',
    bgLight: type === 'color' && isColor(s.backgroundLight.value) ? s.backgroundLight.value : DEFAULT_LIGHT_COLOR,
    bgDark: type === 'color' && isColor(s.backgroundDark.value) ? s.backgroundDark.value : DEFAULT_DARK_COLOR,
    bgImageLight: type === 'image' ? s.backgroundLight.value : '',
    bgImageDark: type === 'image' ? s.backgroundDark.value : '',
    bgImageSeparate:
      type === 'image' && s.backgroundLight.value !== s.backgroundDark.value,
  })
  void nextTick(() => {
    tracking = true
  })
}

const backgrounds = (): Pick<SettingsState, 'backgroundLight' | 'backgroundDark'> => {
  if (form.bgType === 'color') {
    return {
      backgroundLight: { type: 'color', value: form.bgLight },
      backgroundDark: { type: 'color', value: form.bgDark },
    }
  }
  if (form.bgType === 'image') {
    const light = form.bgImageLight
    const dark = form.bgImageSeparate ? form.bgImageDark : light
    // 还没选图片的一边保持默认
    return {
      backgroundLight: light ? { type: 'image', value: light } : { type: 'default', value: '' },
      backgroundDark: dark ? { type: 'image', value: dark } : { type: 'default', value: '' },
    }
  }
  if (form.bgType === 'online') {
    return {
      backgroundLight: { type: form.bgOnline, value: '' },
      backgroundDark: { type: form.bgOnline, value: '' },
    }
  }
  return { backgroundLight: { type: 'default', value: '' }, backgroundDark: { type: 'default', value: '' } }
}

// --- 在线壁纸 ---
// 必应用的 www.bing.com 本来就有权限；聚焦要先向 Chrome 要那几个网站的权限（会弹一次授权框）
// 已经选着聚焦再点一次也要一下：以前给的权限里没有新的图片地址（已经有的不会再弹框）
const pickOnlineSource = (source: OnlineSource) => {
  if (source === form.bgOnline && source === 'bing') return
  const permissions = extensionApi()?.permissions
  if (source === 'bing' || !permissions) {
    form.bgOnline = source
    return
  }
  // 要在这次点击里直接调用，Chrome 才肯弹授权框
  permissions
    .request({ origins: SPOTLIGHT_ORIGINS })
    .then((granted) => {
      if (granted) form.bgOnline = 'spotlight'
      else if (form.bgOnline !== 'spotlight') toastStore.show('没有拿到访问 Windows 聚焦的权限，还用必应每日壁纸')
    })
    .catch(() => undefined)
}

const onlineNote = computed(() =>
  form.bgOnline === 'bing'
    ? '每天一张，跟必应首页同步，取 4K 原图后缩到你的屏幕大小存在这台电脑上，打开新标签页不用等网络。'
    : '每次打开新标签页换一张，是 Windows 锁屏和桌面“Windows 聚焦”用的图库。这个接口微软没有公开，偶尔拿不到图时先显示必应每日壁纸。',
)

// 预览这一页正在显示的那张
const onlinePreview = computed(() => {
  const shown = shownWallpaper.value
  const live = liveWallpaper.value
  if (!shown || !live) return null
  // 轮换来的那张要和选的来源对得上（选聚焦时，拿不到图用的必应替补也算；轮换收藏时哪个来源的都算）。
  // 在右下角往回翻时显示的可能是以前别的来源的，不看它
  const matches = live.favorite
    ? form.wallpaperFavoritesOnly
    : form.bgOnline === 'bing'
      ? live.source === 'bing' && !live.fallback
      : live.source === 'spotlight' || live.fallback
  return matches ? { src: shown.src, ...shown.entry, rotates: canRotate(live) } : null
})

// 预览下面的两行：标题（没有就用地点），再一行地点和出处
const previewCredit = computed(() => {
  const entry = onlinePreview.value
  if (!entry) return { head: '', sub: '' }
  const info = creditOf(entry)
  const head = info.title || info.place
  return { head, sub: [info.title ? info.place : '', info.credit].filter(Boolean).join(' · ') }
})

// --- 收藏 ---
loadFavorites()
// 缩略图加载不出来（断网、图片地址失效）：显示地点文字
const favBroken = reactive(new Set<string>())
const previewFavorite = computed(() => !!onlinePreview.value && favoriteIds.value.has(onlinePreview.value.id))
const togglePreviewFavorite = () => {
  const shown = shownWallpaper.value
  if (shown) void toggleFavorite(shown.entry, shown.src)
}

const favoritesDesc = computed(() => {
  const n = favorites.value.length
  if (!n) return '还没有收藏。点右下角或上面的心形，把喜欢的壁纸收进来。'
  return form.wallpaperFavoritesOnly
    ? `每次打开新标签页从 ${n} 张收藏里换一张，不再去取新图。`
    : `收藏了 ${n} 张。打开后每次打开新标签页从里面换一张。`
})

const favoriteLabel = (fav: FavoriteWallpaper) => {
  const info = creditOf(fav)
  return [info.place, info.title, info.credit].filter(Boolean).join('\n')
}

// 缩略图：缓存里有的用缓存（blob: 地址，用完释放），没有的直接用原图地址
const favThumbs = reactive<Record<string, string>>({})
const releaseThumb = (id: string) => {
  const url = favThumbs[id]
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
  delete favThumbs[id]
}
watch(
  favorites,
  (list) => {
    const ids = new Set(list.map((f) => f.id))
    for (const id of Object.keys(favThumbs)) if (!ids.has(id)) releaseThumb(id)
    for (const fav of list) {
      if (fav.id in favThumbs) continue
      favThumbs[fav.id] = ''
      void favoriteThumb(fav).then((url) => {
        if (fav.id in favThumbs) favThumbs[fav.id] = url
        else if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      })
    }
  },
  { immediate: true },
)
onUnmounted(() => {
  for (const id of Object.keys(favThumbs)) releaseThumb(id)
})

// 取消收藏，给一次撤销的机会（放回原来的位置）
const unfavorite = (fav: FavoriteWallpaper) => {
  const index = favorites.value.findIndex((f) => f.id === fav.id)
  void removeFavorite(fav.id)
  toastStore.show('已取消收藏', {
    actionLabel: '撤销',
    action: () => {
      if (favoriteIds.value.has(fav.id)) return
      const list = [...favorites.value]
      list.splice(Math.max(0, index), 0, fav)
      void setFavorites(list)
    },
  })
}

// 叠加层的两个滑块：底色浓度（百分比）、模糊（和 Figma 的数值一致）
const overlaySliders = [
  {
    key: 'overlayStrength', label: '底色浓度', min: OVERLAY_STRENGTH_RANGE[0], max: OVERLAY_STRENGTH_RANGE[1], step: 5,
    default: 100, display: (v: number) => `${v}%`,
  },
  {
    key: 'overlayBlur', label: '模糊', min: OVERLAY_BLUR_RANGE[0], max: OVERLAY_BLUR_RANGE[1], step: 1,
    default: 64, display: (v: number) => String(v),
  },
] as const

const buildPatch = (): Partial<SettingsState> => {
  const greeting = form.greeting.trim()
  return {
    // 输入框清空的时候先不动问候语，关掉时再换成默认的
    ...(greeting ? { greetingMessage: greeting } : {}),
    avatarUrl: form.avatarUrl,
    themeMode: form.themeMode,
    accent: form.accent,
    entranceAnimation: form.entranceAnimation,
    openAnimation: form.openAnimation,
    placeholderFade: form.placeholderFade,
    focusSearchOnOpen: form.focusSearchOnOpen,
    switchToOpenTab: form.switchToOpenTab,
    backgroundOverlay: form.backgroundOverlay,
    overlayAdaptive: form.overlayAdaptive,
    overlayStrength: form.overlayStrength,
    overlayBlur: form.overlayBlur,
    wallpaperEntrance: form.wallpaperEntrance,
    wallpaperCredit: form.wallpaperCredit,
    wallpaperFavoritesOnly: form.wallpaperFavoritesOnly,
    suggest: { ...form.suggest },
    ...backgrounds(),
  }
}

let applyTimer: ReturnType<typeof setTimeout> | undefined
let applying: Promise<void> = Promise.resolve()

const applyNow = () => {
  clearTimeout(applyTimer)
  applyTimer = undefined
  const patch = buildPatch()
  const current = JSON.stringify(settingsStore.$state)
  const next = JSON.stringify({ ...settingsStore.$state, ...patch })
  if (current === next) return applying
  applying = applying.then(async () => {
    const ok = await settingsStore.applySettings(patch)
    // 存不下时设置已经退回去了，表单也跟着退回
    if (!ok) fillForm()
  })
  return applying
}

watch(
  form,
  () => {
    if (!tracking) return
    clearTimeout(applyTimer)
    applyTimer = setTimeout(applyNow, 120)
  },
  { deep: true },
)

// 页面关掉或切走时还有没写下去的改动：马上同步放进 store 并开始写入（不排队，后面的同步推送才看得到）
const stopFlush = onPageHide(() => {
  if (applyTimer === undefined) return
  clearTimeout(applyTimer)
  applyTimer = undefined
  const patch = buildPatch()
  if (JSON.stringify(settingsStore.$state) === JSON.stringify({ ...settingsStore.$state, ...patch })) return
  void settingsStore.applySettings(patch)
})

const handleAvatarUpload = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  // 存之前缩到头像用得上的大小
  void shrinkAvatar(file).then(saveImage).then((url) => (form.avatarUrl = url)).catch(() => undefined)
}

const imageSlots = computed(() =>
  form.bgImageSeparate
    ? [
        { target: 'light' as const, label: '浅色背景图', value: form.bgImageLight },
        { target: 'dark' as const, label: '深色背景图', value: form.bgImageDark },
      ]
    : [{ target: 'both' as const, label: '', value: form.bgImageLight }],
)

const colorSlots = [
  { key: 'bgLight', label: '浅色背景' },
  { key: 'bgDark', label: '深色背景' },
] as const

const bgChoice = computed<BgChoice>({
  get: () => (form.bgType === 'online' ? form.bgOnline : form.bgType),
  set: (value) => {
    if (value === 'bing' || value === 'spotlight') {
      // 先切过去显示，聚焦没拿到权限时 pickOnlineSource 会退回必应
      const wasOnline = form.bgType === 'online'
      form.bgType = 'online'
      if (!wasOnline && value === 'bing') form.bgOnline = 'bing'
      else pickOnlineSource(value)
    } else {
      form.bgType = value
    }
  },
})
const bgDesc = computed(() => (form.bgType === 'online' ? onlineNote.value : undefined))

const accentName = computed(() =>
  form.accent === AUTO_ACCENT ? '跟随背景' : (ACCENTS.find((item) => item.id === form.accent)?.name ?? ''),
)

const unreadOpen = ref(false)
const unreadSummary = computed(() => {
  const n = unreadToggles.filter((item) => item.on.value).length
  return n ? `开了 ${n} 个` : '关'
})

// --- 同步 ---
const syncBusy = ref(false)
const toggleSync = async (on: boolean) => {
  if (!on) {
    void syncControls.disable?.()
    return
  }
  syncBusy.value = true
  try {
    await syncControls.enable?.()
  } finally {
    syncBusy.value = false
  }
}
const syncLastText = computed(() => {
  if (!syncLastAt.value) return ''
  const date = new Date(syncLastAt.value)
  const sameDay = date.toDateString() === new Date().toDateString()
  return sameDay
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
})

const handleBgImageUpload = (event: Event, target: 'light' | 'dark' | 'both') => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  // 存之前缩到屏幕的实际像素，再单独存好，设置里只写记号
  void shrinkBackground(file)
    .then(async (shrunk) => {
      if (!isImage(shrunk)) return
      const result = await saveImage(shrunk)
      if (target !== 'dark') form.bgImageLight = result
      if (target !== 'light') form.bgImageDark = result
    })
    .catch(() => undefined)
}

// --- 打开和关闭 ---
// 侧栏从右边滑进来、滑出去。用 JS 驱动（Web Animations），而不是 CSS 过渡：
// 设置面板第一帧要排版和绘制整块侧栏（圆角、阴影、几十个控件），这一帧很慢。
// CSS 过渡在这一帧开始前就计时了，等画面出来时滑入已经播完，看起来就是"啪"地出现；
// 关闭时也一样，侧栏要先单独成层才能动，结果卡住再直接消失。
// 现在先让侧栏停在屏幕外画好第一帧，确认画出来以后再开始滑；关闭也改成同样的动画，开始时间从真正画出第一帧算起。
// 侧栏不能常驻 will-change / transform：里面的下拉列表是 position: fixed，会被它截住。
const ENTER = { duration: 420, easing: 'cubic-bezier(0.17, 0.84, 0.44, 1)' }
// 关闭：起步稍缓一点点，随即走掉大半，最后页面慢慢落回原位。
// 以前是先慢后快（加速），页面要停在屏幕上，用加速曲线会先愣一下再猛地撞停
const LEAVE = { duration: 300, easing: 'cubic-bezier(0.3, 0, 0, 1)' }
const OFFSCREEN = 'translateX(calc(100% + 24px))'
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
let motion: Animation[] = []

const stopMotion = () => {
  motion.forEach((a) => a.cancel())
  motion = []
}

// 还没滑到位就关：Vue 会先取消滑入再开始滑出。先把侧栏定在当前位置，滑出才能从这里开始，而不是先跳回终点
const onEnterCancelled = () => {
  motion.forEach((a) => {
    try {
      a.commitStyles()
    } catch {
      // 元素不可见时 commitStyles 会报错，忽略即可
    }
  })
  stopMotion()
}

// 关闭时页面右移回原位也用 JS 驱动，和侧栏滑出同一刻开始、同一时长和曲线。
// 以前是删掉 settings-aside 后交给 #app 的 CSS 过渡（420ms 先快后慢），侧栏却是 240ms 先慢后快，两边对不上。
let appShift: Animation | null = null

const pageRoot = () => document.getElementById('app')

// 关到一半又打开：把页面定在当前位置，交回 CSS 过渡从这里接着往左让
const releasePage = () => {
  const app = pageRoot()
  if (appShift && app) {
    try {
      appShift.commitStyles()
    } catch {
      // 元素不可见时 commitStyles 会报错，直接回到终点即可
    }
    appShift.cancel()
    void getComputedStyle(app).transform
  }
  appShift = null
  if (app) app.style.transition = ''
}

const afterPaint = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))

const onEnter = (el: Element, done: () => void) => {
  const dialog = el as HTMLDialogElement
  const pane = dialog.querySelector<HTMLElement>('.pane')
  releasePage()
  if (!dialog.open) dialog.showModal()
  void nextTick(() => {
    moveIndicator(false)
    navRef.value?.querySelector<HTMLElement>('button.active')?.focus({ preventScroll: true })
  })
  if (!pane || reducedMotion.matches) {
    pageRoot()?.style.removeProperty('transform')
    document.documentElement.classList.toggle('settings-aside', aside.value)
    done()
    return
  }
  // 先停在起点（屏幕外、背景透明）把第一帧画好
  const backdrop = getComputedStyle(dialog).backgroundColor
  pane.style.transform = OFFSCREEN
  dialog.style.backgroundColor = 'transparent'
  void afterPaint().then(() => {
    if (!dialog.isConnected || !uiStore.isSettingsModalOpen) return
    pane.style.transform = ''
    dialog.style.backgroundColor = ''
    // 页面往左让位和侧栏滑入同一刻开始
    pageRoot()?.style.removeProperty('transform')
    document.documentElement.classList.toggle('settings-aside', aside.value)
    const slide = pane.animate([{ transform: OFFSCREEN }, { transform: 'none' }], ENTER)
    motion = [slide, dialog.animate([{ backgroundColor: 'transparent' }, { backgroundColor: backdrop }], { duration: 300, easing: 'ease' })]
    slide.finished.then(() => {
      motion = []
      done()
    }, () => {})
  })
}

const onLeave = (el: Element, done: () => void) => {
  const dialog = el as HTMLDialogElement
  const pane = dialog.querySelector<HTMLElement>('.pane')
  // 还没滑到位就关：从当前位置往回滑
  const from = pane ? getComputedStyle(pane).transform : 'none'
  const backdrop = getComputedStyle(dialog).backgroundColor
  const app = pageRoot()
  const pageFrom = app ? getComputedStyle(app).transform : 'none'
  stopMotion()
  releasePage()
  app?.style.removeProperty('transform')
  if (!pane || reducedMotion.matches) {
    document.documentElement.classList.remove('settings-aside')
    done()
    return
  }
  // 页面从当前位置回原位，关掉 #app 的 CSS 过渡，免得两套动画叠在一起
  if (app && pageFrom !== 'none') app.style.transition = 'none'
  document.documentElement.classList.remove('settings-aside')
  const slide = pane.animate([{ transform: from === 'none' ? 'none' : from }, { transform: OFFSCREEN }], { ...LEAVE, fill: 'forwards' })
  motion = [slide, dialog.animate([{ backgroundColor: backdrop }, { backgroundColor: 'transparent' }], { ...LEAVE, fill: 'forwards' })]
  if (app && pageFrom !== 'none') {
    const shift = app.animate([{ transform: pageFrom }, { transform: 'none' }], LEAVE)
    appShift = shift
    shift.finished.then(() => {
      if (appShift !== shift) return
      appShift = null
      app.style.transition = ''
    }, () => {})
  }
  slide.finished.then(() => {
    motion = []
    done()
  }, () => done())
}

let returnFocus: HTMLElement | null = null

watch(
  () => uiStore.isSettingsModalOpen,
  (open) => {
    if (open) {
      returnFocus = document.activeElement as HTMLElement | null
      before = JSON.parse(JSON.stringify(settingsStore.$state))
      section.value = 'me'
      aside.value = WIDE.matches
      fillForm()
      readUnreadToggles()
      // settings-aside（页面左移让位）在 onEnter 里、侧栏真正开始滑的那一刻再加，在 onLeave 里和侧栏滑出同一刻去掉
    }
  },
)

const onAfterLeave = () => {
  returnFocus?.focus?.({ preventScroll: true })
  returnFocus = null
}

const close = async (options: { silent?: boolean } = {}) => {
  if (!uiStore.isSettingsModalOpen) return
  uiStore.closeSettingsModal()
  await applyNow()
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

// 浏览器在极少数情况下会绕过 cancel 直接关闭 dialog，这时同步状态
const onNativeClose = () => {
  if (uiStore.isSettingsModalOpen) void close()
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && uiStore.isSettingsModalOpen) {
    event.preventDefault()
    void close()
  }
}
const onWideChange = (e: MediaQueryListEvent) => {
  if (!uiStore.isSettingsModalOpen) return
  aside.value = e.matches
  document.documentElement.classList.toggle('settings-aside', e.matches)
}
onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  WIDE.addEventListener('change', onWideChange)
})
onUnmounted(() => {
  stopFlush()
  window.removeEventListener('keydown', onKeydown)
  WIDE.removeEventListener('change', onWideChange)
  releasePage()
  pageRoot()?.style.removeProperty('transform')
  document.documentElement.classList.remove('settings-aside')
})

// --- 分区导航：选中项一块浅底，强调色竖条拉长后收到新位置 ---
let indicatorTop: number | null = null
const INDICATOR_HEIGHT = 16

const moveIndicator = (animate: boolean) => {
  const nav = navRef.value
  const ind = indRef.value
  const button = nav?.querySelector<HTMLElement>('button.active')
  if (!nav || !ind || !button) return
  const to = button.offsetTop + (button.offsetHeight - INDICATOR_HEIGHT) / 2
  const from = indicatorTop
  indicatorTop = to
  ind.style.top = `${to}px`
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!animate || from === null || from === to || reduced || !ind.animate) return
  ind.animate(
    [
      { top: `${from}px`, height: `${INDICATOR_HEIGHT}px` },
      { top: `${Math.min(from, to)}px`, height: `${Math.abs(to - from) + INDICATOR_HEIGHT}px`, offset: 0.5 },
      { top: `${to}px`, height: `${INDICATOR_HEIGHT}px` },
    ],
    { duration: 340, easing: 'cubic-bezier(0.17, 0.84, 0.44, 1)' },
  )
}

const selectSection = (id: SectionId) => {
  if (section.value === id) return
  section.value = id
  if (contentRef.value) contentRef.value.scrollTop = 0
  void nextTick(() => moveIndicator(true))
}

const onNavKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const index = SECTIONS.findIndex((s) => s.id === section.value)
  const step = event.key === 'ArrowDown' ? 1 : -1
  const next = SECTIONS[(index + step + SECTIONS.length) % SECTIONS.length]
  selectSection(next.id)
  void nextTick(() =>
    navRef.value?.querySelector<HTMLElement>(`button[data-section="${next.id}"]`)?.focus(),
  )
}

// --- 备份 ---
function downloadBackup(backup: BackupFile) {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName()
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const exportBackup = async () => {
  await applyNow()
  downloadBackup(createBackup(await inlineImages(settingsStore.$state), shortcutsStore.shortcuts, readLaterStore.items))
}

const importBackup = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const parsed = parseBackup(await file.text())
  if (!parsed.ok) {
    toastStore.show(parsed.error)
    return
  }
  await close({ silent: true })
  const previousSettings = JSON.parse(JSON.stringify(settingsStore.$state))
  const previousShortcuts = shortcutsStore.shortcuts.slice()
  const previousReadLater = readLaterStore.items.slice()
  const ok =
    (await settingsStore.applySettings(parsed.settings)) && (await shortcutsStore.replaceAll(parsed.shortcuts))
  if (!ok) return
  if (parsed.readLater) await readLaterStore.replaceAll(parsed.readLater)
  toastStore.show(`已导入备份，共 ${parsed.shortcuts.length} 个快捷方式`, {
    actionLabel: '撤销',
    duration: 8000,
    action: () => {
      void settingsStore.applySettings(previousSettings)
      void shortcutsStore.replaceAll(previousShortcuts)
      if (parsed.readLater) void readLaterStore.replaceAll(previousReadLater)
    },
  })
}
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

.pnav {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;

  button {
    display: flex;
    align-items: center;
    gap: 14px;
    height: 38px;
    padding: 0 14px;
    border: none;
    border-radius: 12px;
    corner-shape: superellipse(1.5);
    background: none;
    font-family: inherit;
    font-size: 14px;
    font-weight: 500;
    color: var(--text-primary-color);
    text-align: left;
    cursor: default;
    transition:
      background-color 0.1s ease,
      margin 0.08s ease,
      transform 0.08s ease;

    &:hover,
    &.active {
      background-color: var(--context-menu-hover-bg-color);
    }

    &.active:hover {
      background-color: var(--shortcut-item-hover-bg-color);
    }

    // 和右键菜单里的一项按下时一样
    &:active {
      margin: 0 -2px;
      transform: scale(0.94);
    }

    &:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: -2px;
    }
  }
}

.pnav-indicator {
  position: absolute;
  left: 5px;
  top: 0;
  z-index: 1;
  width: 3px;
  height: 16px;
  border-radius: 2px;
  background-color: var(--accent-color);
  pointer-events: none;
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

  .pnav {
    flex-direction: row;
    overflow-x: auto;
  }

  .pnav-indicator {
    display: none;
  }

  .pmain {
    border-radius: 40px 40px 0 0;
  }
}

.btn--secondary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

label.btn {
  cursor: default;
}

.accent-swatches {
  display: flex;
  gap: 12px;
}

.accent-swatch {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  cursor: default;

  i {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--swatch-color);
    box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.15);
    transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  &:hover i {
    transform: scale(1.08);
  }

  // 跟随背景：色块中间一个背景色的小点
  &.is-auto i::after {
    content: '';
    display: block;
    width: 10px;
    height: 10px;
    margin: 10px;
    border-radius: 50%;
    background: var(--modal-bg-color, #fff);
  }

  &.active::before {
    content: '';
    position: absolute;
    inset: 3px;
    border-radius: 50%;
    border: 2px solid var(--swatch-color);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: 1px;
  }
}

.greeting-tokens {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;

  // 小一号的次要按钮：同样的底边，按下时同样往下沉
  .token-chip {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--button-secondary-under);
    border-bottom-width: 2px;
    border-radius: 14px;
    corner-shape: superellipse(1.5);
    background: var(--button-secondary-bg-color);
    color: var(--text-primary-color);
    font-family: inherit;
    font-size: 12.5px;
    cursor: default;
    transition:
      background-color 0.15s ease,
      margin 0.05s ease,
      height 0.05s ease,
      border-bottom-width 0.05s ease;

    &::before {
      content: '+ ';
      color: var(--text-secondary-color);
    }

    &:hover {
      background: var(--button-secondary-hover-bg-color);
    }

    &:active {
      margin-top: 2px;
      height: 26px;
      border-bottom-width: 1px;
      background: var(--button-secondary-active-bg-color);
    }

    &:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: 2px;
    }
  }

}


.slider-value {
  color: var(--text-secondary-color);
  font-variant-numeric: tabular-nums;
}

// 滑块：WinUI 的样式，细轨道，走过的一段填强调色；圆钮中间是强调色的圆点，悬停变大、按住变小
.slider {
  display: block;
  width: 100%;
  height: 24px;
  margin: 0;
  background: transparent;
  appearance: none;
  cursor: default;

  &::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 2px;
    background: linear-gradient(
      to right,
      var(--accent-color) var(--fill),
      color-mix(in srgb, var(--text-primary-color) 28%, transparent) var(--fill)
    );
  }

  &::-webkit-slider-thumb {
    width: 20px;
    height: 20px;
    margin-top: -8px;
    border-radius: 50%;
    appearance: none;
    background: var(--accent-color);
    box-shadow:
      inset 0 0 0 5px var(--control-raised-bg-color),
      0 0 0 1px var(--control-raised-border-color),
      var(--shadow-thumb);
    transition: box-shadow 0.12s ease;
  }

  &:hover::-webkit-slider-thumb {
    box-shadow:
      inset 0 0 0 4px var(--control-raised-bg-color),
      0 0 0 1px var(--control-raised-border-color),
      var(--shadow-thumb);
  }

  &:active::-webkit-slider-thumb {
    box-shadow:
      inset 0 0 0 6px var(--control-raised-bg-color),
      0 0 0 1px var(--control-raised-border-color),
      var(--shadow-thumb);
  }

  &:focus-visible {
    outline: none;

    &::-webkit-slider-thumb {
      box-shadow:
        inset 0 0 0 5px var(--control-raised-bg-color),
        0 0 0 2px var(--accent-color);
    }
  }
}


.color-input {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;

  &::-webkit-color-swatch-wrapper {
    padding: 2px;
  }

  &::-webkit-color-swatch {
    border: none;
    border-radius: 6px;
  }

  // 和强调色的色块一样
  &:focus-visible {
    outline: 2px solid var(--accent-color);
    outline-offset: 1px;
  }
}

.color-hex {
  font-family: monospace;
  font-size: 12px;
  color: var(--text-secondary-color);
}

.bg-online-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 12px;
}

.bg-online-preview {
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 10px;
  corner-shape: superellipse(1.5);
  object-fit: cover;
}

.bg-online-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  font-size: 12.5px;
  line-height: 1.5;
}

.bg-online-title {
  color: var(--text-primary-color);
  font-weight: 600;
}

.bg-online-copyright {
  color: var(--text-secondary-color);
}


// ===== 新版面：分组 + 行 =====
.sgroup {
  margin-bottom: 24px;
}

.sgroup-title {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary-color);
}

.row-avatar {
  width: 40px;
  height: 40px;
  margin: -2px 0;
  border-radius: 16px;
  corner-shape: superellipse(1.5);
  object-fit: cover;
}

.row-lead-space {
  width: 20px;
  flex: none;
}

.row-thumb {
  flex: none;
  width: 56px;
  height: 36px;
  border-radius: 8px;
  corner-shape: superellipse(1.5);
  object-fit: cover;

  &.is-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary-color);
    background: var(--settings-well-bg);
  }
}

.row-input {
  height: 36px;
  padding-left: 14px;
}

.row-summary {
  font-size: 13px;
  color: var(--text-secondary-color);
}

.row-status {
  display: block;
  margin-top: 4px;

  &.is-error {
    color: var(--danger-color);
  }
}

.btn--row {
  height: 32px;
  padding: 0 14px;
  font-size: 13px;
  white-space: nowrap;
  text-decoration: none;

  &:active {
    height: 30px;
  }
}

.srow-ctrl .slider {
  width: 140px;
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

// 收藏的壁纸：一排小缩略图，悬停出现取消收藏的叉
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

.srow-ctrl .slider-value {
  min-width: 34px;
  text-align: right;
  font-size: 13px;
}

.srow-ctrl .color-hex {
  font-size: 12px;
}

.pcont :deep(.srow-body) .accent-swatches {
  gap: 4px;
  margin-left: -7px;
}

.bg-online-card {
  margin-top: 2px;
}

.bg-online-preview.is-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--text-secondary-color);
  background: var(--settings-well-bg);
}

.bg-online-info {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}

.bg-online-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

// 主题的图示：三张小预览，浅色、深色、半边浅半边深
.theme-tiles {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  padding-top: 4px;
}

.theme-tile {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 12.5px;
  color: var(--text-primary-color);
  cursor: default;

  &:focus-visible {
    outline: none;
  }

  &.active .theme-name {
    font-weight: 600;
  }
}

// 选中：缩略图外面隔 2px 一圈强调色描边，右上角一个强调色圆底的对勾，和强调色色块的选中是同一种画法。
// 描边和对勾都画在缩略图外层，不会被里面的预览图盖住（以前描边画在里侧，被预览图的两半盖掉了）
.theme-thumb {
  position: relative;
  display: block;
  height: 62px;
  border-radius: 12px;
  corner-shape: superellipse(1.5);

  // 缩略图自己的细边：半透明，浅色深色的预览放在哪种面板上都看得出边
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    corner-shape: superellipse(1.5);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary-color) 12%, transparent);
    pointer-events: none;
    transition: box-shadow 0.12s ease;
  }

  // 外面一圈：平时透明，悬停浅浅一圈，选中强调色，键盘聚焦文字色
  &::after {
    content: '';
    position: absolute;
    inset: -4px;
    border-radius: 16px;
    corner-shape: superellipse(1.5);
    box-shadow: 0 0 0 2px transparent;
    pointer-events: none;
    transition: box-shadow 0.15s ease;
  }

  .theme-tile:hover &::before {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-primary-color) 28%, transparent);
  }

  .theme-tile:focus-visible &::after {
    box-shadow: 0 0 0 2px var(--text-primary-color);
  }

  .theme-tile.active &::after {
    box-shadow: 0 0 0 2px var(--accent-color);
  }
}

.tt-clip {
  display: flex;
  height: 100%;
  border-radius: inherit;
  corner-shape: superellipse(1.5);
  overflow: hidden;
}

.theme-check {
  position: absolute;
  top: -6px;
  right: -6px;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--accent-color);
  color: var(--button-primary-text-color);
  box-shadow: 0 0 0 2px var(--settings-card-bg, var(--modal-bg-color));
  opacity: 0;
  transform: scale(0.6);
  transition:
    opacity 0.15s ease,
    transform 0.2s cubic-bezier(0.17, 0.84, 0.44, 1);

  .theme-tile.active & {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .theme-thumb::before,
  .theme-thumb::after,
  .theme-check {
    transition: none;
  }
}

.tt-half {
  position: relative;
  flex: 1;
  overflow: hidden;

  i {
    position: absolute;
    display: block;
  }

  // 都画成整张的样子，只露出一半
  .tt-dot {
    top: 13px;
    left: 50%;
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  .tt-bar {
    top: 27px;
    left: 18%;
    width: 64%;
    height: 9px;
    border-radius: 5px;
  }

  .tt-row {
    top: 43px;
    left: 26%;
    width: 48%;
    height: 6px;
    border-radius: 2px;
  }
}

.tt-light {
  background: #f9fafb;

  .tt-dot { background: #c9ccd1; }
  .tt-bar { background: #fff; box-shadow: 0 0 0 0.5px #d2d3d6; }
  .tt-row { background: repeating-linear-gradient(90deg, #dfe1e5 0 6px, transparent 6px 10px); }
}

.tt-dark {
  background: #202124;

  .tt-dot { background: #5f6368; }
  .tt-bar { background: #303134; }
  .tt-row { background: repeating-linear-gradient(90deg, #4a4c50 0 6px, transparent 6px 10px); }
}

// 一个预览由两半拼成：浅色只显示左半边那张整图的全部，深色同理，跟随系统各露一半
.theme-tile.is-light .tt-dark,
.theme-tile.is-dark .tt-light {
  display: none;
}

.theme-tile.is-system .tt-half i {
  left: auto;
}

.theme-tile.is-system .tt-light {
  .tt-dot { right: -4.5px; }
  .tt-bar { right: -64%; width: 128%; }
  .tt-row { right: -48%; width: 96%; }
}

.theme-tile.is-system .tt-dark {
  .tt-dot { left: -4.5px; }
  .tt-bar { left: -64%; width: 128%; }
  .tt-row { left: -48%; width: 96%; }
}

.theme-tile:not(.is-system) .tt-dot {
  transform: translateX(-50%);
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
