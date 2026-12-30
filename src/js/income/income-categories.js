// 収入カテゴリの読み書き

// ===== 収入カテゴリ管理 =====
const INCOME_CAT_KEY = 'income_categories';
const INCOME_CAT_DEFAULT = ['給与・賞与','お小遣い','副業・フリーランス','投資・運用','売却・フリマ','補助・給付金','その他収入'];

export function loadIncomeCategories() {
  try {
    const raw = localStorage.getItem(INCOME_CAT_KEY);
    return raw ? JSON.parse(raw) : [...INCOME_CAT_DEFAULT];
  } catch(e) { return [...INCOME_CAT_DEFAULT]; }
}

export function saveIncomeCategories(list) {
  localStorage.setItem(INCOME_CAT_KEY, JSON.stringify(list));
}

// ===== 支出と収入が混在するレシート =====
// 1枚のレシートに支出の商品と収入の商品（ポイント利用など）を一緒に入れられる。
//   - 商品が収入かどうかは「商品の entry_type が income」か「カテゴリが収入カテゴリ」で決まる
//   - 収入の商品は金額をマイナスで保存する（レシートの合計＝実際に払った金額になる）
//   - 集計では混在レシートを「支出分」「収入分」に分けて、それぞれ支出・収入に数える

// ポイント利用を収入として記録するための収入カテゴリ。無ければ一度だけ追加する
export const INCOME_POINT_CAT = 'ポイント';
export function ensurePointIncomeCategory() {
  try {
    if (localStorage.getItem('income_cat_point_added')) return;
    const list = loadIncomeCategories();
    if (!list.includes(INCOME_POINT_CAT)) {
      const i = list.indexOf('その他収入');
      list.splice(i >= 0 ? i : list.length, 0, INCOME_POINT_CAT);
      saveIncomeCategories(list);
    }
    localStorage.setItem('income_cat_point_added', '1');
  } catch (e) {}
}
