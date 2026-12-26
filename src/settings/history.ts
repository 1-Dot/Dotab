// 设置里一步步的撤销和重做。这里只管先后，怎么撤由每一步自己带着
export interface Step {
  // 改的是清单里的哪一项
  id: string
  // 提示里的叫法
  label: string
  undo: () => void
  redo: () => void
}

const MAX_STEPS = 100

export function createHistory() {
  let done: Step[] = []
  let undone: Step[] = []

  return {
    // 最近一步，拖滑块这类连着改的接着往上面并
    last: () => (undone.length ? undefined : done.at(-1)),
    record(step: Step) {
      done = [...done, step].slice(-MAX_STEPS)
      undone = []
    },
    // 用不着撤了：改回了原样，或者在别处撤过了
    drop(step: Step) {
      done = done.filter((s) => s !== step)
      undone = undone.filter((s) => s !== step)
    },
    undo(): Step | undefined {
      const step = done.pop()
      if (step) {
        undone.push(step)
        step.undo()
      }
      return step
    },
    redo(): Step | undefined {
      const step = undone.pop()
      if (step) {
        done.push(step)
        step.redo()
      }
      return step
    },
    clear() {
      done = []
      undone = []
    },
  }
}

export type History = ReturnType<typeof createHistory>
