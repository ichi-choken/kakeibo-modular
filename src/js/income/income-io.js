// 収入カテゴリのエクスポート／インポート
import { loadIncomeCategories, saveIncomeCategories } from './income-categories.js';
import { renderIncomeCatList, updateIncomeCatStatus } from './income-editor.js';

// ===== 収入カテゴリのエクスポート／インポート =====
// ファイル形式：{ "type": "income_categories", "version": 1, "incomeCategories": ["給与・賞与", ...] }
// 読み込みは上の形式のほか、名前の配列（["給与・賞与", ...]）や [{ "name": "..." }] も受け付ける
export function exportIncomeCategories() {
  const payload = {
    type: 'income_categories',
    version: 1,
    exported_at: new Date().toISOString(),
    incomeCategories: loadIncomeCategories()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const n = new Date(); const pad = x => String(x).padStart(2, '0');
  a.href = url;
  a.download = `収入カテゴリ_${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}_${pad(n.getHours())}_${pad(n.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// JSON の中身から収入カテゴリ名の配列を取り出す（不正なら例外）
export function parseIncomeCategoriesJson(data) {
  let list = Array.isArray(data) ? data
    : (data && Array.isArray(data.incomeCategories)) ? data.incomeCategories
    : null;
  if (!list) throw new Error('収入カテゴリのファイルではありません（incomeCategories が見つかりません）');
  const names = list.map((v, i) => {
    const name = typeof v === 'string' ? v : (v && typeof v.name === 'string' ? v.name : null);
    if (name == null) throw new Error(`[${i}] の形式が不正です`);
    return name.trim();
  }).filter(Boolean);
  const uniq = [...new Set(names)];
  if (uniq.length === 0) throw new Error('カテゴリが1件もありません');
  return uniq;
}

export async function importIncomeCategoriesFromFile(input) {
  const file = input.files && input.files[0];
  const msg = document.getElementById('income-cat-msg');
  if (!file) return;
  try {
    const incoming = parseIncomeCategoriesJson(JSON.parse(await file.text()));
    const current = loadIncomeCategories();
    const replace = confirm(`収入カテゴリ ${incoming.length}件を読み込みます。\n\n` +
      'OK：今の一覧をこのファイルの内容で置き換える\nキャンセル：今の一覧に無いものだけ追加する\n\n' +
      '（どちらでも、記録済みのレシートの収入はそのまま残ります）');
    let result, added = 0;
    if (replace) {
      result = incoming;
    } else {
      result = [...current];
      incoming.forEach(n => { if (!result.includes(n)) { result.push(n); added++; } });
    }
    saveIncomeCategories(result);
    renderIncomeCatList();
    updateIncomeCatStatus();
    if (msg) {
      msg.style.color = 'var(--accent)';
      msg.textContent = replace
        ? `✅ ${result.length}件で置き換えました`
        : `✅ ${added}件追加しました（重複 ${incoming.length - added}件はスキップ）`;
    }
  } catch (e) {
    if (msg) { msg.style.color = 'var(--danger)'; msg.textContent = `❌ 読み込みエラー：${e.message}`; }
    else alert(`読み込みエラー：${e.message}`);
  } finally {
    input.value = '';
  }
}
