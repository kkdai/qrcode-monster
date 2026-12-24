import { n, type Localized } from './family.ts'
import type { QuestDef, QuestDelta } from './quests.ts'
import { dayOf } from './save.ts'
import type { Element } from './species.ts'

export type FestivalId = 'newyear' | 'ghost' | 'midautumn' | 'christmas'

export interface FestivalDef {
  id: FestivalId
  name: Localized
  /** The festival's Gregorian date in a given year, or null when the table does not reach it. */
  date(year: number): string | null
  /** The festival runs from this many days before the festival to this many after it, both included. */
  before: number
  after: number
  quests: readonly [QuestDef, QuestDef, QuestDef]
  story: readonly Localized[]
  featured: { element: Element; family: number }
}

/*
 * Lunar festivals by Gregorian date. Each year was read on two pages that agree (2026-12-25):
 *   Lunar New Year: travelchinaguide.com/essential/holidays/new-year/dates.htm, chinatravel.com/chinese-new-year/date
 *   Ghost Festival (7/15): chinese.netchai.jp/festivals/hungry-ghost-festival, chinaculturepro.com/zhongyuan-festival
 *   Mid-Autumn (8/15): travelchinaguide.com/essential/holidays/when-is-mid-autumn-festival.htm,
 *     studycli.org/chinese-holidays/mid-autumn-festival
 * ICU's Chinese calendar puts the 2027 and 2030 new years a day off; the pages above are used.
 */
const listed = (dates: Record<number, string>) => (year: number) => dates[year] ?? null

export const FESTIVALS: readonly FestivalDef[] = [
  {
    id: 'newyear',
    name: n('春節', 'Lunar New Year', '春節'),
    date: listed({ 2027: '2027-02-06', 2028: '2028-01-26', 2029: '2029-02-13', 2030: '2030-02-03' }),
    before: 7,
    after: 7,
    quests: [
      { kind: 'win', target: 3 },
      { kind: 'catch', target: 1 },
      { kind: 'scan', target: 2 },
    ],
    story: [
      n('過年了，鎮上家家戶戶掛起紅燈籠。', 'It is New Year, and red lanterns hang from every door in town.', 'お正月です。町じゅうの家に赤い提灯が下がりました。'),
      n('廣場傳來「砰」的一聲，接著是米香味。', 'A loud pop comes from the square, then the smell of puffed rice.', '広場で「ポン！」と音がして、ポン菓子の香りがします。'),
      n('聽說有隻小傢伙，每年都循著香味跑回來。', 'They say a little one follows that smell home every year.', '毎年その香りをたどって帰ってくる子がいるそうです。'),
      n('幫鄰居們做完年前的事，再去找找看吧。', 'Help the neighbours get ready, then go and look for it.', '年越しの手伝いを済ませて、探しに行きましょう。'),
    ],
    featured: { element: 'fire', family: 21 },
  },
  {
    id: 'ghost',
    name: n('中元', 'Ghost Festival', '中元節'),
    date: listed({ 2027: '2027-08-16', 2028: '2028-09-03', 2029: '2029-08-24', 2030: '2030-08-13' }),
    before: 7,
    after: 7,
    quests: [
      { kind: 'win', target: 3 },
      { kind: 'scan', target: 1 },
      { kind: 'levelUp', target: 2 },
    ],
    story: [
      n('農曆七月，街坊擺起供桌，請遠道而來的好兄弟吃頓飯。', 'In the seventh lunar month neighbours set tables of food for spirits far from home.', '旧暦七月、町では遠くから来る霊のためにお供えの卓を並べます。'),
      n('大家點起祈福的燈，願每個人都找得到回家的路。', 'They light lamps of blessing so that everyone can find the way home.', 'みんなが帰り道に迷わないよう、祈りの灯をともします。'),
      n('有盞燈的火光特別溫柔，像是在幫忙引路。', 'One lamp burns very gently, as if it is showing the way.', 'ひとつの灯だけがやさしくゆれて、道案内をしているようです。'),
      n('帶著敬意把事情做好，也許能和它打個招呼。', 'Do your part with respect, and you may get to greet it.', '心をこめて手伝えば、あいさつできるかもしれません。'),
    ],
    featured: { element: 'fire', family: 16 },
  },
  {
    id: 'midautumn',
    name: n('中秋', 'Mid-Autumn', '中秋節'),
    date: listed({ 2027: '2027-09-15', 2028: '2028-10-03', 2029: '2029-09-22', 2030: '2030-09-12' }),
    before: 9,
    after: 4,
    quests: [
      { kind: 'catch', target: 2 },
      { kind: 'win', target: 2 },
      { kind: 'scan', target: 1 },
    ],
    story: [
      n('月亮一天比一天圓，巷口飄出烤肉香。', 'The moon grows rounder each night, and the lanes smell of barbecue.', '月が日ごとに丸くなり、路地から焼き肉の香りがします。'),
      n('孩子們剝著柚子，把柚皮戴在頭上。', 'Children peel pomelos and wear the rinds as hats.', '子どもたちは文旦をむいて、皮を帽子にしています。'),
      n('有顆小柚子好像偷偷跟著大家走。', 'One small pomelo seems to be following everyone around.', '小さな文旦がひとつ、こっそりついて来ているようです。'),
    ],
    featured: { element: 'wood', family: 19 },
  },
  {
    id: 'christmas',
    name: n('耶誕', 'Christmas', 'クリスマス'),
    date: (year) => `${year}-12-25`,
    before: 7,
    after: 6,
    quests: [
      { kind: 'win', target: 4 },
      { kind: 'catch', target: 1 },
      { kind: 'levelUp', target: 1 },
    ],
    story: [
      n('冬天的風一吹，鎮上的屋簷亮起彩色小燈。', 'A winter wind blows, and little coloured lights come on along the eaves.', '冬の風が吹くと、町の軒先に色とりどりの灯りがともります。'),
      n('可是有一串燈總是自己閃個不停。', 'One string of them will not stop blinking by itself.', 'ところが、ひと続きの灯りだけが勝手にまたたいています。'),
      n('仔細一看，原來有隻小傢伙混在裡面玩。', 'Look closely: a little one is playing among the bulbs.', 'よく見ると、小さな子がまぎれて遊んでいました。'),
      n('幫忙把燈掛好，它應該會願意下來見你。', 'Help hang the lights and it may come down to meet you.', '飾りつけを手伝えば、下りて来てくれそうです。'),
    ],
    featured: { element: 'electric', family: 16 },
  },
]

export interface ActiveFestival {
  def: FestivalDef
  /** One per festival per year, so next year's can be earned again. */
  key: string
  from: string
  to: string
}

const DAY_MS = 86_400_000
const shift = (day: string, days: number) => dayOf(Date.parse(`${day}T00:00:00+08:00`) + days * DAY_MS)

/** The festival running on an Asia/Taipei calendar day. */
export function festivalOfDay(day: string): ActiveFestival | null {
  const year = Number(day.slice(0, 4))
  for (const def of FESTIVALS) {
    // A festival around early January can start in the previous year.
    for (const festivalYear of [year, year + 1]) {
      const date = def.date(festivalYear)
      if (!date) continue
      const from = shift(date, -def.before)
      const to = shift(date, def.after)
      if (day >= from && day <= to) return { def, key: `${def.id}:${festivalYear}`, from, to }
    }
  }
  return null
}

export interface FestivalSave {
  key: string
  progress: number[]
  /** Encounters with the featured family that ended without capturing it. */
  misses: number
  claimed: boolean
}

export const emptyFestivalSave = (key = ''): FestivalSave => ({ key, progress: [0, 0, 0], misses: 0, claimed: false })

export const festivalDone = (def: FestivalDef, save: FestivalSave) => def.quests.every((quest, index) => (save.progress[index] ?? 0) >= quest.target)

/** Counts play towards the running festival's quests. */
export function applyFestivalProgress(player: { festival?: FestivalSave }, delta: QuestDelta, day: string) {
  const festival = festivalOfDay(day)
  if (!festival) return
  if (player.festival?.key !== festival.key) player.festival = emptyFestivalSave(festival.key)
  const { progress } = player.festival
  festival.def.quests.forEach((quest, index) => {
    progress[index] = Math.min(quest.target, (progress[index] ?? 0) + (delta[quest.kind] ?? 0))
  })
}
