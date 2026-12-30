// JSON インポート
import { dataState, settingsState } from '../state.js';
import { setExportStatus, updateExportStatus } from './export-status.js';
import { _genMiddleId } from '../categories/category-def.js';
import { _syncLargeDefFromCategoryDef, saveLargeDef } from '../categories/large-def.js';
import { dbAdd, ensureDB } from '../core/receipts-db.js';
import { saveIncomeCategories } from '../income/income-categories.js';
import { updateIncomeCatStatus } from '../income/income-editor.js';
import { parseIncomeCategoriesJson } from '../income/income-io.js';
import { withQuantity } from '../receipts/receipt-calc.js';
import { PREF_DEFAULTS, _persistPrefs, applyPrefsImmediate, renderPrefsUI } from '../settings/prefs.js';

// ===== インポート =====
// 転送中に混入したBOMや制御文字で JSON.parse が失敗することがあるため、
// そのまま読めないときだけ除去して再試行する。
function parseImportJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    const cleaned = text
      .replace(/^\uFEFF/, '')                                  // BOM
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '') // 制御文字（改行・タブは残す）
      .replace(/[\u200B-\u200D\u2060]/g, '')                   // ゼロ幅スペース
      .trim();
    const parsed = JSON.parse(cleaned); // ここでも失敗すれば呼び出し元に例外を返す
    console.warn('インポートJSONに不正な文字が含まれていたため除去して読み込みました');
    return parsed;
  }
}

export async function importData(file) {
  setExportStatus('⏳ 読み込み中...', 'var(--text-dim)');
  try {
    const text = await file.text();
    const payload = parseImportJson(text);

    // 形式チェック
    if (!payload.records || !Array.isArray(payload.records)) {
      throw new Error('recordsフィールドが見つかりません');
    }
    const incoming = payload.records;
    const total = incoming.length;

    // 収入カテゴリが含まれていれば復元する（含まれない古いファイルなら今の設定のまま）
    if (Array.isArray(payload.incomeCategories)) {
      try {
        saveIncomeCategories(parseIncomeCategoriesJson(payload.incomeCategories));
        updateIncomeCatStatus();
      } catch (e) { console.warn('収入カテゴリの復元をスキップ', e); }
    }

    // version 2以降: categoryDef と largeDef もインポートしてIDを同期
    // これにより middle_category_id が正しく大カテゴリに紐づく
    if (payload.version >= 2 && Array.isArray(payload.categoryDef) && payload.categoryDef.length > 0) {
      // categoryDef をそのまま上書き（IDを保持）
      dataState.categoryDef = payload.categoryDef.map(m => ({ id: m.id || _genMiddleId(), ...m }));
      localStorage.setItem('category_def', JSON.stringify(dataState.categoryDef));
    } else if (!payload.version || payload.version < 2) {
      // version 1（旧形式）: middle_category 名からIDを再マッピング
      // incoming レコード内の middle_category_id を現在の categoryDef のIDに書き換える
      const nameToId = {};
      (dataState.categoryDef || []).forEach(m => { nameToId[m.middle] = m.id; });
      incoming.forEach(r => {
        (r.items || []).forEach(item => {
          if (item.middle_category && !item.middle_category_id) {
            item.middle_category_id = nameToId[item.middle_category] || null;
          } else if (item.middle_category && item.middle_category_id) {
            // IDが現在のcategoryDefに存在しない場合は名前で再解決
            const exists = (dataState.categoryDef || []).some(m => m.id === item.middle_category_id);
            if (!exists) {
              item.middle_category_id = nameToId[item.middle_category] || null;
            }
          }
        });
      });
    }

    // 動作設定（自動保存秒数・効果音など）も引き継ぐ。
    // 知らないキーは無視し、既定値で埋めることで古いファイルでも壊れないようにする。
    if (payload.prefs && typeof payload.prefs === 'object') {
      const picked = {};
      Object.keys(PREF_DEFAULTS).forEach(k => {
        if (payload.prefs[k] !== undefined) picked[k] = payload.prefs[k];
      });
      settingsState.prefs = Object.assign({}, PREF_DEFAULTS, picked);
      _persistPrefs();
      renderPrefsUI();
      applyPrefsImmediate();
    }

    if (payload.version >= 2 && Array.isArray(payload.largeDef) && payload.largeDef.length > 0) {
      // largeDef もそのまま上書き（IDベースのmiddles配列を保持）
      dataState.largeDef = payload.largeDef;
      _syncLargeDefFromCategoryDef(); // 存在チェック＆補完
      saveLargeDef();
    }

    // 現在のユーザーのDBを確実に開く
    const idb = await ensureDB();

    // 既存データを全削除（上書きモード）
    await new Promise((resolve, reject) => {
      const tx = idb.transaction('receipts', 'readwrite');
      const req = tx.objectStore('receipts').clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });

    let added = 0;
    for (const r of incoming) {
      // idを除いて新規追加（IndexedDB が autoIncrement で採番）
      // manually_categorized は全てtrueにリセット（再カテゴライズを無効化）
      const { id, ...rest } = r;
      if (Array.isArray(rest.items)) {
        // quantity のない旧形式（version 1〜2）は1個として補う
        rest.items = rest.items.map(item => ({ ...withQuantity(item), manually_categorized: true }));
      }
      await dbAdd('receipts', rest);
      added++;
      if (added % 10 === 0) {
        setExportStatus(`⏳ ${added}件保存済み / ${total}件中`, 'var(--text-dim)');
        await new Promise(r => setTimeout(r, 0));
      }
    }
    setExportStatus(`✅ ${added}件を保存しました`, 'var(--accent)');
    updateExportStatus();
  } catch(e) {
    setExportStatus(`❌ インポート失敗：${e.message}`, 'var(--danger)');
  }
}
