// 编号直达：输入一个编号或名字，直接打开对应的页面。
// - B 站 BV 号（BV1 开头）、av 号 → 视频页
// - owner/repo → GitHub 仓库
// - npm 包名（npm react，或在 npm 站内搜索里输入包名）→ npm 包页面
//
// owner/repo 和普通文字（and/or、km/h）长得很像：sure 为 false 时只在推荐里列出来，回车照常搜索。

export interface DirectJump {
  url: string
  label: string // 打开什么，例如“bilibili 视频”
  target: string // 编号或名字
  sure: boolean // 有把握时回车直达
}

// BV 号用的 base58 字母表（没有 0、I、O、l）
const BV = /^(BV1[1-9A-HJ-NP-Za-km-z]{9})$/
const AV = /^av(\d{1,12})$/i
const NPM_NAME = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/
const GITHUB = /^([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})\/([A-Za-z0-9._-]{1,100})$/

// 常见的“x/y”写法，不是仓库
const NOT_REPOS = new Set([
  'and/or', 'either/or', 'km/h', 'm/s', 'tcp/ip', 'i/o', 'w/o', 'he/she', 'his/her', 'him/her', 'yes/no',
  'true/false', 'on/off', 'input/output', 'read/write', 'client/server', 'pros/cons', 'am/pm', 'a/b', 'n/a',
  'b/w', 'c/o', 's/o', 'w/e', 'kg/m', 'mb/s', 'kb/s', 'gb/s', 'mbps/s', 'ui/ux', 'ux/ui', 'cd/dvd', 'ci/cd',
])

const npmJump = (name: string): DirectJump | null =>
  name.length <= 214 && NPM_NAME.test(name)
    ? { url: `https://www.npmjs.com/package/${name}`, label: 'npm 包', target: name, sure: true }
    : null

export function findDirectJump(input: string, siteUrlTemplate?: string | null): DirectJump | null {
  const text = input.trim()
  if (!text) return null

  // 在 npm 站内搜索里输入包名
  if (siteUrlTemplate) {
    return /npmjs\.com/.test(siteUrlTemplate) ? npmJump(text) : null
  }

  if (BV.test(text)) {
    return { url: `https://www.bilibili.com/video/${text}`, label: 'bilibili 视频', target: text, sure: true }
  }
  const av = AV.exec(text)
  if (av) {
    return { url: `https://www.bilibili.com/video/av${av[1]}`, label: 'bilibili 视频', target: `av${av[1]}`, sure: true }
  }
  const npm = /^npm\s+(\S+)$/i.exec(text)
  if (npm) return npmJump(npm[1])

  const gh = GITHUB.exec(text)
  if (gh) {
    const [, owner, repo] = gh
    if (repo === '.' || repo === '..' || NOT_REPOS.has(text.toLowerCase())) return null
    if (/^\d+$/.test(owner) || /^\d+$/.test(repo)) return null
    // 有连字符、点、下划线、数字或大小写混写，或两边都不短，才算有把握
    const shaped = /[-._\d]/.test(text) || /[a-z][A-Z]|[A-Z][a-z].*[A-Z]/.test(text)
    const sure = owner.length >= 2 && repo.length >= 2 && (shaped || (owner.length >= 3 && repo.length >= 3 && text.length >= 9))
    return { url: `https://github.com/${owner}/${repo}`, label: 'GitHub 仓库', target: `${owner}/${repo}`, sure }
  }
  return null
}
