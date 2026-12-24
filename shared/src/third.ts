import type { Family } from './family.ts'
import { family, n } from './family.ts'
import { own } from './forms.ts'

/**
 * Event families, themed on Taiwan's towns and festivals. Only the server hands them out (see
 * `EVENT_SUFFIX`). Append only: see speciesOf.
 */
export const THIRD_GENERATION: Record<'fire' | 'water' | 'electric' | 'wood', readonly Family[]> = {
  fire: [
    family(own('skylantern'), n('祈光燈', 'Wishlet', 'ネガイビ'), n('升願燈', 'Risewish', 'ソラアカリ'), n('萬願天燈', 'Skyblessing', 'テントウネガイ')),
    family(own('frycart'), n('酥酥丁', 'Crispup', 'カリポン'), n('油鍋推車', 'Frycart', 'アゲヤタイ'), n('夜市炸霸', 'Wokmonarch', 'ヨイチアゲオウ')),
    family(own('bento'), n('熱便當', 'Bentlet', 'ユゲベン'), n('雙層飯盒', 'Stackmeal', 'ニダンベン'), n('盛宴飯匣王', 'Banquetin', 'ゴチソウバコ')),
    family(own('scooter'), n('噗噗仔', 'Puttlet', 'ブルポッポ'), n('疾風噗噗', 'Zoomputt', 'ハヤテブロ'), n('烈焰鐵騎', 'Blazerider', 'レッカテッキ')),
    family(own('coil'), n('盤盤煙', 'Coiling', 'ウズケム'), n('繚煙圈', 'Smokering', 'ケムリワ'), n('鎮夜香龍', 'Nightcoil', 'ヨモリコウリュウ')),
    family(own('puffer'), n('米香砰', 'Popuff', 'ポンコメ'), n('轟米炮車', 'Puffcannon', 'ポンガシホウ'), n('豐香炮王', 'Grandpuff', 'ホウコウオウ')),
    family(own('steamer'), n('小蒸籠', 'Steamlet', 'ムシコ'), n('疊蒸籠', 'Tierpuff', 'カサネムシ'), n('雲蒸籠尊', 'Cloudsteamer', 'ウンジョウセイロ')),
    family(own('mooncake'), n('酥月丸', 'Mooncrumb', 'ゲッペイボ'), n('烤月餅', 'Crustmoon', 'ヤキゲッペイ'), n('團圓月尊', 'Reunimoon', 'ダンランゲツ')),
  ],
  water: [
    family(own('umbrella'), n('小花傘', 'Drizzlet', 'アマガサコ'), n('撐雨傘', 'Parasplash', 'アマヤドリ'), n('萬雨傘蓋', 'Monsoonshade', 'バンウガサ')),
    family(own('boots'), n('啪嗒鞋', 'Puddlet', 'ピチャグツ'), n('踩水靴', 'Splashboot', 'ミズブミ'), n('涉洪靴將', 'Floodstride', 'コウズイグツ')),
    family(own('scoopbasin'), n('撈魚盆', 'Scooplet', 'スクイッコ'), n('金鱗水盆', 'Goldbasin', 'キンギョバチ'), n('夜市魚王池', 'Koifestival', 'ヨミセイケヌシ')),
    family(own('watertank'), n('小水塔', 'Tankid', 'タンクン'), n('屋頂水塔', 'Roofcistern', 'ヤネタンク'), n('蓄海塔君', 'Reservault', 'チョスイロウ')),
    family(own('dragonboat'), n('小划舟', 'Oarlet', 'コギブネ'), n('競渡舟', 'Racehull', 'セリブネ'), n('破浪龍舟', 'Waveloong', 'ハトウリュウシュウ')),
    family(own('zongzi'), n('小肉粽', 'Dumplet', 'チマキッコ'), n('粽角兵', 'Bladewrap', 'カドチマキ'), n('滿串粽帥', 'Tasselord', 'タバチマキ')),
    family(own('shavedice'), n('剉冰球', 'Shavelet', 'カキゴロ'), n('雪花冰', 'Flurrybowl', 'ユキモリ'), n('冰山冰皇', 'Glacisundae', 'ヒョウザンテイ')),
    family(own('slippers'), n('拖拖', 'Flipling', 'ペタリ'), n('藍白雙拖', 'Twinflop', 'ニソクペタ'), n('踏浪拖王', 'Surfsole', 'ナミノリゲタオウ')),
  ],
  electric: [
    family(own('neonsign'), n('霓閃閃', 'Neonib', 'ネオチカ'), n('霓虹看板', 'Neonboard', 'ネオカンバン'), n('不夜招牌王', 'Nightmarquee', 'フヤジョウオウ')),
    family(own('transbox'), n('小電箱', 'Boxamp', 'デンバコロ'), n('變電箱兵', 'Transbox', 'ヘンデンヘイ'), n('高壓鐵衛', 'Gridbastion', 'コウアツテツエイ')),
    family(own('metro'), n('小車廂', 'Carlet', 'シャリョッコ'), n('通勤快車', 'Commutrain', 'ツウキンマル'), n('環城長龍', 'Looprail', 'カンジョウリュウ')),
    family(own('busstop'), n('小站牌', 'Stoplet', 'テイリュッコ'), n('候車牌', 'Waitpost', 'マチボウヒョウ'), n('終點站長', 'Terminamp', 'シュウテンチョウ')),
    family(own('shutter'), n('捲捲門', 'Rollet', 'ガラガラン'), n('鐵捲衛', 'Shutterguard', 'シャッタエモン'), n('雷鳴鐵閘', 'Thundergate', 'ライメイテッピ')),
    family(own('streetlamp'), n('小路燈', 'Lamplet', 'トモリッコ'), n('雙臂路燈', 'Twinlume', 'フタマタトウ'), n('長夜燈守', 'Vigilume', 'ヨモスガラ')),
    family(own('mailbox'), n('小郵筒', 'Postlet', 'ポストッコ'), n('雙口郵筒', 'Twinslot', 'フタクチポスト'), n('萬信郵長', 'Mailregent', 'バンシンチョウ')),
    family(own('clawbooth'), n('夾夾樂', 'Grablet', 'ツマミン'), n('夾娃娃機', 'Clawbooth', 'ツリアゲダイ'), n('百夾機王', 'Grabsovereign', 'ヒャクツカミ')),
  ],
  wood: [
    family(own('banyan'), n('榕鬚仔', 'Banyanbit', 'ヒゲネッコ'), n('垂鬚榕', 'Beardbough', 'タレヒゲジュ'), n('百年榕公', 'Banyanelder', 'ヒャクネンジュ')),
    family(own('arecapalm'), n('小棕苗', 'Palmlet', 'ヤシナエ'), n('高腳棕', 'Stiltpalm', 'ノッポヤシ'), n('摘星棕王', 'Starfrond', 'ホシツミヤシ')),
    family(own('grille'), n('窗花盆', 'Sillpot', 'マドバチ'), n('鐵窗花架', 'Grillebloom', 'ハナゴウシ'), n('繁花窗主', 'Latticeflora', 'ハナマドヌシ')),
    family(own('pomelo'), n('小柚丸', 'Pomlet', 'ブンタッコ'), n('柚皮帽', 'Peelcap', 'カワボウシ'), n('中秋柚王', 'Pomelord', 'ブンタンオウ')),
    family(own('pigeonloft'), n('小鴿籠', 'Cooplet', 'ハトゴヤン'), n('屋頂鴿舍', 'Roostloft', 'ハトゴテン'), n('歸巢鴿樓', 'Homingkeep', 'キソウロウ')),
    family(own('wicker'), n('小竹簍', 'Wickerkin', 'カゴッコ'), n('竹編籠衛', 'Weaveward', 'アジロモリ'), n('千篾匠尊', 'Canemaster', 'チクサイクシ')),
    family(own('stonelion'), n('小石獅', 'Pebblion', 'コマイシ'), n('守門石獅', 'Gatelion', 'モンバンジシ'), n('鎮庭石尊', 'Stonesteward', 'イシノマモリ')),
    family(own('lotus'), n('小蓮蓬', 'Lotuslet', 'ハスボン'), n('荷葉童', 'Padchild', 'ハスバワラシ'), n('清蓮花君', 'Serenlotus', 'セイレンクン')),
  ],
}
