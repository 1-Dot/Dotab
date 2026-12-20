import { describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import SuggestionList from '../SuggestionList.vue'

// 下拉底部“用 bilibili 自己的联想词”那一行：有 offer 才显示，两个按钮各发一个事件
describe('site suggestion offer row', () => {
  const mount = (offer: { name: string } | null) => {
    const accept = vi.fn()
    const decline = vi.fn()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const app = createApp({
      render: () =>
        h(SuggestionList, {
          rows: [{ kind: 'search', key: 's:原神', text: '原神' }],
          selected: -1,
          query: '原',
          visible: true,
          listId: 'test-list',
          popupStyle: {},
          offer,
          onAcceptOffer: accept,
          onDeclineOffer: decline,
        }),
    })
    app.mount(host)
    return { app, accept, decline }
  }

  it('shows the offer and reports the buttons', async () => {
    const { app, accept, decline } = mount({ name: 'bilibili' })
    await nextTick()
    const row = document.querySelector('.suggest-offer')
    expect(row?.textContent).toContain('用 bilibili 自己的联想词')
    ;(row!.querySelector('.offer-accept') as HTMLButtonElement).click()
    ;(row!.querySelector('.offer-dismiss') as HTMLButtonElement).click()
    expect(accept).toHaveBeenCalledTimes(1)
    expect(decline).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  it('stays hidden without an offer', async () => {
    const { app } = mount(null)
    await nextTick()
    expect(document.querySelector('.suggest-offer')).toBeNull()
    expect(document.querySelectorAll('.suggest-row')).toHaveLength(1)
    app.unmount()
  })
})
