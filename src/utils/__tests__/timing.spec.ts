import { describe, expect, it } from 'vitest'
import { parseTempo, parseTimecode } from '../timing'

const shown = (items: { display: string }[] | null) => items?.map((item) => item.display) ?? null
const copied = (items: { text: string }[] | null) => items?.map((item) => item.text) ?? null

describe('拍速', () => {
  it('一拍的毫秒数，和 60、30 帧下的帧数', () => {
    expect(shown(parseTempo('172bpm'))).toEqual(['348.837 ms', '20.93 帧 @60', '10.465 帧 @30'])
    expect(copied(parseTempo('172bpm'))).toEqual(['348.837', '20.93', '10.465'])
    expect(shown(parseTempo('120 BPM'))).toEqual(['500 ms', '30 帧 @60', '15 帧 @30'])
  })

  it('bpm 写在前面、带小数、全角都认', () => {
    for (const text of ['bpm 172', 'BPM172', 'bpm:172', 'bpm = 172', ' １７２ｂｐｍ ']) {
      expect(copied(parseTempo(text))?.[0]).toBe('348.837')
    }
    expect(copied(parseTempo('174.5bpm'))?.[0]).toBe('343.84')
  })

  it('写了帧率就只按那个算', () => {
    for (const text of ['172bpm 24fps', '172bpm @24', '172bpm@24fps', '172 bpm @ 24 fps']) {
      expect(shown(parseTempo(text))).toEqual(['348.837 ms', '8.372 帧 @24'])
    }
    expect(shown(parseTempo('120bpm 23.976fps'))).toEqual(['500 ms', '11.988 帧 @23.976'])
  })

  it('普通搜索和离谱的数不管', () => {
    for (const text of ['bpm', '172', '0bpm', '99999bpm', '172bpm 0fps', '172bpm 歌单', 'bpm 172 songs', '172 bp', '60fps', '172rpm']) {
      expect(parseTempo(text), text).toBeNull()
    }
  })
})

describe('时间码加减', () => {
  it('相加、进位，照第一眼看到的写法补零', () => {
    expect(shown(parseTimecode('01:23+0:45'))).toEqual(['02:08', '128 秒'])
    expect(shown(parseTimecode('1:23 + 0:45'))).toEqual(['2:08', '128 秒'])
    expect(copied(parseTimecode('45:30+30:00'))).toEqual(['1:15:30', '4530'])
    expect(copied(parseTimecode('1:00:00-0:30'))?.[0]).toBe('0:59:30')
    expect(copied(parseTimecode('0:10+0:20+0:30-0:05'))?.[0]).toBe('0:55')
  })

  it('小数秒和单写的秒数', () => {
    expect(copied(parseTimecode('1:23.5+0:45.25'))).toEqual(['2:08.75', '128.75'])
    expect(copied(parseTimecode('1:23.5+0:00.5'))?.[0]).toBe('1:24')
    expect(copied(parseTimecode('0:00.005+0:01'))?.[0]).toBe('0:01.005')
    expect(copied(parseTimecode('1:23+8'))?.[0]).toBe('1:31')
    expect(copied(parseTimecode('1:23-8.5s'))?.[0]).toBe('1:14.5')
    expect(copied(parseTimecode('90秒+1:00'))?.[0]).toBe('2:30')
    // 0.1 + 0.2 这种不留浮点尾巴
    expect(copied(parseTimecode('0:00.1+0:00.2'))).toEqual(['0:00.3', '0.3'])
  })

  it('全角冒号、加减号也认', () => {
    expect(copied(parseTimecode('０１：２３＋０：４５'))?.[0]).toBe('02:08')
    expect(copied(parseTimecode('01：23−0：03'))?.[0]).toBe('01:20')
  })

  it('写了帧率时多给总帧数，单个时间码也能换', () => {
    expect(shown(parseTimecode('01:23+0:45 @60'))).toEqual(['02:08', '7680 帧', '128 秒'])
    expect(shown(parseTimecode('1:23 60fps'))).toEqual(['4980 帧', '83 秒'])
    expect(copied(parseTimecode('0:10 @29.97'))?.[0]).toBe('299.7')
  })

  it('四段的最后一段是帧，满帧进一秒', () => {
    expect(shown(parseTimecode('00:01:23:12+00:00:45:20 @30'))).toEqual(['00:02:09:02', '3872 帧'])
    expect(shown(parseTimecode('00:01:00:00 @24'))).toEqual(['1440 帧'])
    expect(copied(parseTimecode('00:00:02:00-00:00:00:01 @25'))).toEqual(['00:00:01:24', '49'])
    // 和不带帧的混着加
    expect(copied(parseTimecode('00:00:10:15+0:05 @30'))?.[0]).toBe('00:00:15:15')
  })

  it('带帧又没写帧率：60 和 30 结果不同就都列，一样就只列一个', () => {
    expect(shown(parseTimecode('00:01:23:12+00:00:45:20'))).toEqual(['00:02:08:32 @60', '00:02:09:02 @30'])
    expect(shown(parseTimecode('00:00:10:05+00:00:10:05'))).toEqual(['00:00:20:10'])
    // 出现 30 以上的帧，只可能是 60
    expect(shown(parseTimecode('00:00:10:45+00:00:10:45'))).toEqual(['00:00:21:30'])
    expect(parseTimecode('00:00:10:12+00:00:10:30 @24')).toBeNull()
  })

  it('钟点、比例、起止时间、算式不管', () => {
    for (const text of ['1:23', '16:9', '01:23:45', '9:00-17:00', '10:30-11:30', '10:30-12', '1+2', '12+30', '1:23+', '+1:23',
      '1:23+abc', '1:2+3:4', '1:23*2', '3:15-17', 'localhost:8080', '1:23 @', '::1', '1:23 @0', '10:30 会议', '2026-12-22 10:30']) {
      expect(parseTimecode(text), text).toBeNull()
    }
  })
})
