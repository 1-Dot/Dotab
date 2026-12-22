import { isKnownTld, resolveInput } from '../utils/url'

export interface SiteSearch {
    name: string
    urlTemplate: string // 使用 {query} 作为查询占位符
}

export interface SiteSearchPattern extends SiteSearch {
    // 域名模式，按后缀匹配：'google.com' 匹配 google.com 和 www.google.com，不匹配 notgoogle.com。
    // 以 .* 结尾的模式不限顶级域名：'translate.google.*' 匹配 translate.google.com、translate.google.co.jp。
    pattern: string
}

// 内置站内搜索模式
export const SITE_SEARCH_PATTERNS: SiteSearchPattern[] = [
    // 搜索引擎
    { pattern: 'google.com', name: 'Google', urlTemplate: 'https://www.google.com/search?q={query}' },
    { pattern: 'bing.com', name: 'Bing', urlTemplate: 'https://www.bing.com/search?q={query}' },
    { pattern: 'baidu.com', name: '百度', urlTemplate: 'https://www.baidu.com/s?wd={query}' },
    { pattern: 'duckduckgo.com', name: 'DuckDuckGo', urlTemplate: 'https://duckduckgo.com/?q={query}' },
    { pattern: 'yahoo.com', name: 'Yahoo', urlTemplate: 'https://search.yahoo.com/search?p={query}' },
    { pattern: 'yandex.com', name: 'Yandex', urlTemplate: 'https://yandex.com/search/?text={query}' },
    { pattern: 'sogou.com', name: '搜狗', urlTemplate: 'https://www.sogou.com/web?query={query}' },
    { pattern: '360.cn', name: '360搜索', urlTemplate: 'https://www.so.com/s?q={query}' },
    { pattern: 'so.com', name: '360搜索', urlTemplate: 'https://www.so.com/s?q={query}' },
    // 视频
    { pattern: 'youtube.com', name: 'YouTube', urlTemplate: 'https://www.youtube.com/results?search_query={query}' },
    { pattern: 'bilibili.com', name: 'bilibili', urlTemplate: 'https://search.bilibili.com/all?keyword={query}' },
    { pattern: 'twitch.tv', name: 'Twitch', urlTemplate: 'https://www.twitch.tv/search?term={query}' },
    { pattern: 'vimeo.com', name: 'Vimeo', urlTemplate: 'https://vimeo.com/search?q={query}' },
    { pattern: 'netflix.com', name: 'Netflix', urlTemplate: 'https://www.netflix.com/search?q={query}' },
    { pattern: 'iqiyi.com', name: '爱奇艺', urlTemplate: 'https://so.iqiyi.com/so/q_{query}' },
    { pattern: 'youku.com', name: '优酷', urlTemplate: 'https://so.youku.com/search_video/q_{query}' },
    { pattern: 'disneyplus.com', name: 'Disney+', urlTemplate: 'https://www.disneyplus.com/search/{query}' },
    { pattern: 'primevideo.com', name: 'Prime Video', urlTemplate: 'https://www.primevideo.com/search?phrase={query}' },
    { pattern: 'dailymotion.com', name: 'Dailymotion', urlTemplate: 'https://www.dailymotion.com/search/{query}' },
    { pattern: 'nicovideo.jp', name: 'niconico', urlTemplate: 'https://www.nicovideo.jp/search/{query}' },
    { pattern: 'tiktok.com', name: 'TikTok', urlTemplate: 'https://www.tiktok.com/search?q={query}' },
    { pattern: 'douyin.com', name: '抖音', urlTemplate: 'https://www.douyin.com/search/{query}' },
    // 社交 / 社区
    { pattern: 'x.com', name: 'X', urlTemplate: 'https://x.com/search?q={query}' },
    { pattern: 'twitter.com', name: 'X', urlTemplate: 'https://x.com/search?q={query}' },
    { pattern: 'reddit.com', name: 'Reddit', urlTemplate: 'https://www.reddit.com/search/?q={query}' },
    { pattern: 'facebook.com', name: 'Facebook', urlTemplate: 'https://www.facebook.com/search/top/?q={query}' },
    { pattern: 'instagram.com', name: 'Instagram', urlTemplate: 'https://www.instagram.com/explore/tags/{query}/' },
    { pattern: 'linkedin.com', name: 'LinkedIn', urlTemplate: 'https://www.linkedin.com/search/results/all/?keywords={query}' },
    { pattern: 'pinterest.com', name: 'Pinterest', urlTemplate: 'https://www.pinterest.com/search/pins/?q={query}' },
    { pattern: 'weibo.com', name: '微博', urlTemplate: 'https://s.weibo.com/weibo?q={query}' },
    { pattern: 'douban.com', name: '豆瓣', urlTemplate: 'https://www.douban.com/search?q={query}' },
    { pattern: 'zhihu.com', name: '知乎', urlTemplate: 'https://www.zhihu.com/search?q={query}' },
    { pattern: 'quora.com', name: 'Quora', urlTemplate: 'https://www.quora.com/search?q={query}' },
    { pattern: 'tieba.baidu.com', name: '贴吧', urlTemplate: 'https://tieba.baidu.com/f/search/res?qw={query}' },
    { pattern: 'xiaohongshu.com', name: '小红书', urlTemplate: 'https://www.xiaohongshu.com/search_result?keyword={query}' },
    { pattern: 'threads.net', name: 'Threads', urlTemplate: 'https://www.threads.net/search?q={query}' },
    { pattern: 'mastodon.social', name: 'Mastodon', urlTemplate: 'https://mastodon.social/search?q={query}' },
    { pattern: 'v2ex.com', name: 'V2EX', urlTemplate: 'https://www.google.com/search?q=site:v2ex.com+{query}' },
    { pattern: 'nga.cn', name: 'NGA', urlTemplate: 'https://bbs.nga.cn/thread.php?key={query}' },
    { pattern: 'discord.com', name: 'Discord', urlTemplate: 'https://support.discord.com/hc/en-us/search?query={query}' },
    { pattern: 'telegram.org', name: 'Telegram', urlTemplate: 'https://t.me/s/{query}' },
    { pattern: 'tumblr.com', name: 'Tumblr', urlTemplate: 'https://www.tumblr.com/search/{query}' },
    // 开发者
    { pattern: 'github.com', name: 'GitHub', urlTemplate: 'https://github.com/search?q={query}' },
    { pattern: 'gitlab.com', name: 'GitLab', urlTemplate: 'https://gitlab.com/search?search={query}' },
    { pattern: 'stackoverflow.com', name: 'Stack Overflow', urlTemplate: 'https://stackoverflow.com/search?q={query}' },
    { pattern: 'stackexchange.com', name: 'Stack Exchange', urlTemplate: 'https://stackexchange.com/search?q={query}' },
    { pattern: 'npmjs.com', name: 'npm', urlTemplate: 'https://www.npmjs.com/search?q={query}' },
    { pattern: 'pypi.org', name: 'PyPI', urlTemplate: 'https://pypi.org/search/?q={query}' },
    { pattern: 'hub.docker.com', name: 'Docker Hub', urlTemplate: 'https://hub.docker.com/search?q={query}' },
    { pattern: 'crates.io', name: 'crates.io', urlTemplate: 'https://crates.io/search?q={query}' },
    { pattern: 'nuget.org', name: 'NuGet', urlTemplate: 'https://www.nuget.org/packages?q={query}' },
    { pattern: 'rubygems.org', name: 'RubyGems', urlTemplate: 'https://rubygems.org/search?query={query}' },
    { pattern: 'packagist.org', name: 'Packagist', urlTemplate: 'https://packagist.org/?query={query}' },
    { pattern: 'mvnrepository.com', name: 'Maven', urlTemplate: 'https://mvnrepository.com/search?q={query}' },
    { pattern: 'developer.mozilla.org', name: 'MDN', urlTemplate: 'https://developer.mozilla.org/en-US/search?q={query}' },
    { pattern: 'dev.to', name: 'DEV', urlTemplate: 'https://dev.to/search?q={query}' },
    { pattern: 'medium.com', name: 'Medium', urlTemplate: 'https://medium.com/search?q={query}' },
    { pattern: 'news.ycombinator.com', name: 'Hacker News', urlTemplate: 'https://hn.algolia.com/?q={query}' },
    { pattern: 'codepen.io', name: 'CodePen', urlTemplate: 'https://codepen.io/search/pens?q={query}' },
    { pattern: 'juejin.cn', name: '掘金', urlTemplate: 'https://juejin.cn/search?query={query}' },
    { pattern: 'segmentfault.com', name: 'SegmentFault', urlTemplate: 'https://segmentfault.com/search?q={query}' },
    { pattern: 'csdn.net', name: 'CSDN', urlTemplate: 'https://so.csdn.net/so/search?q={query}' },
    { pattern: 'cnblogs.com', name: '博客园', urlTemplate: 'https://zzk.cnblogs.com/s?w={query}' },
    { pattern: 'bitbucket.org', name: 'Bitbucket', urlTemplate: 'https://bitbucket.org/repo/all?name={query}' },
    { pattern: 'codesandbox.io', name: 'CodeSandbox', urlTemplate: 'https://codesandbox.io/search?query={query}' },
    { pattern: 'replit.com', name: 'Replit', urlTemplate: 'https://replit.com/search?q={query}' },
    // 购物
    { pattern: 'amazon.com', name: 'Amazon', urlTemplate: 'https://www.amazon.com/s?k={query}' },
    { pattern: 'amazon.co.jp', name: 'Amazon JP', urlTemplate: 'https://www.amazon.co.jp/s?k={query}' },
    { pattern: 'amazon.co.uk', name: 'Amazon UK', urlTemplate: 'https://www.amazon.co.uk/s?k={query}' },
    { pattern: 'amazon.de', name: 'Amazon DE', urlTemplate: 'https://www.amazon.de/s?k={query}' },
    { pattern: 'taobao.com', name: '淘宝', urlTemplate: 'https://s.taobao.com/search?q={query}' },
    { pattern: 'jd.com', name: '京东', urlTemplate: 'https://search.jd.com/Search?keyword={query}' },
    { pattern: 'ebay.com', name: 'eBay', urlTemplate: 'https://www.ebay.com/sch/i.html?_nkw={query}' },
    { pattern: 'aliexpress.com', name: 'AliExpress', urlTemplate: 'https://www.aliexpress.com/wholesale?SearchText={query}' },
    { pattern: 'tmall.com', name: '天猫', urlTemplate: 'https://list.tmall.com/search_product.htm?q={query}' },
    { pattern: 'pinduoduo.com', name: '拼多多', urlTemplate: 'https://mobile.pinduoduo.com/search_result.html?search_key={query}' },
    { pattern: 'walmart.com', name: 'Walmart', urlTemplate: 'https://www.walmart.com/search?q={query}' },
    { pattern: 'etsy.com', name: 'Etsy', urlTemplate: 'https://www.etsy.com/search?q={query}' },
    { pattern: 'target.com', name: 'Target', urlTemplate: 'https://www.target.com/s?searchTerm={query}' },
    { pattern: 'bestbuy.com', name: 'Best Buy', urlTemplate: 'https://www.bestbuy.com/site/searchpage.jsp?st={query}' },
    // 知识 / 百科
    { pattern: 'wikipedia.org', name: 'Wikipedia', urlTemplate: 'https://en.wikipedia.org/w/index.php?search={query}' },
    { pattern: 'wolframalpha.com', name: 'Wolfram Alpha', urlTemplate: 'https://www.wolframalpha.com/input?i={query}' },
    { pattern: 'archive.org', name: 'Internet Archive', urlTemplate: 'https://archive.org/search?query={query}' },
    { pattern: 'wikihow.com', name: 'wikiHow', urlTemplate: 'https://www.wikihow.com/wikiHowTo?search={query}' },
    { pattern: 'scholar.google.*', name: 'Google Scholar', urlTemplate: 'https://scholar.google.com/scholar?q={query}' },
    // 新闻
    { pattern: 'bbc.com', name: 'BBC', urlTemplate: 'https://www.bbc.co.uk/search?q={query}' },
    { pattern: 'cnn.com', name: 'CNN', urlTemplate: 'https://edition.cnn.com/search?q={query}' },
    { pattern: 'nytimes.com', name: 'NYTimes', urlTemplate: 'https://www.nytimes.com/search?query={query}' },
    { pattern: 'theguardian.com', name: 'The Guardian', urlTemplate: 'https://www.theguardian.com/search?q={query}' },
    { pattern: 'reuters.com', name: 'Reuters', urlTemplate: 'https://www.reuters.com/search/news?query={query}' },
    { pattern: 'washingtonpost.com', name: 'Washington Post', urlTemplate: 'https://www.washingtonpost.com/search?query={query}' },
    { pattern: 'news.google.*', name: 'Google News', urlTemplate: 'https://news.google.com/search?q={query}' },
    // 音乐
    { pattern: 'spotify.com', name: 'Spotify', urlTemplate: 'https://open.spotify.com/search/{query}' },
    { pattern: 'soundcloud.com', name: 'SoundCloud', urlTemplate: 'https://soundcloud.com/search?q={query}' },
    { pattern: 'music.apple.com', name: 'Apple Music', urlTemplate: 'https://music.apple.com/search?term={query}' },
    { pattern: 'music.163.com', name: '网易云音乐', urlTemplate: 'https://music.163.com/#/search/m/?s={query}' },
    { pattern: 'music.youtube.com', name: 'YouTube Music', urlTemplate: 'https://music.youtube.com/search?q={query}' },
    { pattern: 'y.qq.com', name: 'QQ音乐', urlTemplate: 'https://y.qq.com/n/ryqq/search?w={query}' },
    // 地图
    { pattern: 'maps.google.*', name: 'Google Maps', urlTemplate: 'https://www.google.com/maps/search/{query}' },
    { pattern: 'map.baidu.com', name: '百度地图', urlTemplate: 'https://map.baidu.com/search/{query}' },
    { pattern: 'amap.com', name: '高德地图', urlTemplate: 'https://www.amap.com/search?query={query}' },
    // 游戏
    { pattern: 'steampowered.com', name: 'Steam', urlTemplate: 'https://store.steampowered.com/search/?term={query}' },
    { pattern: 'store.epicgames.com', name: 'Epic Games', urlTemplate: 'https://store.epicgames.com/browse?q={query}' },
    { pattern: 'gog.com', name: 'GOG', urlTemplate: 'https://www.gog.com/games?query={query}' },
    { pattern: 'itch.io', name: 'itch.io', urlTemplate: 'https://itch.io/search?q={query}' },
    // AI
    { pattern: 'huggingface.co', name: 'Hugging Face', urlTemplate: 'https://huggingface.co/models?search={query}' },
    { pattern: 'kaggle.com', name: 'Kaggle', urlTemplate: 'https://www.kaggle.com/search?q={query}' },
    // 设计
    { pattern: 'dribbble.com', name: 'Dribbble', urlTemplate: 'https://dribbble.com/search/{query}' },
    { pattern: 'behance.net', name: 'Behance', urlTemplate: 'https://www.behance.net/search/projects?search={query}' },
    { pattern: 'unsplash.com', name: 'Unsplash', urlTemplate: 'https://unsplash.com/s/photos/{query}' },
    { pattern: 'pexels.com', name: 'Pexels', urlTemplate: 'https://www.pexels.com/search/{query}/' },
    { pattern: 'flickr.com', name: 'Flickr', urlTemplate: 'https://www.flickr.com/search/?text={query}' },
    { pattern: 'figma.com', name: 'Figma', urlTemplate: 'https://www.figma.com/community/search?resource_type=mixed&sort_by=relevancy&query={query}' },
    // 旅行
    { pattern: 'booking.com', name: 'Booking.com', urlTemplate: 'https://www.booking.com/searchresults.html?ss={query}' },
    { pattern: 'airbnb.com', name: 'Airbnb', urlTemplate: 'https://www.airbnb.com/s/{query}/homes' },
    { pattern: 'tripadvisor.com', name: 'Tripadvisor', urlTemplate: 'https://www.tripadvisor.com/Search?q={query}' },
    // 文档 / 翻译
    { pattern: 'translate.google.*', name: 'Google Translate', urlTemplate: 'https://translate.google.com/?sl=auto&tl=en&text={query}' },
    { pattern: 'deepl.com', name: 'DeepL', urlTemplate: 'https://www.deepl.com/translator#auto/en/{query}' },
    // 其他
    { pattern: 'notion.so', name: 'Notion', urlTemplate: 'https://www.notion.so/search?q={query}' },
    { pattern: 'trello.com', name: 'Trello', urlTemplate: 'https://trello.com/search?q={query}' },
    { pattern: 'goodreads.com', name: 'Goodreads', urlTemplate: 'https://www.goodreads.com/search?q={query}' },
    { pattern: 'imdb.com', name: 'IMDb', urlTemplate: 'https://www.imdb.com/find/?q={query}' },
    { pattern: 'rottentomatoes.com', name: 'Rotten Tomatoes', urlTemplate: 'https://www.rottentomatoes.com/search?search={query}' },
    { pattern: 'myanimelist.net', name: 'MyAnimeList', urlTemplate: 'https://myanimelist.net/search/all?q={query}' },
    { pattern: 'bangumi.tv', name: 'Bangumi', urlTemplate: 'https://bgm.tv/subject_search/{query}' },
]

// co.jp、com.hk 这类二级后缀的第一段
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'ac', 'or', 'ne', 'gov', 'edu'])

// 返回 hostname 中与模式匹配的部分长度，不匹配时返回 0
export function matchDomain(hostname: string, pattern: string): number {
    const host = hostname.toLowerCase().replace(/\.$/, '')
    if (pattern.endsWith('.*')) {
        // 不限顶级域名：模式后面只能跟一到两段（com、co.jp、com.hk）
        const base = pattern.slice(0, -2)
        const labels = host.split('.')
        const baseLabels = base.split('.')
        for (let start = 0; start + baseLabels.length < labels.length; start++) {
            const rest = labels.length - start - baseLabels.length
            if (rest > 2) continue
            const suffix = labels.slice(start + baseLabels.length)
            if (!isKnownTld(suffix[suffix.length - 1])) continue
            if (suffix.length === 2 && !SECOND_LEVEL.has(suffix[0])) continue
            if (labels.slice(start, start + baseLabels.length).join('.') === base) {
                return labels.slice(start).join('.').length
            }
        }
        return 0
    }
    if (host === pattern || host.endsWith('.' + pattern)) return pattern.length
    return 0
}

// 根据 URL 查找匹配的站内搜索模式，多个模式命中时取最长的那个
export function findSiteSearchPattern(url: string): SiteSearchPattern | null {
    let hostname: string
    try {
        hostname = new URL(url).hostname
    } catch {
        return null
    }
    let best: SiteSearchPattern | null = null
    let bestLength = 0
    for (const p of SITE_SEARCH_PATTERNS) {
        const length = matchDomain(hostname, p.pattern)
        if (length > bestLength) {
            best = p
            bestLength = length
        }
    }
    return best
}

// --- 每个快捷方式自己的搜索 ---
// 快捷方式的 search：没有这个字段时用上面内置的，空字符串表示不要搜索，否则是自己填的模板。
// 存的模板和内置的一样用 {query}；给人看和填的时候写 %s，和 Chrome 自定义搜索引擎一样。

const PLACEHOLDER = '{query}'

export const fillTemplate = (template: string, query: string): string =>
    template.split(PLACEHOLDER).join(encodeURIComponent(query))

export const showTemplate = (template: string): string => template.split(PLACEHOLDER).join('%s')

// 只认 http 和 https，搜的词只能出现在域名后面，免得一个词就换了网站
const isTemplate = (template: string): boolean => {
    const [head, ...rest] = template.split(PLACEHOLDER)
    if (!rest.length || /\s/.test(template) || !/^https?:\/\/[^/?#]+[/?#]/i.test(head)) return false
    try {
        const url = new URL(fillTemplate(template, 'x'))
        return !url.username && !url.password
    } catch {
        return false
    }
}

// 存着的、同步来的、备份里的：不对的当作没设过
export const parseSearch = (raw: unknown): string | undefined =>
    typeof raw === 'string' && (raw === '' || isTemplate(raw)) ? raw : undefined

export type SearchInput = { ok: true; search: string | undefined } | { ok: false; error: string }

// 对话框里填的搜索网址变成要存的值。和内置的一样就不单独存，以后内置的更新了也能跟着更新
export function readSearchInput(input: string, shortcutUrl: string): SearchInput {
    const text = input.trim()
    const builtIn = findSiteSearchPattern(shortcutUrl)
    if (!text) return { ok: true, search: builtIn ? '' : undefined }
    const template = text.split('%s').join(PLACEHOLDER)
    if (!template.includes(PLACEHOLDER)) return { ok: false, error: '搜索网址里要有 %s，写在搜的词那个位置' }
    // 没写 https 的也认，和子页面的网址一样；局域网地址补的是 http
    const resolved = resolveInput(fillTemplate(template, 'x'))
    const scheme = /^https?:\/\//i.test(template) || resolved.kind !== 'url' ? '' : (/^https?:\/\//i.exec(resolved.url)?.[0] ?? '')
    if (!isTemplate(scheme + template)) return { ok: false, error: '搜索网址不对' }
    return { ok: true, search: scheme + template === builtIn?.urlTemplate ? undefined : scheme + template }
}

interface Searchable {
    name: string
    url: string
    search?: string
}

// 这个快捷方式能不能站内搜索、去哪搜。自己填的用快捷方式的名字，和内置的分得开
export function siteSearchOf(shortcut: Searchable): SiteSearch | null {
    if (shortcut.search === '') return null
    const builtIn = findSiteSearchPattern(shortcut.url)
    return shortcut.search ? { name: shortcut.name || builtIn?.name || '', urlTemplate: shortcut.search } : builtIn
}

// 没有经过快捷方式找到的内置网站（关键词 gh、打“知”）：它的快捷方式改过搜索网址的，跟着用改过的。
// 关掉搜索的不影响这里，那只是图标菜单里不要
export function preferCustomSearch(site: SiteSearchPattern, shortcuts: readonly Searchable[]): SiteSearch {
    const custom = shortcuts.find((s) => s.search && findSiteSearchPattern(s.url) === site)
    return custom ? (siteSearchOf(custom) ?? site) : site
}
