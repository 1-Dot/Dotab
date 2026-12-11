import { NAME_CORRECTIONS } from '../data/nameCorrections'

// 从网址猜一个快捷方式名字：www.google.com -> Google，zhihu.com -> 知乎
export function nameFromUrl(input: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input)
    const hostname = url.hostname.replace(/^www\./, '')
    const key = hostname.split('.')[0].toLowerCase()
    if (!key) return null
    return NAME_CORRECTIONS[key] ?? key.charAt(0).toUpperCase() + key.slice(1)
  } catch {
    return null
  }
}
