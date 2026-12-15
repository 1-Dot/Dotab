import { beforeEach, describe, expect, it, vi } from 'vitest'

// 一个够用的假 chrome.storage：local 和 sync 两个区
const makeArea = () => {
  const data: Record<string, unknown> = {}
  return {
    data,
    async get(keys: string | string[] | null) {
      const list = keys === null ? Object.keys(data) : Array.isArray(keys) ? keys : [keys]
      const out: Record<string, unknown> = {}
      for (const k of list) if (k in data) out[k] = JSON.parse(JSON.stringify(data[k]))
      return out
    },
    async set(items: Record<string, unknown>) {
      Object.assign(data, JSON.parse(JSON.stringify(items)))
    },
    async remove(keys: string[]) {
      for (const k of keys) delete data[k]
    },
  }
}

let local: ReturnType<typeof makeArea>
let cloud: ReturnType<typeof makeArea>

const load = async () => {
  vi.resetModules()
  return import('../engine')
}

beforeEach(() => {
  local = makeArea()
  cloud = makeArea()
  ;(globalThis as { chrome?: unknown }).chrome = { storage: { local, sync: cloud } }
})

const shortcut = (id: string, url: string) => ({ id, name: id, url })

describe('sync engine', () => {
  it('uploads this computer when the cloud is empty', async () => {
    local.data['dotab-shortcuts'] = [shortcut('a', 'https://a.com')]
    const sync = await load()
    expect(await sync.enable()).toEqual({ replaced: false })
    expect(cloud.data['dotab-sync-meta']).toBeTruthy()
    expect(String(cloud.data['dotab-sync-0'])).toContain('https://a.com')
  })

  it('takes the cloud copy when enabling on a second computer, keeping local images', async () => {
    local.data['dotab-shortcuts'] = [shortcut('a', 'https://a.com')]
    const first = await load()
    await first.enable()

    // 第二台电脑
    const cloudData = { ...cloud.data }
    beforeEachReset()
    Object.assign(cloud.data, cloudData)
    local.data['dotab-shortcuts'] = [{ ...shortcut('a', 'https://a.com'), customFavicon: 'data:image/png;base64,xx' }, shortcut('b', 'https://b.com')]
    const second = await load()
    expect(await second.enable()).toEqual({ replaced: true })
    const list = local.data['dotab-shortcuts'] as { id: string; customFavicon?: string }[]
    expect(list.map((s) => s.id)).toEqual(['a'])
    expect(list[0].customFavicon).toBe('data:image/png;base64,xx')
  })

  it('pushes local changes and ignores its own echo', async () => {
    vi.useFakeTimers()
    try {
      const sync = await load()
      await sync.enable()
      const before = (cloud.data['dotab-sync-meta'] as { hash: string }).hash
      local.data['dotab-shortcuts'] = [shortcut('c', 'https://c.com')]
      await sync.schedulePush()
      await vi.advanceTimersByTimeAsync(2000)
      const after = (cloud.data['dotab-sync-meta'] as { hash: string }).hash
      expect(after).not.toBe(before)
      const state = local.data['dotab-sync-state'] as { pendingAt: number; knownHash: string }
      expect(state.pendingAt).toBe(0)
      expect(state.knownHash).toBe(after)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does nothing while switched off', async () => {
    const sync = await load()
    local.data['dotab-shortcuts'] = [shortcut('a', 'https://a.com')]
    await sync.push()
    expect(cloud.data['dotab-sync-meta']).toBeUndefined()
  })
})

function beforeEachReset() {
  local = makeArea()
  cloud = makeArea()
  ;(globalThis as { chrome?: unknown }).chrome = { storage: { local, sync: cloud } }
}
