// 样张页的目录：三大块（页面上方切换，一块一张截图），每块里几组，每组几行。截图里用左边的编号指给人看。
// 每一行拍什么在 stage.ts 里。加一种控件：这里加一行，stage.ts 里拍它

export interface CatalogRow {
  id: string
  name: string
  // 从哪里拍来的
  from?: string
  // 很宽：名字放上面，下面整行给它
  wide?: boolean
}

// 整页太长，浏览器一次截不下，所以分成三块
export const PARTS = [
  { id: 'controls', name: '控件' },
  { id: 'flyouts', name: '菜单和浮层' },
  { id: 'panels', name: '面板' },
] as const
export type PartId = (typeof PARTS)[number]['id']

export const CATALOG = [
  {
    part: 'controls',
    title: '按钮',
    rows: [
      { id: 'btn-primary', name: '主要按钮', from: '对话框' },
      { id: 'btn-secondary', name: '次要按钮', from: '对话框' },
      { id: 'btn-circle', name: '圆形按钮', from: '对话框' },
      { id: 'btn-row', name: '小按钮', from: '设置' },
      { id: 'btn-token', name: '占位符块', from: '设置' },
      { id: 'btn-chip', name: '常去页面块', from: '子页面' },
      { id: 'btn-text', name: '文字按钮', from: '识图' },
      { id: 'btn-close', name: '关闭按钮', from: '设置' },
      { id: 'btn-search', name: '识图和搜索', from: '搜索框' },
      { id: 'avatar', name: '头像', from: '主页' },
    ],
  },
  {
    part: 'controls',
    title: '输入',
    rows: [
      { id: 'field', name: '文本框', from: '对话框' },
      { id: 'field-icon', name: '带图标按钮', from: '子页面' },
      { id: 'field-small', name: '小文本框', from: '设置' },
      { id: 'field-picker', name: '图标搜索', from: '图标面板' },
      { id: 'field-find', name: '查找设置', from: '设置' },
      { id: 'drop', name: '放图片的地方', from: '识图' },
      { id: 'search-box', name: '搜索框', from: '主页', wide: true },
      { id: 'site-chip', name: '站内标签', from: '搜索框' },
    ],
  },
  {
    part: 'controls',
    title: '选择',
    rows: [
      { id: 'select', name: '下拉框', from: '设置' },
      { id: 'select-list', name: '下拉列表', from: '设置' },
      { id: 'switch-off', name: '开关，关', from: '设置' },
      { id: 'switch-on', name: '开关，开', from: '设置' },
      { id: 'slider', name: '滑块', from: '设置' },
      { id: 'color', name: '颜色格', from: '设置' },
      { id: 'accent', name: '强调色', from: '设置' },
      { id: 'theme', name: '主题图示', from: '设置' },
      { id: 'nav', name: '分区导航', from: '设置' },
    ],
  },
  {
    part: 'controls',
    title: '设置里的行',
    rows: [
      { id: 'row-toggle', name: '开关行' },
      { id: 'row-expander', name: '展开行' },
      { id: 'row-link', name: '链接行', from: '关于' },
      { id: 'row-log', name: '更新记录', from: '关于' },
      { id: 'fav', name: '收藏的壁纸', from: '背景' },
    ],
  },
  {
    part: 'controls',
    title: '快捷方式',
    rows: [
      { id: 'tile', name: '快捷方式', from: '主页' },
      { id: 'tile-mark', name: '上面的记号', from: '主页' },
      { id: 'tile-add', name: '添加', from: '主页' },
      { id: 'rename', name: '原地改名', from: '主页' },
    ],
  },
  {
    part: 'flyouts',
    title: '菜单和浮层',
    rows: [
      { id: 'menu', name: '右键菜单', from: '主页' },
      { id: 'popup', name: '工具栏菜单', from: '工具栏' },
      { id: 'suggest', name: '推荐列表', from: '搜索框', wide: true },
      { id: 'toast', name: '通知条' },
      { id: 'shelf', name: '稍后读', from: '主页' },
      { id: 'credit', name: '壁纸出处', from: '主页' },
      { id: 'picker', name: '图标面板', from: '子页面' },
      { id: 'qr', name: '二维码', from: '搜索框' },
      { id: 'json', name: 'JSON 预览', from: '搜索框', wide: true },
    ],
  },
  {
    part: 'panels',
    title: '面板',
    rows: [
      { id: 'dialog-add', name: '添加快捷方式', wide: true },
      { id: 'dialog-sub', name: '子页面', wide: true },
      { id: 'dialog-lens', name: '识图', wide: true },
      { id: 'pane', name: '设置', wide: true },
    ],
  },
] as const satisfies readonly { part: PartId; title: string; rows: readonly CatalogRow[] }[]

export type RowId = (typeof CATALOG)[number]['rows'][number]['id']
