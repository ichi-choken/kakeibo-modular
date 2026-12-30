// 送信前の画像圧縮（低メモリ端末向け）

// ===== ユーティリティ =====
// ===== 超低メモリ対応 画像圧縮 (Redmi 12 5G / WebView ~150MB 想定) =====
//
// 【なぜ従来実装がOOMになるか】
//   readAsDataURL → ファイル全体をRAMに展開(例:5MB) + base64文字列(6.7MB)
//   + canvas描画用のImageオブジェクト展開(幅×高×4byte: 4032×3024×4 ≒ 48MB!)
//   → 合計 60MB超 を一瞬で消費 → WebViewのOOM
//
// 【この実装の戦略】
//   1. createImageBitmap でピクセル展開せずにサイズだけ取得
//   2. 出力サイズを 800px 以下に抑えてから canvas に描画
//      → ピクセル展開量: 800×1067×4 ≒ 3.4MB に激減
//   3. JPEG品質 0.7 でさらに圧縮
//   4. canvas を 1×1 に即リセットして GPU/RAM を返す
//   5. createImageBitmap 非対応の場合は FileReader → Image の
//      フォールバックだが、その場合も 600px まで落とす
//   6. それでも失敗したら 400px / 品質0.5 で最終リトライ
//
export async function fileToBase64(file) {
  // 出力上限（この数値がピクセル展開RAMに直結する）
  // 800px → 4:3なら800×600 → 4byte×480000 ≒ 1.9MB のみ
  const MAX_SIDE = 800;
  const QUALITY  = 0.70;

  // canvas に img を描画して base64 を返す共通関数
  // canvas は使い終わったら 1×1 にリセットして即解放
  function _drawAndExport(source, srcW, srcH, maxSide, quality) {
    const scale = Math.min(maxSide / Math.max(srcW, srcH, 1), 1);
    const w = Math.max(1, Math.round(srcW * scale));
    const h = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement('canvas');
    canvas.width  = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    // 即解放
    canvas.width = 1; canvas.height = 1;
    return dataUrl;
  }

  // ---- 試行1: createImageBitmap (最も低メモリ) ----
  if (typeof createImageBitmap === 'function') {
    let bitmap = null;
    try {
      // createImageBitmap はデコードのみ行い DOM に乗らないため軽量
      bitmap = await createImageBitmap(file);
      const dataUrl = _drawAndExport(bitmap, bitmap.width, bitmap.height, MAX_SIDE, QUALITY);
      bitmap.close(); // GPU メモリを即解放
      return dataUrl.split(',')[1];
    } catch(e) {
      if (bitmap) try { bitmap.close(); } catch(_) {}
      // 失敗したら次の方法へ
    }
  }

  // ---- 試行2: FileReader → Image (フォールバック) ----
  // readAsDataURL は全データをRAMに乗せるため MAX_SIDE をさらに絞る
  const FALLBACK_MAX  = 600;
  const FALLBACK_QUAL = 0.65;

  async function _viaImage(maxSide, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const dataUrl = reader.result;
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          try {
            const out = _drawAndExport(img, img.naturalWidth, img.naturalHeight, maxSide, quality);
            img.src = ''; // Image を解放
            // reader の result も GC に任せる
            resolve(out.split(',')[1]);
          } catch(e) { reject(e); }
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  try {
    await new Promise(r => setTimeout(r, 30)); // GC の機会
    return await _viaImage(FALLBACK_MAX, FALLBACK_QUAL);
  } catch(e) {
    // ---- 試行3: 最終手段 400px / 0.5 品質 ----
    await new Promise(r => setTimeout(r, 100));
    try {
      return await _viaImage(400, 0.50);
    } catch(e2) {
      throw new Error('メモリ不足のため画像を処理できませんでした。他のアプリを閉じてから再試行してください。');
    }
  }
}
