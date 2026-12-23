import { expect, it, vi } from 'vitest'
import { enterSandbox } from '../sandbox'

it('全换成了才算隔开：有一样换不掉就报出来', async () => {
  const realStorage = localStorage
  realStorage.setItem('mine', '1')
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  Object.assign(navigator, { clipboard: {} })
  Object.defineProperty(document, 'execCommand', { configurable: false, writable: false, value: () => false })

  expect(enterSandbox({ seed: { n: 1 } })).toEqual(['粘贴'])

  // 换掉的那些都写在内存里
  localStorage.setItem('mine', '2')
  expect(realStorage.getItem('mine')).toBe('1')
  const seen: unknown[] = []
  chrome.storage.onChanged.addListener((changes) => seen.push(changes))
  await chrome.storage.local.set({ seed: { n: 2 } })
  expect(await chrome.storage.local.get(['seed'])).toEqual({ seed: { n: 2 } })
  expect(seen).toEqual([{ seed: { oldValue: { n: 1 }, newValue: { n: 2 } } }])
  await expect(fetch('https://plain.example/')).rejects.toThrow('不联网')
})
