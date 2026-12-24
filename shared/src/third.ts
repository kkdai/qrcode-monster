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
    family(own('frycart'), n('酥酥丁', 'Crispup', 'カリポン'), n('油鍋推車', 'Frycart', 'アゲヤタイ'), n('夜市炸霸', 'Sizzlord', 'ヨイチアゲオウ')),
    family(own('bento'), n('熱便當', 'Bentot', 'ホカベン'), n('雙層飯盒', 'Stackmeal', 'ニダンベン'), n('滿漢飯匣王', 'Feastbox', 'ゴチソウバコ')),
    family(own('scooter'), n('噗噗仔', 'Puttlet', 'ブロロン'), n('疾風噗噗', 'Zoomputt', 'ハヤテブロ'), n('烈焰鐵騎', 'Blazerider', 'レッカテッキ')),
    family(own('coil'), n('盤盤煙', 'Coiling', 'ウズケム'), n('繚煙圈', 'Smokering', 'ケムリワ'), n('鎮夜香龍', 'Nightcoil', 'ヨモリコウリュウ')),
    family(own('puffer'), n('米香砰', 'Popuff', 'ポンコメ'), n('轟米炮車', 'Puffcannon', 'ポンガシホウ'), n('豐香炮王', 'Grandpuff', 'ホウコウホウオウ')),
    family(own('steamer'), n('小蒸籠', 'Steamlet', 'ムシコ'), n('疊蒸籠', 'Tierpuff', 'カサネムシ'), n('雲蒸籠尊', 'Cloudsteamer', 'ウンジョウセイロ')),
    family(own('mooncake'), n('酥月丸', 'Mooncrumb', 'ゲッペイボ'), n('烤月餅', 'Bakemoon', 'ヤキゲッペイ'), n('團圓月尊', 'Reunimoon', 'ダンランゲツ')),
  ],
  water: [
    family(own('umbrella'), n('小花傘', 'Drizzlet', 'アマガサコ'), n('撐雨傘', 'Parasplash', 'アマヤドリ'), n('萬雨傘王', 'Monsoonshade', 'バンウガサ')),
    family(own('boots'), n('啪嗒鞋', 'Puddlet', 'ピチャグツ'), n('踩水靴', 'Splashboot', 'ミズブミ'), n('涉洪靴將', 'Floodstride', 'コウズイグツ')),
    family(own('scoopbasin'), n('撈魚盆', 'Scooplet', 'スクイッコ'), n('金鱗水盆', 'Goldbasin', 'キンギョバチ'), n('夜市魚王池', 'Koifestival', 'ヨミセイケヌシ')),
    family(own('watertank'), n('小水塔', 'Tankid', 'タンクン'), n('屋頂水塔', 'Roofcistern', 'ヤネタンク'), n('蓄海塔君', 'Reservault', 'チョスイロウ')),
    family(own('dragonboat'), n('小划舟', 'Paddlet', 'コギブネ'), n('競渡舟', 'Racehull', 'セリブネ'), n('破浪龍舟', 'Waveloong', 'ハトウリュウシュウ')),
    family(own('zongzi'), n('小肉粽', 'Dumplet', 'チマキッコ'), n('粽角兵', 'Leafknight', 'カドチマキ'), n('滿串粽帥', 'Tasselord', 'タバチマキ')),
    family(own('shavedice'), n('剉冰球', 'Shavelet', 'カキゴロ'), n('雪花冰', 'Snowbowl', 'ユキモリ'), n('冰山冰皇', 'Glacisundae', 'ヒョウザンテイ')),
    family(own('slippers'), n('拖拖', 'Flipling', 'ペタリ'), n('藍白雙拖', 'Twinflop', 'ニソクペタ'), n('踏浪拖王', 'Surfsole', 'ナミノリゲタオウ')),
  ],
  // Still to be drawn. No event monster of these elements can be issued yet.
  electric: [],
  wood: [],
}
