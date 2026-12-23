/**
 * Line breaking for mixed CJK and Latin text. CJK may break between any two characters,
 * except that closing punctuation never starts a line and opening punctuation never ends one.
 */
const NO_START = new Set('、。，．,.!?！？：；:;・…‥」』）］｝】〉》〕)]}”’%％ー～〜ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ々')
const NO_END = new Set('「『（［｛【〈《〔([{“‘')
const CJK = /[\u2e80-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/

/** The smallest pieces a line is made of. A break may fall between any two of them. */
export function breakUnits(text: string): string[] {
  const units: string[] = []
  for (const char of text) {
    const last = units.at(-1)
    const tail = last === undefined ? undefined : [...last].at(-1)!
    const joins =
      last !== undefined &&
      (NO_START.has(char) || NO_END.has(tail!) || (char !== ' ' && tail !== ' ' && !CJK.test(char) && !CJK.test(tail!)))
    if (joins) units[units.length - 1] = last + char
    else units.push(char)
  }
  return units
}

export function wrapText(text: string, width: number, measure: (line: string) => number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = []
    let line = ''
    for (const unit of breakUnits(paragraph)) {
      if (line && measure((line + unit).trimEnd()) > width) {
        lines.push(line.trimEnd())
        line = unit === ' ' ? '' : unit
      } else line += unit
    }
    lines.push(line.trimEnd())
    return lines
  })
}
