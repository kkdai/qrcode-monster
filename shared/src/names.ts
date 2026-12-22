export const LANGUAGES = ['zh-TW', 'en', 'ja'] as const
export type Language = (typeof LANGUAGES)[number]
export type Localized = Record<Language, string>
export type StageNames = readonly [Localized, Localized, Localized]

const n = (zh: string, en: string, ja: string): Localized => ({ 'zh-TW': zh, en, ja })

export const FAMILY_NAMES = {
  fire: [
    [n('火苗仔', 'Kindlet', 'ヒダネコ'), n('燎尾獸', 'Blazetail', 'モエオ'), n('焚天尾王', 'Pyrelord', 'ゴウカオウ')],
    [n('炭球球', 'Coalby', 'スミマル'), n('熔甲獸', 'Slagshell', 'ヨウガイ'), n('熔岩堡壘', 'Magmabast', 'マグマトリデ')],
    [n('燭小靈', 'Wickling', 'ロウビ'), n('燈焰使', 'Lanterra', 'トモシビ'), n('萬燈炎主', 'Candelarch', 'マントウヌシ')],
    [n('紅絨狐', 'Embkit', 'アカコン'), n('赤焰狐', 'Flarefox', 'カエンコ'), n('九焰靈狐', 'Vulpyre', 'レイエンコ')],
    [n('火花雛', 'Sparchick', 'ヒバナッチ'), n('焰翼鳥', 'Flamewing', 'ホムラドリ'), n('曜日炎鳳', 'Solphoenix', 'ヒノオオトリ')],
    [n('爆栗鼠', 'Popnut', 'ハゼリス'), n('爆炎鼠', 'Burstail', 'バクエンリス'), n('轟爆鼠將', 'Kaboomor', 'ゴウバクショウ')],
    [n('溫泉蜥', 'Warmander', 'ヌクトカゲ'), n('灼鱗蜥', 'Scorchscale', 'ヤケウロコ'), n('炎獄龍蜥', 'Infernodon', 'エンゴクリュウ')],
    [n('煤角羔', 'Sootlamb', 'ススメエ'), n('火角羊', 'Cinderam', 'ヒヅノヒツジ'), n('烈陽角王', 'Sunhorn', 'ヒヅノオウ')],
  ],
  water: [
    [n('水珠寶', 'Dripple', 'シズクン'), n('漣波獸', 'Ripplor', 'ナミモン'), n('滄海之主', 'Tidarch', 'ワダツヌシ')],
    [n('泡泡魚', 'Bubfin', 'アワウオ'), n('浪鰭魚', 'Wavefin', 'ナミヒレ'), n('怒濤鰭龍', 'Surgedrake', 'ドトウリュウ')],
    [n('小潮龜', 'Shellet', 'シオガメ'), n('礁甲龜', 'Reefback', 'イワガメ'), n('浮島玄龜', 'Atollus', 'シマガメオウ')],
    [n('雨蛙仔', 'Drizzfrog', 'アマピョン'), n('雨鳴蛙', 'Raincroak', 'アマナキ'), n('暴雨蛙王', 'Monsoonarch', 'ゴウウガマ')],
    [n('冰晶兔', 'Frostbun', 'コオリウサ'), n('霜耳兔', 'Rimehare', 'シモミミ'), n('極寒兔神', 'Glacihare', 'ヒョウガウサ')],
    [n('軟波母', 'Jellop', 'プカリ'), n('流光水母', 'Glowmedusa', 'ホタルクラゲ'), n('深淵水母后', 'Abyssella', 'シンカイヒメ')],
    [n('獺小弟', 'Otterkin', 'コツメン'), n('激流獺', 'Rapidotter', 'ハヤセウソ'), n('江河獺帥', 'Riverlord', 'タイガショウ')],
    [n('珍珠蚌', 'Pearlit', 'タマガイ'), n('月華蚌', 'Moonclam', 'ツキハマグリ'), n('蜃樓貝君', 'Miragius', 'シンキロウ')],
  ],
  electric: [
    [n('靜電球', 'Staticub', 'パチダマ'), n('電弧獸', 'Arcbeast', 'アークジュウ'), n('雷霆巨獸', 'Voltitan', 'ライテイジュウ')],
    [n('閃閃鼬', 'Zipweasel', 'ピカイタチ'), n('疾雷鼬', 'Boltferret', 'ハヤテイタチ'), n('迅雷鼬神', 'Fulgurax', 'ジンライシン')],
    [n('電芽蟲', 'Sparkgrub', 'デンチュウ'), n('蓄電繭', 'Cocoil', 'チクデンマユ'), n('雷翼蛾', 'Stormoth', 'ライガ')],
    [n('鳴雷雀', 'Peepzap', 'ライスズメ'), n('雷羽鷹', 'Thundkite', 'ライウダカ'), n('轟天雷鵬', 'Skyvolt', 'ゴウライチョウ')],
    [n('磁力仔', 'Magnib', 'ジシャッコ'), n('磁暴獸', 'Fluxor', 'ジランジュウ'), n('極磁帝', 'Polarex', 'キョクジテイ')],
    [n('插頭貓', 'Plugcat', 'プラグニャ'), n('電紋豹', 'Voltpard', 'デンモンヒョウ'), n('雷紋虎皇', 'Raijaguar', 'ライモンコウ')],
    [n('燈泡羊', 'Bulbaa', 'ランプメエ'), n('蓄光羊', 'Lumiram', 'ヒカリヒツジ'), n('天光角皇', 'Auroram', 'テンコウコウ')],
    [n('火花蜥', 'Zaplet', 'ビリトカゲ'), n('導雷蜥', 'Conductail', 'ドウライトカゲ'), n('雷角龍', 'Teslagon', 'ライカクリュウ')],
  ],
  wood: [
    [n('嫩芽仔', 'Sproutle', 'メバエン'), n('枝葉獸', 'Leafhorn', 'エダハジュウ'), n('蒼林守主', 'Sylvarch', 'モリヌシ')],
    [n('蘑菇丁', 'Capling', 'キノッコ'), n('傘菇衛', 'Shroomguard', 'カサモリ'), n('菌林長老', 'Mycelder', 'キンリンオウ')],
    [n('藤小蛇', 'Vinelet', 'ツルヘビ'), n('纏藤蟒', 'Coilvine', 'カラミヅル'), n('萬蔓巨蟒', 'Jungleviath', 'ミツリンジャ')],
    [n('橡果熊', 'Acornub', 'ドングマ'), n('樹皮熊', 'Barkbear', 'キカワグマ'), n('古木熊王', 'Oakursa', 'ロウボクグマ')],
    [n('花苞蝶', 'Budfly', 'ツボミチョウ'), n('綻花蝶', 'Bloomwing', 'ハナバネ'), n('百花蝶后', 'Florempress', 'ヒャッカジョオウ')],
    [n('草耳鹿', 'Grassfawn', 'クサジカ'), n('青角鹿', 'Verdstag', 'アオヅノ'), n('森羅神鹿', 'Elderantler', 'シンラロク')],
    [n('仙人球', 'Prickit', 'トゲボウ'), n('刺拳掌', 'Cactboxer', 'サボパンチ'), n('荒漠刺帝', 'Saguarex', 'サバクテイ')],
    [n('種子龜', 'Seedurtle', 'タネガメ'), n('苔背龜', 'Mossback', 'コケガメ'), n('背森玄龜', 'Grovoise', 'モリガメオウ')],
  ],
} as const satisfies Record<string, readonly StageNames[]>
