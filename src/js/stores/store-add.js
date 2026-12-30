// 店舗名の追加と，似ている店舗名の確認
import { dialogState } from '../state.js';
import { closeModal, openModal } from '../core/navigation.js';
import { loadStoreDefFromStorage } from './store-def.js';
import {
  _storeKey, autoRegisterStoreBrand, findStoreEntry, isNonStoreName, resolveStoreBrandName,
  sanitizeStoreName,
} from './store-names.js';
import {
  _spCfg, _spEl, _spSt, chooseStore, closeStoreDropdown, rebuildStoreDropdown, setStoreMode,
} from './store-picker.js';
import { debugNotice } from '../ui/notice.js';
import { showManualStatus } from '../ui/status.js';

const STORE_SIMILAR_THRESHOLD = 0.7; // これ以上の類似度を「とても似ている」とみなす
const STORE_SIMILAR_MAX = 5;         // 確認に出す候補の最大数

// 編集距離（レーベンシュタイン距離）。引数は文字の配列
function _storeEditDistance(A, B) {
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[B.length];
}

// 正規化済みの店名キー同士の類似度（0〜1）
function _storeSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = Array.from(a), B = Array.from(b);
  const [s, l] = A.length <= B.length ? [a, b] : [b, a];
  const sLen = Math.min(A.length, B.length), lLen = Math.max(A.length, B.length);
  // 片方がもう片方を含む（例：アピタ ⇔ アピタ大口店）。短すぎる一致は除外
  if (sLen >= 2 && sLen / lLen >= 0.5 && l.includes(s)) return 0.8 + 0.15 * (sLen / lLen);
  const d = _storeEditDistance(A, B);
  // 3文字以下の短い名前は1文字違いまでを似ているとみなす
  if (lLen <= 3) return (d === 1 && sLen >= 2) ? 0.75 : 0;
  return 1 - d / lLen;
}

// 登録済み店舗から name に似ているものを類似度の高い順に返す（別表記も比較対象）
function findSimilarStores(name, limit = STORE_SIMILAR_MAX) {
  const q = _storeKey(name);
  if (!q) return [];
  return loadStoreDefFromStorage()
    .map(s => {
      let best = 0, via = '';
      [s.name, ...(s.aliases || [])].forEach(v => {
        const sc = _storeSimilarity(q, _storeKey(v));
        if (sc > best) { best = sc; via = v; }
      });
      return { name: s.name, score: best, via: via !== s.name ? via : '' };
    })
    .filter(x => x.score >= STORE_SIMILAR_THRESHOLD)
    .sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name, 'ja'))
    .slice(0, limit);
}

// 追加確認モーダルを開く。結果は {type:'existing', name} / {type:'new'} / null（中止）
function _askStoreAddConfirm(name, candidates) {
  return new Promise(resolve => {
    dialogState.storeAddConfirmResolve = resolve;
    const title = document.getElementById('store-add-confirm-title');
    const text  = document.getElementById('store-add-confirm-text');
    const list  = document.getElementById('store-add-confirm-list');
    const okBtn = document.getElementById('store-add-confirm-ok');
    list.innerHTML = '';
    if (candidates.length > 0) {
      title.textContent = '似ている店舗名があります';
      text.textContent = `「${name}」に似ている店舗が登録されています。同じ店なら候補から選んでください。`;
      // 候補が1件でも一覧から選ぶ形にする。既定は先頭の候補
      const opts = [
        ...candidates.map(c => ({ value: c.name, label: c.name, sub: c.via ? `別表記：${c.via}` : '' })),
        { value: '__new__', label: `＋「${name}」を新しく追加`, sub: '', isNew: true }
      ];
      opts.forEach((o, i) => {
        const row = document.createElement('label');
        row.className = 'manual-cat-opt store-cand-opt' + (i === 0 ? ' active' : '');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'store-add-choice';
        radio.value = o.value;
        radio.checked = i === 0;
        radio.onchange = () => {
          list.querySelectorAll('.store-cand-opt').forEach(el =>
            el.classList.toggle('active', el.querySelector('input').checked));
        };
        const label = document.createElement('span');
        label.textContent = o.label;
        label.style.cssText = 'min-width:0;word-break:break-all;' + (o.isNew ? 'color:var(--text-dim);' : '');
        row.append(radio, label);
        if (o.sub) {
          const sub = document.createElement('span');
          sub.className = 'store-cand-sub';
          sub.textContent = o.sub;
          row.appendChild(sub);
        }
        list.appendChild(row);
      });
      list.style.display = 'block';
      okBtn.textContent = '決定';
    } else {
      title.textContent = '店舗名の追加確認';
      text.textContent = `「${name}」を店舗一覧に追加しますか？`;
      list.style.display = 'none';
      okBtn.textContent = '追加する';
    }
    openModal('store-add-confirm-modal');
  });
}

export function _finishStoreAddConfirm(ok) {
  const r = dialogState.storeAddConfirmResolve;
  dialogState.storeAddConfirmResolve = null;
  let result = null;
  if (ok) {
    const list = document.getElementById('store-add-confirm-list');
    if (list.style.display === 'none') {
      result = { type: 'new' };
    } else {
      const sel = list.querySelector('input[name="store-add-choice"]:checked');
      if (sel) result = sel.value === '__new__' ? { type: 'new' } : { type: 'existing', name: sel.value };
    }
  }
  closeModal('store-add-confirm-modal');
  if (r) r(result);
}

// モーダルが閉じる（戻る操作の popstate 処理が終わる）まで待つ。最大 timeoutMs
function _waitModalClosed(id, timeoutMs = 1000) {
  return new Promise(resolve => {
    const t0 = Date.now();
    (function poll() {
      const el = document.getElementById(id);
      if (!el || !el.classList.contains('open') || Date.now() - t0 > timeoutMs) return resolve();
      setTimeout(poll, 30);
    })();
  });
}

// 「追加」欄の店舗名を確認して確定する
// 戻り値の status: 'ok'（name に確定名）/ 'cancel' / 'empty' / 'invalid'（店名にならない語）/ 'busy'
export async function _resolveStoreToAdd(rawName) {
  if (dialogState.storeAddConfirmResolve) return { status: 'busy' }; // 確認中の二重実行を防ぐ
  let name = sanitizeStoreName(String(rawName || '').trim());
  if (!name) return { status: 'empty' };
  if (isNonStoreName(name)) return { status: 'invalid', name };
  // 「LAWSON」→「ローソン」のように組み込みの正式名があればそちらに揃える
  name = resolveStoreBrandName(name);
  // 表記ゆれだけの違い（全角半角・かなカナ・別表記など）は同じ店として扱う
  const exist = findStoreEntry(name);
  if (exist) return { status: 'ok', name: exist.name, existed: true };
  const ans = await _askStoreAddConfirm(name, findSimilarStores(name));
  await _waitModalClosed('store-add-confirm-modal');
  if (!ans) return { status: 'cancel' };
  if (ans.type === 'existing') return { status: 'ok', name: ans.name, existed: true };
  autoRegisterStoreBrand(name);
  return { status: 'ok', name, existed: false };
}

// 確定した店舗名を「一覧から選択」側で選んだ状態にする
export function _applyAddedStore(name, key = 'manual') {
  const txt = document.getElementById(_spCfg(key).textId);
  if (txt) txt.value = '';
  setStoreMode('select', key);
  rebuildStoreDropdown('', key);
  chooseStore(name, key);
}

export function _showStoreAddMsg(text, isError, key = 'manual') {
  const el = document.getElementById(_spCfg(key).msgId);
  if (!el) return;
  el.textContent = text || '';
  el.style.color = isError ? 'var(--danger)' : 'var(--accent)';
  el.style.display = text ? 'block' : 'none';
}

// 選択欄右の「追加」ボタン：入力中の店名を（候補の有無にかかわらず）確認して追加する
export function addStoreFromButton(key = 'manual') {
  const input = _spEl(key, 'search-input');
  const raw = input ? input.value.trim() : '';
  // 未入力、または確定済みの店名のまま押したときは、新しい店名の入力を促す
  if (!raw || raw === _spSt(key).selected) {
    if (input) { input.value = ''; input.focus(); }
    _showStoreAddMsg('追加する店舗名を入力して「追加」を押してください', false, key);
    setTimeout(() => _showStoreAddMsg('', false, key), 4000);
    return;
  }
  addStoreFromSearch(key);
}

// 選択欄に入力した新しい店名を、確認のうえ店舗一覧に追加して選択する（候補が無いときの Enter・「追加」ボタン）
export async function addStoreFromSearch(key = 'manual') {
  const input = _spEl(key, 'search-input');
  const raw = input ? input.value.trim() : '';
  if (!raw) return;
  closeStoreDropdown(key);
  if (input) input.blur(); // スマホのキーボードを閉じてから確認を出す（未確定の入力はいったん元に戻る）
  _showStoreAddMsg('', false, key);
  const res = await _resolveStoreToAdd(raw);
  if (res.status === 'invalid') { _showStoreAddMsg(`「${res.name}」は店舗名として登録できません`, true, key); return; }
  if (res.status !== 'ok') return; // キャンセル・確認中
  _applyAddedStore(res.name, key);
  _showStoreAddMsg(res.existed ? `登録済みの「${res.name}」を選択しました` : `「${res.name}」を店舗一覧に追加しました`, false, key);
  setTimeout(() => _showStoreAddMsg('', false, key), 4000);
}

// 「追加」ボタン（または入力欄で Enter）
export async function confirmStoreAdd(key = 'manual') {
  const txt = document.getElementById(_spCfg(key).textId);
  if (txt) txt.blur(); // スマホのキーボードを閉じてから確認を出す
  _showStoreAddMsg('', false, key);
  const res = await _resolveStoreToAdd(txt ? txt.value : '');
  if (res.status === 'empty')   { _showStoreAddMsg('店舗名を入力してください', true, key); return; }
  if (res.status === 'invalid') { _showStoreAddMsg(`「${res.name}」は店舗名として登録できません`, true, key); return; }
  if (res.status === 'busy')    { _showStoreAddMsg('店舗名の確認中です', true, key); return; }
  if (res.status === 'cancel')  { _showStoreAddMsg('店舗の追加をやめました', false, key); return; }
  if (res.status !== 'ok') { debugNotice('confirmStoreAdd', '店舗名を追加できませんでした', res, 'error'); return; }
  _applyAddedStore(res.name, key);
  const done = res.existed ? `登録済みの「${res.name}」を選択しました` : `「${res.name}」を店舗一覧に追加しました`;
  if (key === 'manual') showManualStatus('success', done);
  else _showStoreAddMsg(done, false, key); // 編集モーダルは欄の下に表示
}
