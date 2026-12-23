import { family, n } from './family.ts'
import { own } from './forms.ts'

/** The second eight families of each element. Every one has a body plan of its own. Append only: see speciesOf. */
export const SECOND_GENERATION = {
  fire: [
    family(own('crab'), n('椒殼蟹', 'Peppinch', 'トウガニ'), n('麻辣蟹', 'Chilclaw', 'カラミガニ'), n('沸鼎蟹王', 'Cauldrusk', 'ナベガニオウ')),
    family(own('loong'), n('炮仗龍', 'Poppydrake', 'バクチクタツ'), n('鞭炮龍', 'Firecoil', 'レンバクリュウ'), n('慶典火龍', 'Galadragon', 'サイテンカリュウ')),
    family(own('bat'), n('煤煙蝠', 'Smudgebat', 'ススコウモリ'), n('燼翼蝠', 'Ashwing', 'モエバネ'), n('焚夜蝠王', 'Nocturnash', 'ヤエンコウ')),
    family(own('teapot'), n('小陶壺', 'Teakin', 'コドビン'), n('沸茶壺', 'Brewbelly', 'ワキドビン'), n('炎窯壺仙', 'Kilnsage', 'カマドセンニン')),
    family(own('beetle'), n('火星甲', 'Emberbug', 'ヒノコムシ'), n('燼角甲', 'Charhorn', 'スミカブト'), n('熔角將軍', 'Forgebeetle', 'ヨウカクショウ')),
    family(own('lion'), n('小醒獅', 'Lionlet', 'コジシ'), n('舞焰獅', 'Dancemane', 'マイジシ'), n('祥火獅王', 'Fortuneo', 'ズイエンジシ')),
    family(own('monkey'), n('湯泉猴', 'Steamonk', 'ユザル'), n('炙掌猴', 'Searpalm', 'ヤケテザル'), n('火山猿聖', 'Volcanape', 'カザンエンセイ')),
    family(own('pangolin'), n('炭鱗甲', 'Scalecoal', 'スミウロコ'), n('赤鱗甲', 'Rollscorch', 'アカヨロイ'), n('焰鎧甲王', 'Armagnite', 'エンガイオウ')),
  ],
  water: [
    family(own('octopus'), n('墨墨章', 'Inkbob', 'スミダコ'), n('旋腕章', 'Swirlarm', 'ウズアシ'), n('深海墨皇', 'Abysstopus', 'シンカイスミオウ')),
    family(own('ray'), n('小飛魟', 'Skimray', 'コエイ'), n('滑浪魟', 'Glideray', 'ナミスベリ'), n('天幕魟后', 'Veilray', 'テンマクヒメ')),
    family(own('seahorse'), n('海馬苗', 'Curlpony', 'ウミコマ'), n('潮騎海馬', 'Tidesteed', 'シオコマ'), n('珊瑚龍駒', 'Coraloong', 'サンゴリュウマ')),
    family(own('penguin'), n('冰滴企', 'Dropguin', 'シズクペン'), n('滑雪企', 'Sledguin', 'スベリペン'), n('冰原企皇', 'Glacemperor', 'ヒョウゲンオウ')),
    family(own('whale'), n('噴噴鯨', 'Spoutlet', 'シオフキコ'), n('巡洋鯨', 'Cruisewhale', 'メグリクジラ'), n('鯨島之主', 'Islewhale', 'クジラジマ')),
    family(own('shark'), n('鋸齒鯊', 'Nibshark', 'カミザメ'), n('疾浪鯊', 'Rushfin', 'ハヤナミザメ'), n('怒海鯊將', 'Maelshark', 'ドカイザメ')),
    family(own('heron'), n('小白鷺', 'Egretling', 'コサギリ'), n('涉水鷺', 'Wadewing', 'ワタリサギ'), n('鏡湖鷺仙', 'Mirrorheron', 'カガミサギ')),
    family(own('boba'), n('珍奶杯', 'Bobacup', 'タピカップ'), n('搖搖杯', 'Shakeboba', 'シェイクティー'), n('珍珠奶霸', 'Bobarch', 'タピオカオウ')),
  ],
  electric: [
    family(own('robot'), n('電玩仔', 'Pixbot', 'ピコロボ'), n('機台兵', 'Arcadroid', 'アーケロボ'), n('街機霸王', 'Jackpotron', 'ゲーセンオウ')),
    family(own('eel'), n('電絲鰻', 'Wireel', 'デンセンウナギ'), n('高壓鰻', 'Voltcoil', 'コウアツウナギ'), n('雷淵鰻龍', 'Abyssvolt', 'ライエンリュウ')),
    family(own('spider'), n('織電蛛', 'Webspark', 'デンシグモ'), n('電網蛛', 'Gridspin', 'アミデンキ'), n('天網蛛后', 'Netarantula', 'テンモウジョオウ')),
    family(own('owl'), n('雷達鴞', 'Blipowl', 'ピコフクロウ'), n('夜訊鴞', 'Signowl', 'ヤシンフクロウ'), n('星電鴞賢', 'Astrowl', 'ホシヨミフクロウ')),
    family(own('hedgehog'), n('靜電蝟', 'Staticurl', 'ビリハリ'), n('雷針蝟', 'Needlebolt', 'ライバリ'), n('萬雷蝟王', 'Stormquill', 'バンライハリオウ')),
    family(own('cloud'), n('小雷雲', 'Grumblet', 'ゴロクモ'), n('積雨雲', 'Nimbolt', 'ニュウドウゴロ'), n('風暴雲神', 'Cumulord', 'アラシグモガミ')),
    family(own('dragonfly'), n('閃翅蜓', 'Flickerfly', 'ヒカリトンボ'), n('電光蜓', 'Boltwing', 'デンコウヤンマ'), n('雷霆蜓帝', 'Dragonvolt', 'ライテイヤンマ')),
    family(own('dog'), n('電波犬', 'Radiopup', 'デンパケン'), n('訊號犬', 'Signalhound', 'シグナルドッグ'), n('雷塔犬王', 'Towerhound', 'ライトウケンオウ')),
  ],
  wood: [
    family(own('mantis'), n('草刀螂', 'Grassickle', 'クサカマ'), n('葉刃螂', 'Bladeleaf', 'ハガマ'), n('翠影刀聖', 'Verdantis', 'スイエイケンセイ')),
    family(own('flytrap'), n('小捕草', 'Snapbud', 'パクリソウ'), n('咬咬草', 'Chompstem', 'カミツキソウ'), n('食靈花王', 'Gulpetal', 'オオグイカオウ')),
    family(own('pineapple'), n('鳳梨丁', 'Pinelet', 'パイナッコ'), n('鳳梨盾兵', 'Pineguard', 'パイナガード'), n('黃金鳳梨王', 'Goldenpine', 'キンパイナオウ')),
    family(own('panda'), n('竹寶熊', 'Bamboobear', 'ササパン'), n('竹拳貓熊', 'Bamboxer', 'タケケンパ'), n('竹林宗師', 'Bamboosage', 'チクリンソウシ')),
    family(own('boar'), n('松果豬', 'Pinepig', 'マツボウリ'), n('鬃林豬', 'Thornboar', 'モリイノシシ'), n('山嶽豬神', 'Mountusk', 'ヤマガミシシ')),
    family(own('pheasant'), n('草尾雉', 'Fernchick', 'シダキジ'), n('霧林雉', 'Mistfeather', 'キリキジ'), n('帝翎雉皇', 'Mikadora', 'ミカドキジオウ')),
    family(own('mole'), n('番薯鼠', 'Yamole', 'イモグラ'), n('掘根鼠', 'Rootdigger', 'ネホリグラ'), n('大地薯王', 'Tuberlord', 'ダイチイモオウ')),
    family(own('scarecrow'), n('稻草仔', 'Strawkin', 'ワラボウ'), n('守田草人', 'Fieldwarden', 'タンボモリ'), n('豐收草神', 'Harvestor', 'ホウジュガミ')),
  ],
} as const
