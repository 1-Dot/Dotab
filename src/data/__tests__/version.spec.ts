import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CHANGELOG } from '../changelog'

// 版本号只在 public/manifest.json 里改；关于页的更新记录最新一条要跟上
describe('version', () => {
  it('changelog 最新一条和 manifest 的版本一致', () => {
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'public/manifest.json'), 'utf8'))
    expect(CHANGELOG[0].version).toBe(manifest.version)
  })
})
