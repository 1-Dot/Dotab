// 拖着的是不是一段纯文字。拖动途中看不到内容，只看得到有哪几种格式：
// 链接、图片和文件往往也带一份文字，有那些格式的都不算
export const isTextDrag = (types: readonly string[]): boolean =>
  types.includes('text/plain') && !types.includes('text/uri-list') && !types.includes('Files')
