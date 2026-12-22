// 上传的大图（背景、动图头像）不直接写在设置里，单独存一份，设置里只写一个很短的记号。
// 记号本身就是 chrome.storage.local 里那份图的键。这个文件不依赖 Vue，后台脚本也用。
export const IMAGE_PREFIX = 'dotab-image:'

export const isImageRef = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith(IMAGE_PREFIX)

// 只在这台电脑上有的图：直接写着的 data: 内容，或者指向单独存的那份。同步时不传
export const isLocalImage = (value: string | undefined): value is string =>
  !!value && (value.startsWith('data:') || isImageRef(value))
