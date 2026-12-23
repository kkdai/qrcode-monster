import { describe, expect, it } from 'vitest'
import { wrapText } from '../src/ui/wrap.ts'

/** Every character is one unit wide. */
const wrap = (text: string, width: number) => wrapText(text, width, (line) => [...line].length)

describe('line breaking', () => {
  it('never starts a line with closing punctuation', () => {
    expect(wrap('你好嗎。我很好', 3)).toEqual(['你好', '嗎。我', '很好'])
    expect(wrap('すごい！！そうだ', 3)).toEqual(['すご', 'い！！', 'そうだ'])
  })

  it('never ends a line with opening punctuation', () => {
    expect(wrap('他說「走吧」', 3)).toEqual(['他說', '「走', '吧」'])
  })

  it('keeps Latin words whole and honours explicit newlines', () => {
    expect(wrap('Catch a wild monster.', 8)).toEqual(['Catch a', 'wild', 'monster.'])
    expect(wrap('一二\n三', 5)).toEqual(['一二', '三'])
  })
})
