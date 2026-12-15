// 同步状态的格式和新标签页、后台脚本之间的消息。新标签页只引用这个小文件，不用把同步的执行代码也加载进来。

export interface SyncState {
  enabled: boolean
  device: string
  // 这台电脑上还没推上去的改动是什么时候做的。下次启动时本地比云端新，就推本地的
  pendingAt: number
  lastAt: number | null
  error: string
  // 最后一次推上去或拉下来的内容，相同就不再推
  knownHash: string
}

export type SyncRequest =
  | { type: 'dotab-sync'; action: 'enable' }
  | { type: 'dotab-sync'; action: 'disable' }
  // 从旧版本升级：把原来存在新标签页 localStorage 里的开关搬过来
  | { type: 'dotab-sync'; action: 'migrate'; enabled: boolean; device: string | null; pendingAt: number }

export interface EnableResult {
  // 云端已经有别的电脑的内容，换成了云端的
  replaced: boolean
}

export const parseState = (raw: unknown): SyncState | null => {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Partial<SyncState>
  if (typeof s.device !== 'string' || !s.device) return null
  return {
    enabled: s.enabled === true,
    device: s.device,
    pendingAt: typeof s.pendingAt === 'number' ? s.pendingAt : 0,
    lastAt: typeof s.lastAt === 'number' ? s.lastAt : null,
    error: typeof s.error === 'string' ? s.error : '',
    knownHash: typeof s.knownHash === 'string' ? s.knownHash : '',
  }
}
