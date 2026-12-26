// 按首字母找菜单项用：汉字取拼音首字母，别的字原样（小写）。“稍后再看”是 shzk，“API 参考”是 apick。
//
// 不带拼音字典：浏览器自己会按拼音给汉字排序，看一个字排在哪两个字母开头的字之间就知道了。
// 多音字只认排序用的那个读音。
const LETTERS = 'abcdefghjklmnopqrstwxyz'
// 每个字母开头、排在最前的那个字，和上面一一对应（没有 i、u、v 开头的）
const FIRST = [...'阿八嚓哒妸发旮哈讥咔垃妈拏噢妑七呥仨他穵夕丫帀']

let collator: Intl.Collator | undefined

const initialOf = (char: string): string => {
  if (!/\p{Script=Han}/u.test(char)) return char.toLowerCase()
  const { compare } = (collator ??= new Intl.Collator('zh-u-co-pinyin'))
  const after = FIRST.findIndex((first) => compare(first, char) > 0)
  return LETTERS[after === -1 ? LETTERS.length - 1 : Math.max(0, after - 1)]
}

// 标点、符号和空格跳过
export const initialsOf = (text: string): string =>
  [...text]
    .filter((char) => /[\p{L}\p{N}]/u.test(char))
    .map(initialOf)
    .join('')
