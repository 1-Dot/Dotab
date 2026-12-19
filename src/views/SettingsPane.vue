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
                  <div class="settings-section">
                    <div class="avatar-section">
                      <img :src="form.avatarUrl" alt="头像" class="avatar-preview" draggable="false" />
                      <div class="avatar-actions">
                        <label class="btn btn--secondary">
                          <FluentIcon name="arrow_upload" :size="20" /> 更换头像
                          <input type="file" accept="image/*" class="visually-hidden-input" @change="handleAvatarUpload" />
                        </label>
                        <button v-if="form.avatarUrl !== DEFAULT_AVATAR" type="button" class="btn btn--secondary"
                          @click="form.avatarUrl = DEFAULT_AVATAR">
                          重置
                        </button>
                      </div>
                    </div>
                  </div>
                  <div class="settings-section">
                    <div class="form-group">
                      <input ref="greetingInputRef" v-model="form.greeting" type="text" class="input-field"
                        placeholder="欢迎消息" aria-label="欢迎消息" />
                      <FluentIcon name="chat" :size="20" class="input-icon" />
                    </div>
                    <!-- 问候语可以按时段变：点一下把占位符插到光标处 -->
                    <div class="greeting-tokens">
                      <button v-for="item in GREETING_TOKENS" :key="item.token" type="button" class="token-chip"
                        :title="'插入 ' + item.token" @click="insertToken(item.token)">{{ item.label }}</button>
                      <span v-if="greetingPreview" class="token-preview">现在显示：{{ greetingPreview }}</span>
                    </div>
                  </div>
                </section>

                <section v-else-if="section === 'look'" key="look">
                  <h3>外观</h3>
                  <div class="settings-section">
                    <span class="section-label">主题</span>
                    <div class="segmented" role="radiogroup" aria-label="主题">
                      <button v-for="mode in THEME_MODES" :key="mode.value" type="button" role="radio"
                        :aria-checked="form.themeMode === mode.value" :class="{ active: form.themeMode === mode.value }"
                        @click="form.themeMode = mode.value">{{ mode.label }}</button>
                    </div>
                  </div>
                  <div class="settings-section">
                    <span class="section-label">强调色</span>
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
                  </div>
                  <div class="settings-section">
                    <label class="switch-row">
                      <input v-model="form.entranceAnimation" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">入场动画</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                  </div>
                  <div class="settings-section">
                    <label class="switch-row">
                      <input v-model="form.focusSearchOnOpen" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">新标签页打开时光标进搜索框 <span class="experimental">实验</span></span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <p v-if="form.focusSearchOnOpen" class="section-note">打开新标签页时会换一次标签页，地址栏会显示扩展地址。下次打开新标签页时生效。</p>
                  </div>
                  <div class="settings-section">
                    <label class="switch-row">
                      <input v-model="form.switchToOpenTab" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">网站已经开着时，点快捷方式切过去</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <p v-if="form.switchToOpenTab" class="section-note">开着的网站图标下面有一道短横。按住 Alt 点击仍在当前页打开。</p>
                  </div>
                  <div class="settings-section check-list">
                    <span class="section-label">快捷方式上显示未读数</span>
                    <template v-for="item in unreadToggles" :key="item.id">
                      <label class="switch-row">
                        <input :checked="item.on.value" type="checkbox" role="switch" class="switch-input" @change="item.toggle" />
                        <span class="switch-label">{{ item.label }}</span>
                        <span class="switch" aria-hidden="true"></span>
                      </label>
                      <p v-if="item.on.value" class="section-note unread-note">{{ item.note }}</p>
                    </template>
                    <p v-if="unreadToggles.some((item) => item.on.value)" class="section-note">用你在 Chrome 里已经登录的账号查，不用另外登录。</p>
                  </div>
                  <div class="settings-section">
                    <span class="section-label">打开动画 <span class="experimental">实验</span></span>
                    <div class="segmented" role="radiogroup" aria-label="打开动画">
                      <button v-for="opt in OPEN_ANIMATIONS" :key="opt.value" type="button" role="radio"
                        :aria-checked="form.openAnimation === opt.value"
                        :class="{ active: form.openAnimation === opt.value }"
                        @click="form.openAnimation = opt.value">{{ opt.label }}</button>
                    </div>
                    <p v-if="form.openAnimation !== 'off'" class="section-note">点快捷方式时播放。淡出在动画开始时就加载网页；展开等窗口快铺满才加载，晚大约 0.3 秒，好让动画看完整。按住 Ctrl 或中键打开新标签页、或切到已开着的标签页时不播。</p>
                  </div>
                  <div class="settings-section">
                    <div class="select-row select-row--flush">
                      <span class="section-label">占位文字动画 <span class="experimental">实验</span></span>
                      <DSelect v-model="form.placeholderMorph" :options="PLACEHOLDER_MORPH_OPTIONS" aria-label="占位文字动画" />
                    </div>
                    <p v-if="form.placeholderMorph !== 'off'" class="section-note">点进搜索框时，占位文字收成光标；框里还是空的时候离开，再从光标展开回来。</p>
                  </div>
                </section>

                <section v-else-if="section === 'bg'" key="bg">
                  <h3>背景</h3>
                  <div class="settings-section">
                    <div class="segmented" role="radiogroup" aria-label="背景">
                      <button v-for="opt in BG_TYPES" :key="opt.value" type="button" role="radio"
                        :aria-checked="form.bgType === opt.value" :class="{ active: form.bgType === opt.value }"
                        @click="form.bgType = opt.value">{{ opt.label }}</button>
                    </div>
                  </div>

                  <div v-if="form.bgType === 'color'" class="settings-section bg-color-dual">
                    <label class="bg-color-item">
                      <span class="bg-color-label">浅色背景</span>
                      <span class="bg-color-row">
                        <input v-model="form.bgLight" type="color" class="color-input" />
                        <span class="color-hex">{{ form.bgLight }}</span>
                      </span>
                    </label>
                    <label class="bg-color-item">
                      <span class="bg-color-label">深色背景</span>
                      <span class="bg-color-row">
                        <input v-model="form.bgDark" type="color" class="color-input" />
                        <span class="color-hex">{{ form.bgDark }}</span>
                      </span>
                    </label>
                  </div>

                  <div v-if="form.bgType === 'image'" class="settings-section bg-image-section">
                    <label class="switch-row">
                      <input v-model="form.bgImageSeparate" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">分别设置浅色和深色背景图</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <div class="bg-image-cards">
                      <div v-for="slot in imageSlots" :key="slot.target" class="bg-image-card">
                        <span v-if="slot.label" class="bg-color-label">{{ slot.label }}</span>
                        <label class="btn btn--secondary">
                          <FluentIcon name="arrow_upload" :size="20" /> 选择图片
                          <input type="file" accept="image/*" class="visually-hidden-input"
                            @change="(e) => handleBgImageUpload(e, slot.target)" />
                        </label>
                        <img v-if="slot.value" :src="slot.value" alt="" class="bg-image-preview" draggable="false" />
                      </div>
                    </div>
                  </div>

                  <div v-if="form.bgType === 'online'" class="settings-section">
                    <span class="section-label">来源</span>
                    <div class="segmented" role="radiogroup" aria-label="在线壁纸来源">
                      <button v-for="opt in ONLINE_SOURCES" :key="opt.value" type="button" role="radio"
                        :aria-checked="form.bgOnline === opt.value" :class="{ active: form.bgOnline === opt.value }"
                        @click="pickOnlineSource(opt.value)">{{ opt.label }}</button>
                    </div>
                    <p class="section-note">{{ onlineNote }}</p>
                    <div v-if="onlinePreview" class="bg-online-card">
                      <img :src="onlinePreview.src" alt="" class="bg-online-preview" />
                      <div class="bg-online-info">
                        <span v-if="onlinePreview.title" class="bg-online-title">{{ onlinePreview.title }}</span>
                        <span v-if="onlinePreview.copyright" class="bg-online-copyright">{{ onlinePreview.copyright }}</span>
                        <a v-if="onlinePreview.link" :href="onlinePreview.link" target="_blank" rel="noopener noreferrer"
                          class="bg-online-link">了解这张图</a>
                      </div>
                    </div>
                    <p v-else class="section-note">正在取图…</p>
                    <p v-if="onlinePreview?.fallback" class="section-note">Windows 聚焦暂时没拿到图，先显示必应每日壁纸，过一会儿会再试。</p>
                    <button v-if="form.bgOnline === 'spotlight' && onlinePreview && !onlinePreview.fallback" type="button"
                      class="btn btn--secondary bg-online-next" @click="askWallpaper('next')">
                      <FluentIcon name="arrow_shuffle" :size="20" /> 换一张
                    </button>
                  </div>

                  <div v-if="form.bgType === 'image' || form.bgType === 'online'" class="settings-section">
                    <label class="switch-row">
                      <input v-model="form.backgroundOverlay" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">柔化背景图</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <p v-if="form.backgroundOverlay" class="section-note">图上盖一层上浓下淡的半透明底色，并且从上往下由糊到清，文字和图标更好认。</p>
                    <div v-if="form.backgroundOverlay" class="overlay-options">
                      <label class="switch-row">
                        <input v-model="form.overlayAdaptive" type="checkbox" role="switch" class="switch-input" />
                        <span class="switch-label">按图片明暗自动调整浓淡</span>
                        <span class="switch" aria-hidden="true"></span>
                      </label>
                      <p class="section-note overlay-note">{{ form.overlayAdaptive
                        ? '亮的图少盖一点，暗的或花的图多盖一点，让文字对比度够用。'
                        : '按原设计稿的浓淡盖，上面 85%，下面 50%。' }}</p>
                      <label v-for="item in overlaySliders" :key="item.key" class="slider-field">
                        <span class="slider-head">
                          <span>{{ item.label }}</span>
                          <span class="slider-value">{{ item.display(form[item.key]) }}</span>
                        </span>
                        <input v-model.number="form[item.key]" type="range" class="slider" :min="item.min" :max="item.max"
                          :step="item.step" :style="{ '--fill': `${((form[item.key] - item.min) / (item.max - item.min)) * 100}%` }"
                          @dblclick="form[item.key] = item.default" />
                      </label>
                      <p class="section-note">双击滑块恢复默认。模糊和 Figma 里的数值一致，原稿是 64。</p>
                      <label class="check-row">
                        <input v-model="form.wallpaperEntrance" type="checkbox" class="check-input" />
                        <span class="check-box" aria-hidden="true"><FluentIcon name="checkmark" :size="12" filled /></span>
                        <span>壁纸入场动画</span>
                      </label>
                      <p class="section-note overlay-note">打开新标签页时，壁纸从稍大一点缩回原位，同时由糊变清。关掉入场动画时也不播。</p>
                    </div>
                  </div>

                  <button v-if="form.bgType !== 'default'" type="button" class="btn btn--secondary bg-reset-btn"
                    @click="form.bgType = 'default'">
                    <FluentIcon name="arrow_clockwise" :size="20" /> 重置背景
                  </button>
                </section>

                <section v-else-if="section === 'search'" key="search">
                  <h3>搜索</h3>
                  <div class="settings-section check-list">
                    <span class="section-label">搜索框下面的推荐</span>
                    <label class="switch-row">
                      <input v-model="form.suggest.engine" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">搜索引擎联想</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <div v-if="form.suggest.engine" class="select-row">
                      <span>联想来源</span>
                      <DSelect v-model="form.suggest.source" :options="suggestSourceOptions" aria-label="联想来源" />
                    </div>
                    <label class="switch-row">
                      <input v-model="form.suggest.tabs" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">已打开的标签页</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <label class="switch-row">
                      <input v-model="form.suggest.devices" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">其他设备上的标签页（要在 Chrome 里登录并开启同步）</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <label class="switch-row">
                      <input v-model="form.suggest.bookmarks" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">收藏夹</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <label class="switch-row">
                      <input v-model="form.suggest.history" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">浏览过的网页</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <label class="switch-row">
                      <input v-model="form.suggest.autofill" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">自动补全常去的网址</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <label class="switch-row">
                      <input v-model="form.suggest.learnPicks" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">记住我选过的网页，同样的开头下次排第一</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                    <button v-if="form.suggest.learnPicks && pickCount" type="button" class="btn btn--secondary picks-clear"
                      @click="clearPicks">清除记住的 {{ pickCount }} 条</button>
                  </div>
                  <div class="settings-section check-list">
                    <span class="section-label">打开链接</span>
                    <label class="switch-row">
                      <input v-model="form.suggest.stripTracking" type="checkbox" role="switch" class="switch-input" />
                      <span class="switch-label">去掉链接里的跟踪参数（utm_、fbclid 等）</span>
                      <span class="switch" aria-hidden="true"></span>
                    </label>
                  </div>
                </section>

                <section v-else-if="section === 'data'" key="data">
                  <h3>数据</h3>
                  <div class="settings-section data-actions">
                    <button type="button" class="btn btn--secondary" @click="exportBackup">
                      <FluentIcon name="arrow_download" :size="20" /> 导出备份
                    </button>
                    <label class="btn btn--secondary">
                      <FluentIcon name="arrow_upload" :size="20" /> 从文件导入
                      <input type="file" accept="application/json,.json" class="visually-hidden-input"
                        @change="importBackup" />
                    </label>
                  </div>
                  <div class="settings-section">
                    <span class="section-label">同步</span>
                    <SyncSetting />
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
  type PlaceholderMorph,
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
import SyncSetting from '../components/settings/SyncSetting.vue'
import { autoAccent } from '../composables/useAutoAccent'
import { GREETING_TOKENS, hasGreetingTokens, renderGreeting } from '../utils/greeting'
import { onPageHide } from '../utils/pageHide'
import { backupFileName, createBackup, parseBackup, type BackupFile } from '../utils/backup'
import { BILI_ORIGINS } from '../model/biliUnread'
import { SITES } from '../model/siteUnread'
import { BILI_NOTIFY_KEY } from '../data/storageKeys'
import { SPOTLIGHT_ORIGINS } from '../model/wallpaper'
import { askWallpaper, shownWallpaper } from '../wallpaper/page'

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
// 点进搜索框时占位文字收成光标的几种做法
const PLACEHOLDER_MORPH_OPTIONS: { value: PlaceholderMorph; label: string }[] = [
  { value: 'off', label: '关（直接消失）' },
  { value: 'squeeze', label: '压扁成光标' },
  { value: 'rewind', label: '倒着擦掉' },
  { value: 'highlight', label: '选中后收拢' },
  { value: 'dot', label: '收成一个点' },
  { value: 'drift', label: '飘走淡出' },
]
type BgFormType = 'default' | 'color' | 'image' | 'online'
type OnlineSource = 'bing' | 'spotlight'
const BG_TYPES: { value: BgFormType; label: string }[] = [
  { value: 'default', label: '默认' },
  { value: 'color', label: '纯色' },
  { value: 'image', label: '图片' },
  { value: 'online', label: '在线壁纸' },
]
const ONLINE_SOURCES: { value: OnlineSource; label: string }[] = [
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
  const toggle = (event: Event) => {
    const input = event.target as HTMLInputElement
    const want = input.checked
    const permissions = extensionApi()?.permissions
    if (!want) {
      on.value = false
      void setFlag(false)
      permissions?.remove(request).catch(() => undefined)
      return
    }
    // 开发模式里没有扩展 API，只切换开关
    if (!permissions) {
      on.value = true
      return
    }
    // 要在这次点击里直接调用，Chrome 才肯弹授权框
    permissions
      .request(request)
      .then(async (granted) => {
        if (!granted) {
          input.checked = false
          on.value = false
          toastStore.show(`没有拿到访问 ${options.name} 的权限，没打开`)
          return
        }
        on.value = true
        await setFlag(true)
      })
      .catch(() => {
        input.checked = false
        on.value = false
      })
  }
  return { id: options.id, label: options.label, note: options.note, on, read, toggle }
}
const unreadToggles = [
  makeUnreadToggle({
    id: 'bili',
    label: 'B站',
    note: '回复、@、赞、系统通知和关注的人的私信，大约每分钟查一次。点数字打开消息中心。',
    name: 'B站',
    notifyKey: BILI_NOTIFY_KEY,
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
    note: '未读通知，大约两分钟查一次，数不出条数时只显示一个点。点它打开通知页。',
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
  placeholderMorph: 'off' as PlaceholderMorph,
  focusSearchOnOpen: false,
  switchToOpenTab: true,
  backgroundOverlay: true,
  overlayAdaptive: true,
  overlayStrength: 100,
  overlayBlur: 64,
  wallpaperEntrance: true,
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
    placeholderMorph: s.placeholderMorph,
    focusSearchOnOpen: s.focusSearchOnOpen,
    switchToOpenTab: s.switchToOpenTab,
    backgroundOverlay: s.backgroundOverlay,
    overlayAdaptive: s.overlayAdaptive,
    overlayStrength: s.overlayStrength,
    overlayBlur: s.overlayBlur,
    wallpaperEntrance: s.wallpaperEntrance,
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
  if (!shown) return null
  const entry = shown.entry
  // 显示的要和选的来源对得上（选聚焦时，拿不到图用的必应替补也算）
  const matches =
    form.bgOnline === 'bing' ? entry.source === 'bing' && !entry.fallback : entry.source === 'spotlight' || entry.fallback
  return matches ? { src: shown.src, ...entry } : null
})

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
    placeholderMorph: form.placeholderMorph,
    focusSearchOnOpen: form.focusSearchOnOpen,
    switchToOpenTab: form.switchToOpenTab,
    backgroundOverlay: form.backgroundOverlay,
    overlayAdaptive: form.overlayAdaptive,
    overlayStrength: form.overlayStrength,
    overlayBlur: form.overlayBlur,
    wallpaperEntrance: form.wallpaperEntrance,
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
  void shrinkAvatar(file).then((url) => (form.avatarUrl = url)).catch(() => undefined)
}

const imageSlots = computed(() =>
  form.bgImageSeparate
    ? [
        { target: 'light' as const, label: '浅色背景图', value: form.bgImageLight },
        { target: 'dark' as const, label: '深色背景图', value: form.bgImageDark },
      ]
    : [{ target: 'both' as const, label: '', value: form.bgImageLight }],
)

const handleBgImageUpload = (event: Event, target: 'light' | 'dark' | 'both') => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  // 存之前缩到屏幕的实际像素，原图太大会拖慢每次打开和同步
  void shrinkBackground(file)
    .then((result) => {
      if (!isImage(result)) return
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
const OFFSCREEN = 'translateX(calc(-100% - 24px))'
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

// 关闭时页面左移回原位也用 JS 驱动，和侧栏滑出同一刻开始、同一时长和曲线。
// 以前是删掉 settings-aside 后交给 #app 的 CSS 过渡（420ms 先快后慢），侧栏却是 240ms 先慢后快，两边对不上。
let appShift: Animation | null = null

const pageRoot = () => document.getElementById('app')

// 关到一半又打开：把页面定在当前位置，交回 CSS 过渡从这里接着往右让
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
    // 页面往右让位和侧栏滑入同一刻开始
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
      // settings-aside（页面右移让位）在 onEnter 里、侧栏真正开始滑的那一刻再加，在 onLeave 里和侧栏滑出同一刻去掉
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
  downloadBackup(createBackup(settingsStore.$state, shortcutsStore.shortcuts, readLaterStore.items))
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
  left: 12px;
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
    transition: background-color 0.1s ease;

    &:hover,
    &.active {
      background-color: var(--context-menu-hover-bg-color);
    }

    &.active:hover,
    &:active {
      background-color: var(--shortcut-item-hover-bg-color);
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
  transition: background-color 0.15s ease;

  &:hover {
    background-color: var(--context-menu-hover-bg-color);
  }

  &:active {
    background-color: var(--shortcut-item-hover-bg-color);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-color);
  }
}

.pcont {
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

// --- 以下控件和原来设置对话框里的一样 ---
.settings-section {
  margin-bottom: 20px;
}

.section-label {
  display: block;
  margin-bottom: 10px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary-color);
}

.avatar-section {
  display: flex;
  align-items: center;
  gap: 18px;

  .avatar-preview {
    width: 62px;
    height: 62px;
    border-radius: 25px;
    corner-shape: superellipse(1.5);
    object-fit: cover;
  }

  .avatar-actions {
    display: flex;
    gap: 8px;
    align-items: center;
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

.form-group {
  position: relative;
  height: 43px;

  .input-icon {
    position: absolute;
    top: 50%;
    left: 16px;
    transform: translateY(-50%);
    pointer-events: none;
  }

  .input-field {
    padding-left: 42px;
  }
}

.segmented {
  display: flex;
  padding: 3px;
  background: var(--input-bg-color);
  border-radius: 18px;
  corner-shape: superellipse(1.5);
  outline: 1px solid var(--input-border-color);
  outline-offset: -1px;

  button {
    flex: 1;
    padding: 6px 0;
    border: none;
    border-radius: 15px;
    corner-shape: superellipse(1.5);
    background: transparent;
    color: var(--text-secondary-color);
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    cursor: default;
    transition:
      background-color 0.2s ease,
      color 0.2s ease,
      box-shadow 0.2s ease;

    // 选中块是凸起的：浅色白块，深色比轨道亮
    &.active {
      background: var(--control-raised-bg-color);
      color: var(--text-primary-color);
      box-shadow: var(--shadow-control);
    }

    &:focus-visible {
      outline: 2px solid var(--accent-color);
      outline-offset: -2px;
    }
  }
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

  .token-chip {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--button-secondary-under);
    border-radius: 14px;
    corner-shape: superellipse(1.5);
    background: var(--button-secondary-bg-color);
    color: var(--text-primary-color);
    font-family: inherit;
    font-size: 12.5px;
    cursor: default;
    transition: background-color 0.12s ease, transform 0.08s ease;

    &::before {
      content: '+ ';
      color: var(--text-secondary-color);
    }

    &:hover {
      background: var(--button-secondary-hover-bg-color);
    }

    &:active {
      transform: scale(0.96);
    }
  }

  .token-preview {
    font-size: 12.5px;
    color: var(--text-secondary-color);
    margin-left: 4px;
  }
}

// 实验选项的小标记，和设置里其他标签同一套颜色
.experimental {
  margin-left: 6px;
  padding: 1px 7px;
  border-radius: 8px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--accent-color);
  background: color-mix(in srgb, var(--accent-color) 12%, transparent);
}

.section-note {
  margin: 8px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--text-secondary-color);
}


.check-list {
  display: flex;
  flex-direction: column;
  gap: 2px;

  .unread-note {
    margin: 0 0 4px;
  }

  .picks-clear {
    align-self: flex-start;
    margin: 4px 0 4px;
  }

  .section-label {
    margin-bottom: 4px;
  }
}

// 叠加层的细项：往里缩一级，开关仍和上面的对齐在右边
.overlay-options {
  margin: 6px 0 0 20px;

  .switch-row {
    margin-left: -30px;
    padding-left: 30px;
  }

  .overlay-note {
    margin: 0 0 6px;
  }
}

// 滑块：WinUI 的样式，细轨道，走过的一段填强调色；圆钮中间是强调色的圆点，悬停变大、按住变小
.slider-field {
  display: block;
  padding: 8px 0 2px;
}

.slider-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 4px;
  font-size: 13px;
  color: var(--text-primary-color);
}

.slider-value {
  color: var(--text-secondary-color);
  font-variant-numeric: tabular-nums;
}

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
      0 0 0 1px var(--input-border-color),
      var(--shadow-thumb);
    transition: box-shadow 0.12s ease;
  }

  &:hover::-webkit-slider-thumb {
    box-shadow:
      inset 0 0 0 4px var(--control-raised-bg-color),
      0 0 0 1px var(--input-border-color),
      var(--shadow-thumb);
  }

  &:active::-webkit-slider-thumb {
    box-shadow:
      inset 0 0 0 6px var(--control-raised-bg-color),
      0 0 0 1px var(--input-border-color),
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

.select-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 2px 0 6px 30px;
  font-size: 13px;
  color: var(--text-secondary-color);

  // 不挂在勾选项下面的一行：不缩进，标题和其他设置的标题一样
  &--flush {
    padding-left: 0;
    justify-content: space-between;

    .section-label {
      margin: 0;
    }
  }
}


.bg-color-dual {
  display: flex;
  gap: 12px;
}

.bg-color-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bg-color-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary-color);
}

.bg-color-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--input-bg-color);
  outline: 1px solid var(--input-border-color);
  outline-offset: -1px;
  border-radius: 12px;
  corner-shape: superellipse(1.5);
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
}

.color-hex {
  font-family: monospace;
  font-size: 12px;
  color: var(--text-secondary-color);
}

.bg-image-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bg-image-cards {
  display: flex;
  gap: 12px;
}

.bg-image-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.bg-image-preview {
  width: 100%;
  max-height: 100px;
  border-radius: 10px;
  corner-shape: superellipse(1.5);
  object-fit: cover;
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

.bg-online-link {
  align-self: flex-start;
  color: var(--accent-color);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.bg-online-next {
  margin-top: 12px;
  height: 34px;
  padding: 6px 14px;
  font-size: 12px;

  &:active {
    height: 32px;
  }
}

.bg-reset-btn {
  height: 34px;
  padding: 6px 14px;
  font-size: 12px;

  &:active {
    height: 32px;
  }
}

.data-actions {
  display: flex;
  gap: 8px;
}

</style>

<style lang="scss">
// 宽屏时页面往右让开半个侧栏，改动不被挡住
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
  transform: translateX(calc(min(660px, 100vw - 24px) / 2 + 6px));
}

@media (prefers-reduced-motion: reduce) {
  #app {
    transition: none;
  }
}
</style>
