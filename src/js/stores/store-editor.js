// 店カテゴリの編集画面
import { escHtml } from '../core/html.js';
import { _handlingPopstate, _pushNavState, closeModal } from '../core/navigation.js';
import { _closeSettingsInner } from '../settings/settings-modal.js';
import {
  STORE_DEF_KEY, _genStoreId, _saveStoreDefData, loadStoreDefFromStorage, updateStoreDefStatus,
} from './store-def.js';
import { dedupeStoreDef, migrateStoreBrandsInRecords } from './store-names.js';
import { _nextPaint, hideBusy, showBusy, updateBusy } from '../ui/busy.js';

// 店カテゴリエディタ
let storeEditIndex = null; // null=新規, 数値=編集中index

function openStoreEditor() {
  renderStoreEditorList();
  document.getElementById('store-editor-overlay').classList.add('open');
  document.body.style.overflow = 'hidden';

  // JSONインポートイベント登録（重複防止）
  const storeImport = document.getElementById('store-import-file');
  storeImport.onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      // バリデーション
      if (!Array.isArray(data)) throw new Error('配列形式ではありません');
      for (let i = 0; i < data.length; i++) {
        if (typeof data[i].name !== 'string' || !data[i].name.trim()) {
          throw new Error(`[${i}].name が不正です`);
        }
      }
      // 置き換え：今の店カテゴリを捨てて、このファイルの内容だけにする
      const replace = confirm('今の店カテゴリを、このファイルの内容で置き換えますか？\n\nOK：置き換える（ファイルに無い店は消えます）\nキャンセル：今の一覧に追加する');
      showBusy('保存中…', '店カテゴリを読み込んでいます');
      await _nextPaint();
      const existing = replace ? [] : loadStoreDefFromStorage();
      // 既存と名前照合して追加/上書き（id保持・重複スキップ）。別表記（aliases）は合流させる
      let addCount = 0, skipCount = 0;
      data.forEach(entry => {
        const name = entry.name.trim();
        const aliases = Array.isArray(entry.aliases) ? entry.aliases.map(a => String(a).trim()).filter(Boolean) : [];
        const found = existing.find(s => s.name === name);
        if (!found) {
          existing.push({ id: entry.id || _genStoreId(), name, ...(aliases.length ? { aliases } : {}) });
          addCount++;
        } else {
          if (aliases.length) found.aliases = [...new Set([...(found.aliases || []), ...aliases])];
          skipCount++;
        }
      });
      // 別表記として登録された既存エントリを正式名へまとめる
      updateBusy('表記ゆれをまとめています');
      await _nextPaint();
      const before = existing.length;
      dedupeStoreDef(existing);
      const mergedCount = before - existing.length;
      _saveStoreDefData(existing);
      renderStoreEditorList();
      storeImport.value = '';
      updateBusy('レシートの店名をそろえています');
      await _nextPaint();
      let fixed = 0;
      try { fixed = await migrateStoreBrandsInRecords(); } catch (e3) { console.warn(e3); }
      hideBusy();
      await _nextPaint();
      alert(`インポート完了：${addCount}件追加、${skipCount}件スキップ（重複）` +
        (mergedCount ? `\n表記ゆれ ${mergedCount}件を統合` : '') +
        (fixed ? `\nレシート ${fixed}件の店名を統一` : ''));
    } catch(e2) {
      hideBusy();
      alert(`読み込みエラー：${e2.message}`);
      storeImport.value = '';
    }
  };
}

export function _closeStoreEditorInner() {
  document.getElementById('store-editor-overlay').classList.remove('open');
  document.body.style.overflow = '';
  updateStoreDefStatus();
}

export function openStoreEditorFromSettings() {
  _closeSettingsInner();
  openStoreEditor();
  _pushNavState('store-editor');
}

function renderStoreEditorList() {
  const container = document.getElementById('store-editor-list');
  container.innerHTML = '';
  const stores = loadStoreDefFromStorage();

  if (stores.length === 0) {
    container.innerHTML = '<div style="text-align:center;padding:24px;color:var(--text-dim);font-size:13px;">まだ店カテゴリがありません</div>';
    return;
  }

  stores.forEach((entry, idx) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid var(--border);';
    row.innerHTML = `
      <span style="flex:1;font-size:14px;min-width:0;">🏪 ${escHtml(entry.name)}${(entry.aliases && entry.aliases.length) ? `<span style="display:block;font-size:11px;color:var(--text-dim);margin-top:2px;">別表記：${entry.aliases.map(escHtml).join('、')}</span>` : ''}</span>
      <button onclick="openEditStoreModal(${idx})" style="background:none;border:1px solid var(--border);color:var(--text-dim);cursor:pointer;font-size:12px;padding:4px 10px;border-radius:6px;">✏️</button>
      <button onclick="deleteStoreDef(${idx})" style="background:none;border:1px solid var(--danger);color:var(--danger);cursor:pointer;font-size:12px;padding:4px 10px;border-radius:6px;">🗑</button>
    `;
    container.appendChild(row);
  });
}

export function openAddStoreModal() {
  storeEditIndex = null;
  document.getElementById('add-store-title').textContent = '＋ 店を追加';
  document.getElementById('add-store-input').value = '';
  document.getElementById('add-store-aliases').value = '';
  document.getElementById('add-store-modal').classList.add('open');
  setTimeout(() => document.getElementById('add-store-input').focus(), 50);
  _pushNavState('add-store-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

export function openEditStoreModal(idx) {
  storeEditIndex = idx;
  const stores = loadStoreDefFromStorage();
  document.getElementById('add-store-title').textContent = '✏️ 店名を編集';
  document.getElementById('add-store-input').value = stores[idx]?.name || '';
  document.getElementById('add-store-aliases').value = (stores[idx]?.aliases || []).join('、');
  document.getElementById('add-store-modal').classList.add('open');
  setTimeout(() => document.getElementById('add-store-input').focus(), 50);
  _pushNavState('add-store-modal'); // 戻るボタンで閉じられるように履歴へ積む
}

export function saveStoreDef() {
  const name = document.getElementById('add-store-input').value.trim();
  if (!name) { alert('店名を入力してください'); return; }
  const stores = loadStoreDefFromStorage();
  let aliases = (document.getElementById('add-store-aliases').value || '')
    .split(/[、,，]/).map(a => a.trim()).filter(a => a && a !== name);

  if (storeEditIndex === null) {
    if (stores.some(s => s.name === name)) { alert('同じ名前の店が既に登録されています'); return; }
    stores.push({ id: _genStoreId(), name, ...(aliases.length ? { aliases: [...new Set(aliases)] } : {}) });
  } else {
    const old = stores[storeEditIndex];
    if (name !== old.name && stores.some(s => s.name === name)) { alert('同じ名前の店が既に登録されています'); return; }
    // 改名したら旧名は別表記に残し、既存レシートも新しい名前に寄せられるようにする
    if (name !== old.name) aliases.push(old.name);
    aliases = [...new Set(aliases)].filter(a => a !== name);
    stores[storeEditIndex] = { id: old.id, name, ...(aliases.length ? { aliases } : {}) }; // idを保持
  }
  stores.sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  localStorage.setItem(STORE_DEF_KEY, JSON.stringify(stores));
  // ① まずモーダルを閉じ、② 店一覧（店名・別表記）を即座に描き直す
  closeModal('add-store-modal');
  renderStoreEditorList();
  // ③ 重い処理（重複エントリの統合・レシートの店名書き換え）は、閉じる描画が終わってから行う
  setTimeout(async () => {
    try {
      const latest = loadStoreDefFromStorage();
      if (dedupeStoreDef(latest)) {
        localStorage.setItem(STORE_DEF_KEY, JSON.stringify(latest));
        renderStoreEditorList();
      }
      updateStoreDefStatus();
      await migrateStoreBrandsInRecords();
    } catch (e) { console.warn('店名の統合に失敗', e); }
  }, 80);
}

export function deleteStoreDef(idx) {
  const stores = loadStoreDefFromStorage();
  if (!confirm(`「${stores[idx].name}」を削除しますか？`)) return;
  stores.splice(idx, 1);
  localStorage.setItem(STORE_DEF_KEY, JSON.stringify(stores));
  updateStoreDefStatus();
  renderStoreEditorList();
}

export function closeStoreEditor() {
  if (_handlingPopstate) { _closeStoreEditorInner(); return; }
  history.back(); // popstate 経由で _closeStoreEditorInner が呼ばれる
}
