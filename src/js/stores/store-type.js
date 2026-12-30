// 店の種類（コンビニ・外食など）による分類の補正
import { dataState } from '../state.js';
import { midNameToId } from '../categories/category-def.js';

// 店舗タイプ系カテゴリかどうかを判定するキーワード
const STORE_TYPE_KEYWORDS = [
  'コンビニ', '外食', 'テイクアウト', '飲食', 'レストラン',
  'ファスト', 'デリバリー', '惣菜', '弁当', 'カフェ', '居酒屋'
];

export function isStoreTypeCategory(middleName) {
  return STORE_TYPE_KEYWORDS.some(kw => middleName.includes(kw));
}

// ===== 飲食店（外食）のレシートを全品「外食」にそろえる後処理 =====
// AIが居酒屋のビール・サワーだけ「お酒」に分けてしまうことがあるため、
// 分類結果を見て、外食の店と判断できれば残りの商品も外食の中カテゴリへ寄せる。
const DINING_CATEGORY_KEYWORDS = ['外食', '飲食', 'レストラン', '居酒屋'];
// 店名だけで居酒屋と分かるもの（外食の商品がひとつも無いときの判断に使う）
const IZAKAYA_STORE_PATTERN = /居酒屋|酒場|大衆酒|立ち?飲み|立呑|串カツ|串かつ|焼鳥|焼き鳥|やきとり|炉端|もつ焼|鳥貴族|山ちゃん|新時代|てけてけ|鳥メロ|ミライザカ|魚民|白木屋|笑笑|和民|はなの舞|金の蔵|庄や|磯丸水産|塚田農場|一軒め/;
// 飲み物系の中カテゴリ（外食の店でこれだけが外食から外れていたら、注文したドリンクとみなす）
const DRINK_CATEGORY_PATTERN = /お酒|ソフトドリンク|ノンアルコール|乳飲料|ドリンク|飲料/;

function _isDiningCategory(middleName) {
  return !!middleName && DINING_CATEGORY_KEYWORDS.some(kw => middleName.includes(kw));
}

// items：商品配列（middle_category / small_category を書き換える）
// store：店名
// opts.targetIdx：書き換えてよい商品の index 配列（省略時は全商品）
// opts.isIncome(item)：収入の商品か（収入は対象外）
// 戻り値：書き換えた商品の index 配列
export function unifyDiningReceiptItems(items, store, opts = {}) {
  if (!Array.isArray(items) || items.length === 0 || !dataState.categoryDef) return [];
  const isIncome = opts.isIncome || (() => false);
  const expIdx = items.map((_, i) => i).filter(i => items[i] && !isIncome(items[i]));
  if (expIdx.length === 0) return [];

  const diningMids = dataState.categoryDef.map(m => m.middle).filter(_isDiningCategory);
  if (diningMids.length === 0) return [];

  // 外食系に分類された商品を数え、いちばん多い中カテゴリを統一先にする
  const midCount = {};
  expIdx.forEach(i => {
    const mid = items[i].middle_category;
    if (diningMids.includes(mid)) midCount[mid] = (midCount[mid] || 0) + 1;
  });
  const diningTotal = Object.values(midCount).reduce((a, b) => a + b, 0);
  const others = expIdx.filter(i => !midCount[items[i].middle_category]);
  if (others.length === 0) return [];

  const storeIsIzakaya = IZAKAYA_STORE_PATTERN.test(store || '');
  const othersAreDrinks = others.every(i => DRINK_CATEGORY_PATTERN.test(items[i].middle_category || ''));
  const apply =
    (diningTotal > 0 && diningTotal * 2 >= expIdx.length) ||  // 半分以上が外食
    (diningTotal > 0 && othersAreDrinks) ||                     // 外食＋ドリンクだけ
    storeIsIzakaya;                                             // 店名が居酒屋
  if (!apply) return [];

  let target = Object.keys(midCount).sort((a, b) => midCount[b] - midCount[a])[0];
  if (!target) target = diningMids.includes('外食') ? '外食' : diningMids[0];
  const targetSmalls = dataState.categoryDef.find(m => m.middle === target)?.small || [];

  // 小カテゴリ：統一先で最も多いもの → 店名が居酒屋なら「居酒屋」 → 最後の選択肢
  const smallCount = {};
  expIdx.forEach(i => {
    const it = items[i];
    if (it.middle_category === target && targetSmalls.includes(it.small_category)) {
      smallCount[it.small_category] = (smallCount[it.small_category] || 0) + 1;
    }
  });
  let fallbackSmall = Object.keys(smallCount).sort((a, b) => smallCount[b] - smallCount[a])[0];
  if (!fallbackSmall && storeIsIzakaya && targetSmalls.includes('居酒屋')) fallbackSmall = '居酒屋';
  if (!fallbackSmall) fallbackSmall = targetSmalls[targetSmalls.length - 1] || 'その他';

  const allowed = Array.isArray(opts.targetIdx) ? new Set(opts.targetIdx) : null;
  const changed = [];
  others.forEach(i => {
    if (allowed && !allowed.has(i)) return;
    const it = items[i];
    it.middle_category = target;
    it.middle_category_id = midNameToId(target) || null;
    it.small_category = fallbackSmall;
    changed.push(i);
  });
  return changed;
}
