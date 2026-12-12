import qrcode from 'qrcode-generator'

// 本地生成二维码，不经过任何网络服务。返回每个格子是否是深色
export function qrMatrix(text: string): boolean[][] {
  // 网址里可能有中文：先转成 UTF-8 字节，再按一个字节一个字符交给它
  const bytes = new TextEncoder().encode(text)
  const qr = qrcode(0, 'M')
  qr.addData(String.fromCharCode(...bytes), 'Byte')
  qr.make()
  const size = qr.getModuleCount()
  return Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, col) => qr.isDark(row, col)))
}

// 深色格子合成一条 SVG path，画起来又快又清楚
export function qrPath(matrix: boolean[][]): string {
  const parts: string[] = []
  matrix.forEach((cells, y) => {
    let x = 0
    while (x < cells.length) {
      if (!cells[x]) {
        x++
        continue
      }
      const start = x
      while (x < cells.length && cells[x]) x++
      parts.push(`M${start} ${y}h${x - start}v1h${start - x}z`)
    }
  })
  return parts.join('')
}
