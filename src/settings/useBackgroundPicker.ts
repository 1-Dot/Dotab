import { computed, nextTick, ref } from 'vue'
import { SPOTLIGHT_ORIGINS } from '../model/wallpaper'
import { useToastStore } from '../stores/toast'
import { shrinkBackground } from '../utils/imageResize'
import { saveImage } from '../utils/imageStore'
import type { OnlineSource, SettingsForm } from './form'

// 背景只用一个下拉框选：在线壁纸的两个来源直接并进来，和 Windows 11“个性化 > 背景”一样
const CHOICES = [
  { value: 'default', label: '默认' },
  { value: 'color', label: '纯色' },
  { value: 'image', label: '图片' },
  { value: 'bing', label: '必应每日壁纸' },
  { value: 'spotlight', label: 'Windows 聚焦' },
] as const
type Choice = (typeof CHOICES)[number]['value']

const ONLINE_NOTES: Record<OnlineSource, string> = {
  bing: '每天一张，跟必应首页同步，取 4K 原图后缩到你的屏幕大小存在这台电脑上，打开新标签页不用等网络。',
  spotlight: '每次打开新标签页换一张，是 Windows 锁屏和桌面“Windows 聚焦”用的图库。这个接口微软没有公开，偶尔拿不到图时先显示必应每日壁纸。',
}

const isImage = (value: string) => value.startsWith('data:') || value.startsWith('http')

export function useBackgroundPicker(form: SettingsForm) {
  const toastStore = useToastStore()

  // 必应用的 www.bing.com 本来就有权限；聚焦要先向 Chrome 要那几个网站的权限（会弹一次授权框）。
  // 已经选着聚焦再点一次也要一下：以前给的权限里没有新的图片地址（已经有的不会再弹框）
  const asking = ref(false)
  const askSpotlight = () => {
    const permissions = (globalThis as { chrome?: typeof chrome }).chrome?.permissions
    if (!permissions) {
      form.bgOnline = 'spotlight'
      return
    }
    asking.value = true
    // 要在这次点击里直接调用，Chrome 才肯弹授权框
    permissions
      .request({ origins: SPOTLIGHT_ORIGINS })
      .then((granted) => {
        if (granted) form.bgOnline = 'spotlight'
        else if (form.bgOnline !== 'spotlight') toastStore.show('没有拿到访问 Windows 聚焦的权限，还用必应每日壁纸')
      })
      .catch(() => undefined)
      // 等刚换的来源记进同一步撤销里，再算问完了
      .then(() => nextTick())
      .then(() => (asking.value = false))
  }

  const choice = computed<Choice>({
    get: () => (form.bgType === 'online' ? form.bgOnline : form.bgType),
    set: (value) => {
      if (value !== 'bing' && value !== 'spotlight') {
        form.bgType = value
        return
      }
      // 先切过去显示，聚焦没拿到权限时留在必应
      form.bgType = 'online'
      if (value === 'bing') form.bgOnline = 'bing'
      else askSpotlight()
    },
  })

  const note = computed(() => (form.bgType === 'online' ? ONLINE_NOTES[form.bgOnline] : undefined))

  // 存之前缩到屏幕的实际像素，再单独存好，设置里只写记号
  const upload = (file: File, target: 'light' | 'dark' | 'both') => {
    void shrinkBackground(file)
      .then(async (shrunk) => {
        if (!isImage(shrunk)) return
        const saved = await saveImage(shrunk)
        if (target !== 'dark') form.bgImageLight = saved
        if (target !== 'light') form.bgImageDark = saved
      })
      .catch(() => undefined)
  }

  return { choices: [...CHOICES], choice, note, asking, upload }
}
