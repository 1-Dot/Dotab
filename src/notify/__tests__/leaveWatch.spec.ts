import { beforeEach, describe, expect, it, vi } from 'vitest'

const urls: Record<number, string> = {}
const session: Record<string, unknown> = {}

beforeEach(() => {
  vi.resetModules()
  for (const key of Object.keys(urls)) delete urls[Number(key)]
  for (const key of Object.keys(session)) delete session[key]
  vi.stubGlobal('chrome', {
    tabs: { get: async (id: number) => ({ id, url: urls[id] }) },
    storage: {
      session: {
        get: async (key: string) => (key in session ? { [key]: session[key] } : {}),
        set: async (items: Record<string, unknown>) => void Object.assign(session, structuredClone(items)),
      },
    },
  })
})

const setup = async () => {
  const { createLeaveWatch, platformOf } = await import('../leaveWatch')
  const calls: string[] = []
  const watch = createLeaveWatch(
    { bili: () => calls.push('bili'), youtube: () => calls.push('youtube'), github: () => calls.push('github') },
    0,
  )
  const settle = async () => {
    await watch.flush()
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  return { watch, calls, settle, platformOf }
}

describe('离开网站就查', () => {
  it('认得出三个网站', async () => {
    const { platformOf } = await setup()
    expect(platformOf('https://message.bilibili.com/#/reply')).toBe('bili')
    expect(platformOf('https://www.youtube.com/watch?v=1')).toBe('youtube')
    expect(platformOf('https://github.com/notifications')).toBe('github')
    expect(platformOf('https://example.com/')).toBeNull()
  })

  it('从 B站 标签页切到别的标签页时查 B站', async () => {
    const { watch, calls, settle } = await setup()
    urls[1] = 'https://message.bilibili.com/'
    urls[2] = 'chrome://newtab/'
    await watch.activated(1, 9)
    await watch.activated(2, 9)
    await settle()
    expect(calls).toEqual(['bili'])
  })

  it('在同一个网站的两个标签页之间切换不查', async () => {
    const { watch, calls, settle } = await setup()
    urls[1] = 'https://github.com/notifications'
    urls[2] = 'https://github.com/1-Dot/Dotab'
    await watch.activated(1, 9)
    await watch.activated(2, 9)
    await settle()
    expect(calls).toEqual([])
  })

  it('关掉 YouTube 标签页、或在里面跳到别的网站时查', async () => {
    const { watch, calls, settle } = await setup()
    await watch.updated(3, 'https://www.youtube.com/')
    await watch.removed(3, 9)
    await watch.updated(4, 'https://github.com/')
    await watch.updated(4, 'https://example.com/')
    await settle()
    expect(calls).toEqual(['youtube', 'github'])
  })

  it('连着切好几次只查一次', async () => {
    const { calls } = await setup()
    const { createLeaveWatch } = await import('../leaveWatch')
    const watch = createLeaveWatch({ bili: () => calls.push('bili'), youtube: () => {}, github: () => {} }, 20)
    urls[1] = 'https://www.bilibili.com/'
    urls[2] = 'https://example.com/'
    for (let i = 0; i < 3; i++) {
      await watch.activated(1, 9)
      await watch.activated(2, 9)
    }
    await watch.flush()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(calls).toEqual(['bili'])
  })

  it('后台被停掉又醒来后还记得刚才在哪个标签页', async () => {
    const first = await setup()
    urls[1] = 'https://www.bilibili.com/'
    urls[2] = 'https://example.com/'
    await first.watch.activated(1, 9)
    await first.settle()
    vi.resetModules()
    const second = await setup()
    await second.watch.activated(2, 9)
    await second.settle()
    expect(second.calls).toEqual(['bili'])
  })
})
