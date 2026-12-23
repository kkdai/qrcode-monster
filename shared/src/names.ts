import {
  bear, beast, bird, butterfly, cactus, clam, deer, droplet, fish, fox, frog, golem, jelly, lantern, lizard,
  magnet, moth, mushroom, otter, quad, rabbit, ram, serpent, snail, sprout, squirrel, turtle, weasel, type Form,
} from './forms.ts'

export const LANGUAGES = ['zh-TW', 'en', 'ja'] as const
export type Language = (typeof LANGUAGES)[number]
export type Localized = Record<Language, string>
export type StageNames = readonly [Localized, Localized, Localized]

export interface Family {
  form: Form
  names: StageNames
}

const family = (form: Form, ...names: [Localized, Localized, Localized]): Family => ({ form, names })

const n = (zh: string, en: string, ja: string): Localized => ({ 'zh-TW': zh, en, ja })

export const FAMILY_NAMES = {
  fire: [
    family(quad('pointed', 'flame'), n('火苗仔', 'Kindlet', 'ヒダネコ'), n('燎尾獸', 'Blazetail', 'モエオ'), n('焚天尾王', 'Pyrelord', 'ホムラテイオ')),
    family(golem, n('炭球球', 'Coalby', 'スミマル'), n('熔甲獸', 'Slagshell', 'ヨウガイ'), n('熔岩堡壘', 'Magmabast', 'マグマトリデ')),
    family(lantern, n('燈籠仔', 'Paperglow', 'チョウチンボ'), n('提燈童', 'Lanternin', 'アンドンドウジ'), n('千燈宮主', 'Festivarch', 'センドウミコト')),
    family(fox, n('紅絨狐', 'Embkit', 'コギツネビ'), n('赤焰狐', 'Flarefox', 'ヒイロギツネ'), n('天焰靈狐', 'Wispyre', 'テンコホムラ')),
    family(bird('flame'), n('火花雛', 'Sparchick', 'ヒヨビ'), n('焰翼鳥', 'Flamewing', 'ホムラドリ'), n('曜日炎鳳', 'Solphoenix', 'ヒノオオトリ')),
    family(squirrel, n('爆栗鼠', 'Popnut', 'ハゼリス'), n('爆炎鼠', 'Burstail', 'バクエンリス'), n('轟爆鼠將', 'Kaboomor', 'ゴウバクショウ')),
    family(lizard('flame'), n('溫泉蜥', 'Basklet', 'ヌクトカゲ'), n('灼鱗蜥', 'Scorchscale', 'ヤケウロコ'), n('炎獄龍蜥', 'Infernodon', 'エンゴクリュウ')),
    family(ram, n('煤角羔', 'Sootlamb', 'ススメエ'), n('火角羊', 'Cinderam', 'ヒヅノヒツジ'), n('烈陽角王', 'Sunhorn', 'ヒヅノオウ')),
  ],
  water: [
    family(droplet, n('水珠寶', 'Dripple', 'シズクン'), n('漣波獸', 'Ripplor', 'ナミオドリ'), n('滄海之主', 'Tidarch', 'ワダツヌシ')),
    family(fish, n('泡泡魚', 'Bubfin', 'アワウオ'), n('浪鰭魚', 'Wavefin', 'ナミヒレ'), n('怒濤鰭龍', 'Surgedrake', 'ドトウリュウ')),
    family(turtle('rock'), n('小潮龜', 'Shellet', 'シオガメ'), n('礁甲龜', 'Reefback', 'イワガメ'), n('浮島玄龜', 'Atollus', 'シマガメオウ')),
    family(frog, n('雨蛙仔', 'Drizzfrog', 'アマピョン'), n('雨鳴蛙', 'Raincroak', 'アマナキ'), n('暴雨蛙王', 'Monsoonarch', 'ゴウウガマ')),
    family(rabbit, n('冰晶兔', 'Frostbun', 'コオリウサ'), n('霜耳兔', 'Rimehare', 'シモミミ'), n('極寒兔神', 'Glacihare', 'ヒョウガウサ')),
    family(jelly, n('軟波母', 'Jellop', 'プカリ'), n('流光水母', 'Glowmedusa', 'ホタルクラゲ'), n('深淵水母后', 'Abyssella', 'シンカイヒメ')),
    family(otter, n('獺小弟', 'Otterkin', 'コツメン'), n('激流獺', 'Rapidotter', 'ハヤセウソ'), n('江河獺帥', 'Riverlord', 'タイガショウ')),
    family(clam, n('珍珠蚌', 'Pearlit', 'タマガイ'), n('月華蚌', 'Moonclam', 'ツキハマグリ'), n('蜃樓貝君', 'Miragius', 'シンキロウ')),
  ],
  electric: [
    family(beast, n('靜電球', 'Staticub', 'パチダマ'), n('電弧獸', 'Arcbeast', 'アークジュウ'), n('雷霆巨獸', 'Voltitan', 'ライテイジュウ')),
    family(weasel, n('閃閃鼬', 'Zipweasel', 'ハシリイタチ'), n('疾雷鼬', 'Boltferret', 'ハヤテイタチ'), n('迅雷鼬神', 'Fulgurax', 'ジンライシン')),
    family(moth, n('電芽蟲', 'Sparkgrub', 'デンチュウ'), n('蓄電繭', 'Cocoil', 'チクデンマユ'), n('雷翼蛾', 'Stormoth', 'ライガ')),
    family(bird('bolt'), n('鳴雷雀', 'Peepzap', 'ライスズメ'), n('雷羽鷹', 'Thundkite', 'ライウダカ'), n('轟天雷鵬', 'Skyvolt', 'ゴウライチョウ')),
    family(magnet, n('磁力仔', 'Magnib', 'ジシャッコ'), n('磁暴獸', 'Fluxor', 'ジランジュウ'), n('極磁帝', 'Polarex', 'キョクジテイ')),
    family(quad('pointed', 'plug'), n('插頭貓', 'Plugcat', 'プラグニャ'), n('電紋豹', 'Voltpard', 'デンモンヒョウ'), n('雷紋虎皇', 'Raijaguar', 'ライモンコウ')),
    family(snail, n('燈泡蝸', 'Glimsnail', 'ランプツムリ'), n('蓄光蝸', 'Lumishell', 'ヒカリマイマイ'), n('極光蝸皇', 'Aurorcoil', 'テンコウマイマイ')),
    family(lizard('bolt'), n('火花蜥', 'Zaplet', 'ビリトカゲ'), n('導雷蜥', 'Conductail', 'ドウライトカゲ'), n('雷角龍', 'Teslagon', 'ライカクリュウ')),
  ],
  wood: [
    family(sprout, n('嫩芽仔', 'Sproutle', 'メバエン'), n('枝葉獸', 'Leafhorn', 'エダハジュウ'), n('蒼林守主', 'Sylvarch', 'モリヌシ')),
    family(mushroom, n('蘑菇丁', 'Capling', 'コガサタケ'), n('傘菇衛', 'Shroomguard', 'カサモリ'), n('菌林長老', 'Mycelder', 'キンリンオウ')),
    family(serpent, n('藤小蛇', 'Vinelet', 'ツルヘビ'), n('纏藤蟒', 'Coilvine', 'カラミヅル'), n('萬蔓巨蟒', 'Jungleviath', 'ミツリンジャ')),
    family(bear, n('橡果熊', 'Acornub', 'ドングマ'), n('樹皮熊', 'Barkbear', 'キカワグマ'), n('古木熊王', 'Oakursa', 'ロウボクグマ')),
    family(butterfly, n('花苞蝶', 'Budfly', 'ツボミチョウ'), n('綻花蝶', 'Bloomwing', 'ハナバネ'), n('百花蝶后', 'Florempress', 'ヒャッカジョオウ')),
    family(deer, n('草耳鹿', 'Grassfawn', 'クサジカ'), n('青角鹿', 'Verdstag', 'アオヅノ'), n('森羅神鹿', 'Elderantler', 'シンラロク')),
    family(cactus, n('仙人球', 'Prickit', 'トゲボウ'), n('刺拳掌', 'Cactboxer', 'サボパンチ'), n('荒漠刺帝', 'Saguarex', 'サバクテイ')),
    family(turtle('garden'), n('種子龜', 'Seedurtle', 'タネガメ'), n('苔背龜', 'Mossback', 'コケガメ'), n('背森玄龜', 'Canopex', 'モリガメオウ')),
  ],
} as const satisfies Record<string, readonly Family[]>
