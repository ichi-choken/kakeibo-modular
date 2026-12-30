// 編集モーダルの大→中→小カテゴリ連動
import { dataState } from '../state.js';
import { resolveMiddleName } from '../categories/category-def.js';
import { incomeCategoryNames } from '../income/mixed-receipt.js';

// ===== 大→中→小 3段階カテゴリ連動 =====

// 大カテゴリselectを構築して表示（largeDef あり時のみ）
function buildLargeCategorySelect(currentMiddle) {
  const sel = document.getElementById('edit-item-large-cat');
  const label = document.getElementById('edit-large-label');
  if (!dataState.largeDef || dataState.largeDef.length === 0) {
    sel.style.display = 'none';
    label.style.display = 'none';
    return;
  }
  sel.style.display = 'block';
  label.style.display = 'block';
  sel.innerHTML = '';

  // currentMiddle が属している大カテゴリを初期選択
  let defaultLargeIdx = 0;
  const incomeIdx = dataState.largeDef.findIndex(l => l.large === '収入');
  if (currentMiddle && dataState.categoryDef) {
    const midEntry = dataState.categoryDef.find(m => m.middle === currentMiddle);
    if (midEntry) {
      const found = dataState.largeDef.findIndex(l => l.middles.includes(midEntry.id));
      if (found !== -1) defaultLargeIdx = found;
    }
  }
  // 収入カテゴリ（ポイントなど）の商品なら「収入」を初期選択
  const isIncomeMid = !!currentMiddle && incomeCategoryNames().has(currentMiddle);
  if (isIncomeMid) defaultLargeIdx = incomeIdx >= 0 ? incomeIdx : 'income';

  dataState.largeDef.forEach((ld, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = ld.large === '収入' ? '💰 収入' : ld.large;
    if (i === defaultLargeIdx) opt.selected = true;
    sel.appendChild(opt);
  });
  // 大カテゴリ定義に「収入」が無くても、支出レシートの商品を収入（ポイント利用など）にできるようにする
  if (incomeIdx < 0) {
    const opt = document.createElement('option');
    opt.value = 'income';
    opt.textContent = '💰 収入';
    if (defaultLargeIdx === 'income') opt.selected = true;
    sel.appendChild(opt);
  }
}

// 大カテゴリ select で「収入」が選ばれているか
function _editLargeIsIncome() {
  const v = document.getElementById('edit-item-large-cat').value;
  if (v === 'income') return true;
  const ld = dataState.largeDef && dataState.largeDef[parseInt(v)];
  return !!(ld && ld.large === '収入');
}

// 大カテゴリ変更 → 中カテゴリselectを絞り込む
export function onLargeCategoryChange(currentMiddle) {
  const sel = document.getElementById('edit-item-large');
  // 「収入」：収入カテゴリ設定の名前（＋カテゴリ定義の収入の中カテゴリ）から選ぶ。小カテゴリは無し
  if (_editLargeIsIncome()) {
    const prev = currentMiddle !== undefined ? currentMiddle : sel.value;
    sel.innerHTML = '';
    [...incomeCategoryNames()].forEach(name => {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      if (name === prev) opt.selected = true;
      sel.appendChild(opt);
    });
    onMiddleCategoryChange();
    return;
  }
  const lIdx = parseInt(document.getElementById('edit-item-large-cat').value);
  const ld = dataState.largeDef[lIdx];
  sel.innerHTML = '';

  // その大カテゴリに属する中カテゴリのid一覧から名前へ変換
  const midEntries = (ld.middles || [])
    .map(id => dataState.categoryDef.find(m => m.id === id))
    .filter(Boolean);

  if (midEntries.length === 0) {
    // 大カテゴリに中カテゴリが未登録の場合は全中カテゴリを表示
    dataState.categoryDef.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.middle;
      opt.textContent = m.middle;
      if (m.middle === currentMiddle) opt.selected = true;
      sel.appendChild(opt);
    });
  } else {
    midEntries.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.middle;
      opt.textContent = m.middle;
      if (m.middle === currentMiddle) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  // 小カテゴリも更新
  onMiddleCategoryChange();
}

// カテゴリ定義から中カテゴリselectを構築（largeDef未使用時のフォールバック）
export function buildMiddleCategorySelect(currentMiddle) {
  buildLargeCategorySelect(currentMiddle);

  if (dataState.largeDef && dataState.largeDef.length > 0) {
    // 大カテゴリ連動モード：大カテゴリselectに基づいて中カテゴリを絞り込む
    onLargeCategoryChange(currentMiddle);
  } else {
    // largeDef なし：全中カテゴリをフラットに表示
    const sel = document.getElementById('edit-item-large');
    sel.innerHTML = '';
    const middles = dataState.categoryDef
      ? dataState.categoryDef.map(m => m.middle)
      : ['野菜','肉類','魚介類','飲料','麺類','乳製品','パン','菓子','調味料','冷凍食品','その他'];
    middles.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m;
      if (m === currentMiddle) opt.selected = true;
      sel.appendChild(opt);
    });
    onMiddleCategoryChange();
  }
}

// item の middle_category を解決してselectを初期値にセット
export function buildMiddleCategorySelectFromItem(item) {
  const resolvedName = resolveMiddleName(item);
  buildMiddleCategorySelect(resolvedName);
}

// 中カテゴリ変更時に小カテゴリUIを更新
export function onMiddleCategoryChange(currentSmall) {
  const middle = document.getElementById('edit-item-large').value;
  const container = document.getElementById('small-cat-container');
  // currentSmall が引数で渡されていない場合は既存の選択値を保持
  const prevSmall = currentSmall !== undefined
    ? currentSmall
    : (document.getElementById('edit-item-small')?.value || '');
  container.innerHTML = '';
  // 収入カテゴリには小カテゴリが無い（ラベルごと隠す）
  const smallLabel = container.previousElementSibling;
  const isIncomeMid = incomeCategoryNames().has(middle);
  container.style.display = isIncomeMid ? 'none' : '';
  if (smallLabel) smallLabel.style.display = isIncomeMid ? 'none' : '';
  if (isIncomeMid) {
    const hidden = document.createElement('input');
    hidden.type = 'hidden';
    hidden.id = 'edit-item-small';
    hidden.value = '';
    container.appendChild(hidden);
    return;
  }

  if (dataState.categoryDef) {
    const def = dataState.categoryDef.find(m => m.middle === middle);
    const smalls = def ? def.small : ['その他'];
    const sel = document.createElement('select');
    sel.id = 'edit-item-small';
    sel.style.cssText = 'width:100%;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:10px 12px;color:var(--text);font-size:14px;font-family:inherit;outline:none;appearance:none;cursor:pointer;';
    smalls.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = s;
      if (s === prevSmall) opt.selected = true;
      sel.appendChild(opt);
    });
    container.appendChild(sel);
  } else {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.id = 'edit-item-small';
    inp.placeholder = '例：じゃがいも、緑茶';
    inp.value = prevSmall;
    container.appendChild(inp);
  }
}
