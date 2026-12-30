// 使用モデルの選択肢

// ===== 使用モデル（2026-10 時点の Gemini API に合わせた選択肢） =====
// 2.0-flash は 2026-06-01 に提供終了、1.5 系は一覧から消えたため除外。
// 2.5 系は「以前から使っている人のみ」提供継続（終了日未定）なので、既存ユーザー向けに残す
const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_MODELS = [
  { id: 'gemini-3.8-flash',      label: '最新・高精度' },
  { id: 'gemini-3.6-flash',      label: '前世代・バランス型' },
  { id: 'gemini-3.5-flash-lite', label: '軽量・高速' },
  { id: 'gemini-3.1-flash-lite', label: '最安・混雑時の代替' },
  { id: 'gemini-2.5-flash',      label: '旧モデル・利用歴がある人のみ' },
];
// 保存値が選択肢にない（提供終了したモデル等）なら既定モデルに置き換えて保存し直す
export function getGeminiModel() {
  const saved = localStorage.getItem('gemini_model');
  if (GEMINI_MODELS.some(m => m.id === saved)) return saved;
  if (saved) localStorage.setItem('gemini_model', GEMINI_DEFAULT_MODEL);
  return GEMINI_DEFAULT_MODEL;
}
export function renderGeminiModelOptions() {
  const sel = document.getElementById('gemini-model-select');
  if (!sel || sel.options.length) return;
  GEMINI_MODELS.forEach(m => {
    const o = document.createElement('option');
    o.value = m.id;
    o.textContent = `${m.id}（${m.label}）`;
    sel.appendChild(o);
  });
}

export function saveGeminiModel() {
  const model = document.getElementById('gemini-model-select').value;
  localStorage.setItem('gemini_model', model);
  const msg = document.getElementById('model-saved-msg');
  if (msg) {
    msg.textContent = '✓ 保存しました';
    clearTimeout(msg._t);
    msg._t = setTimeout(() => { msg.textContent = ''; }, 2000);
  }
}
