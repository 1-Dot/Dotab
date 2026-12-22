import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { SETTINGS_KEY } from '../../data/storageKeys'
import { isImageRef } from '../../model/imageRef'
import { parseSettings, type SettingsState } from '../../model/settings'
import { useSettingsStore } from '../../stores/settings'
import { buildPayload, mergePayload } from '../syncPayload'
import { createBackup, parseBackup } from '../backup'
import { SETTINGS_BACKUP_KEY, cleanImages, inlineImages, isHeavyImage, moveImagesOut, readImage, saveImage } from '../imageStore'
import { initStorage, readJson, resetStorageForTests } from '../storage'

const big = (letter: string) => `data:image/webp;base64,${letter.repeat(200 * 1024)}`
const A = big('A')
const B = big('B')

function fakeChrome(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = { ...initial }
  const local = {
    get: vi.fn(async (keys: string[]) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]]))),
    set: vi.fn(async (items: Record<string, unknown>) => void Object.assign(data, JSON.parse(JSON.stringify(items)))),
    remove: vi.fn(async (keys: string[]) => keys.forEach((k) => delete data[k])),
    getKeys: vi.fn(async () => Object.keys(data)),
  }
  vi.stubGlobal('chrome', { storage: { local, onChanged: { addListener: () => undefined } } })
  return { data, local }
}

const settings = (patch: Partial<SettingsState> = {}) =>
  parseSettings({ backgroundLight: { type: 'image', value: A }, backgroundDark: { type: 'image', value: B }, accent: 'teal', ...patch })

const start = async (initial: Record<string, unknown>) => {
  const chrome = fakeChrome(initial)
  await initStorage([SETTINGS_KEY])
  return chrome
}

beforeEach(() => {
  resetStorageForTests()
  localStorage.clear()
  vi.stubGlobal('crypto', webcrypto)
  setActivePinia(createPinia())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetStorageForTests()
})

describe('搬出设置里的大图', () => {
  it('图单独存、设置里只剩记号，内容一个字不差，原来的整份设置留底', async () => {
    const old = settings()
    const { data } = await start({ [SETTINGS_KEY]: old })
    const moved = await moveImagesOut(parseSettings(readJson(SETTINGS_KEY)))
    expect(isImageRef(moved.backgroundLight.value)).toBe(true)
    expect(moved.backgroundLight.value).not.toBe(moved.backgroundDark.value)
    expect(await readImage(moved.backgroundLight.value)).toBe(A)
    expect(await readImage(moved.backgroundDark.value)).toBe(B)
    expect(moved.accent).toBe('teal')
    expect(data[SETTINGS_KEY]).toEqual(moved)
    expect(JSON.stringify(data[SETTINGS_KEY]).length).toBeLessThan(2000)
    expect((data[SETTINGS_BACKUP_KEY] as { settings: unknown }).settings).toEqual(old)
  })

  it('没有大图时什么都不写；搬过一次以后也不再写', async () => {
    const { local } = await start({ [SETTINGS_KEY]: settings({ backgroundLight: { type: 'color', value: '#fff' }, backgroundDark: { type: 'bing', value: '' } }) })
    await moveImagesOut(parseSettings(readJson(SETTINGS_KEY)))
    expect(local.set).not.toHaveBeenCalled()
  })

  it('存不下时原样保留设置里的那份', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const old = settings()
    const { data, local } = await start({ [SETTINGS_KEY]: old })
    local.set.mockRejectedValue(new Error('quota'))
    expect(await moveImagesOut(old)).toBe(old)
    expect(data[SETTINGS_KEY]).toEqual(old)
  })

  it('存进去、读回来对不上时不换成记号', async () => {
    const { local } = await start({ [SETTINGS_KEY]: settings() })
    const set = local.set.getMockImplementation()!
    local.set.mockImplementation(async (items) => {
      for (const key of Object.keys(items)) if (isImageRef(key)) items = { ...items, [key]: 'data:image/webp;base64,broken' }
      await set(items)
    })
    const moved = await moveImagesOut(settings())
    expect(moved.backgroundLight.value).toBe(A)
    expect(moved.backgroundDark.value).toBe(B)
  })

  it('单独存的那份丢了：从留底里补回来', async () => {
    const { data } = await start({ [SETTINGS_KEY]: settings() })
    const moved = await moveImagesOut(parseSettings(readJson(SETTINGS_KEY)))
    delete data[moved.backgroundLight.value]
    expect(await readImage(moved.backgroundLight.value)).toBe(A)
    expect(data[moved.backgroundLight.value]).toBe(A)
  })

  it('小图留在设置里', async () => {
    fakeChrome()
    const small = 'data:image/png;base64,AAAA'
    expect(isHeavyImage(small)).toBe(false)
    expect(await saveImage(small)).toBe(small)
  })
})

describe('用到图的别的地方', () => {
  it('备份里是图的内容，导入后又变回记号，图一样', async () => {
    const { data } = await start({ [SETTINGS_KEY]: settings() })
    const moved = await moveImagesOut(parseSettings(readJson(SETTINGS_KEY)))
    const text = JSON.stringify(createBackup(await inlineImages(moved), []))
    expect(text).not.toContain('dotab-image:')
    const parsed = parseBackup(text)
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.settings.backgroundLight.value).toBe(A)

    for (const key of Object.keys(data)) delete data[key]
    const store = useSettingsStore()
    expect(await store.applySettings(parsed.settings)).toBe(true)
    expect(isImageRef(store.backgroundDark.value)).toBe(true)
    expect(await readImage(store.backgroundDark.value)).toBe(B)
  })

  it('图找不到时备份用默认背景，不写一个打不开的记号', async () => {
    fakeChrome()
    const full = await inlineImages(settings({ backgroundLight: { type: 'image', value: 'dotab-image:gone' }, avatarUrl: 'dotab-image:gone2' }))
    expect(full.backgroundLight).toEqual({ type: 'default', value: '' })
    expect(full.avatarUrl).toBe('/images/avatar.png')
  })

  it('同步不传记号，合并时保留这台电脑自己的', () => {
    const mine = settings({ backgroundLight: { type: 'image', value: 'dotab-image:aa' }, avatarUrl: 'dotab-image:bb' })
    const payload = buildPayload(mine, [])
    expect(JSON.stringify(payload)).not.toContain('dotab-image:')
    const merged = mergePayload({ ...payload, settings: { ...payload.settings, accent: 'sakura' } }, mine, [])
    expect(merged.settings.accent).toBe('sakura')
    expect(merged.settings.backgroundLight.value).toBe('dotab-image:aa')
    expect(merged.settings.avatarUrl).toBe('dotab-image:bb')
  })
})

describe('清理', () => {
  const DAY = 86_400_000

  it('没人用的图过一天才删，用着的一直在', async () => {
    const { data } = await start({ [SETTINGS_KEY]: settings() })
    const moved = await moveImagesOut(parseSettings(readJson(SETTINGS_KEY)))
    const [light, dark] = [moved.backgroundLight.value, moved.backgroundDark.value]
    data[SETTINGS_KEY] = { ...moved, backgroundLight: { type: 'default', value: '' } }
    const now = Date.now()
    await cleanImages(now)
    await cleanImages(now + DAY / 2)
    expect(data[light]).toBe(A)
    await cleanImages(now + DAY * 1.1)
    expect(data[light]).toBeUndefined()
    expect(data[dark]).toBe(B)
  })

  it('留底过 30 天、用着的图都在，才删', async () => {
    const { data } = await start({ [SETTINGS_KEY]: settings() })
    const moved = await moveImagesOut(parseSettings(readJson(SETTINGS_KEY)))
    const later = Date.now() + 31 * DAY
    await cleanImages(Date.now() + 29 * DAY)
    expect(data[SETTINGS_BACKUP_KEY]).toBeDefined()
    const light = data[moved.backgroundLight.value]
    delete data[moved.backgroundLight.value]
    await cleanImages(later)
    expect(data[SETTINGS_BACKUP_KEY]).toBeDefined()
    data[moved.backgroundLight.value] = light
    await cleanImages(later)
    expect(data[SETTINGS_BACKUP_KEY]).toBeUndefined()
  })
})
