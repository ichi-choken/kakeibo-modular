// カテゴリ定義をプロンプトに埋め込む文の生成
import { dataState } from '../state.js';
import { isStoreTypeCategory } from '../stores/store-type.js';

// カテゴリ定義からプロンプト用文字列を生成
export function buildCategoryPrompt() {
  if (!dataState.categoryDef || dataState.categoryDef.length === 0) return null;

  // largeDef が利用可能な場合は「大カテゴリ > 中カテゴリ：小カテゴリ」の階層形式で出力
  let lines;
  if (dataState.largeDef && dataState.largeDef.length > 0) {
    const idToMid = new Map(dataState.categoryDef.map(m => [m.id, m]));
    const renderedIds = new Set();
    const blocks = [];

    for (const ld of dataState.largeDef) {
      const midLines = [];
      for (const midId of (ld.middles || [])) {
        const m = idToMid.get(midId);
        if (!m) continue;
        renderedIds.add(midId);
        const smalls = m.small.map(s => `"${s}"`).join('、');
        midLines.push(`  ・${m.middle}：${smalls}`);
      }
      if (midLines.length > 0) {
        blocks.push(`【${ld.large}】\n${midLines.join('\n')}`);
      }
    }

    // largeDef に含まれていない中カテゴリをフォールバック出力
    const orphans = dataState.categoryDef.filter(m => !renderedIds.has(m.id));
    if (orphans.length > 0) {
      const orphanLines = orphans.map(m => {
        const smalls = m.small.map(s => `"${s}"`).join('、');
        return `  ・${m.middle}：${smalls}`;
      });
      blocks.push(`【未分類】\n${orphanLines.join('\n')}`);
    }

    lines = blocks.join('\n');
  } else {
    // largeDef 未設定時のフォールバック（従来形式）
    lines = dataState.categoryDef.map(m => {
      const smalls = m.small.map(s => `"${s}"`).join('、');
      return `・${m.middle}：${smalls}`;
    }).join('\n');
  }

  // 店舗タイプ系の中カテゴリを抽出
  const storeTypeCategories = dataState.categoryDef
    .map(m => m.middle)
    .filter(isStoreTypeCategory);

  const storeTypeNote = storeTypeCategories.length > 0
    ? `
店舗タイプの判断（最優先）：
- レシートの店名から店舗タイプを判断し、以下の中カテゴリに該当すると判断できる場合は、商品ごとの中カテゴリにかかわらず全商品をそのカテゴリで統一すること
- 対象カテゴリ：${storeTypeCategories.map(c => `「${c}」`).join('、')}
- 例：店名がセブン-イレブン・ローソン・ファミリーマート等なら「コンビニ」、マクドナルド・吉野家・松屋・カフェ等なら「外食・テイクアウト」など
- 居酒屋・焼き鳥屋・串カツ屋・バル等（例：鳥貴族、串カツ田中、世界の山ちゃん、新時代、てけてけ、魚民、磯丸水産）は「外食」。ビール・サワー・ハイボール・ソフトドリンク等の飲み物も「お酒」「ソフトドリンク」にせず、料理と同じ外食のカテゴリにすること
- 店名に「居酒屋」と書かれていなくても、注文内容（生ビール・サワー・串・枝豆・おでん等）から飲食店のレシートと分かる場合は同様に扱うこと
- 店名が上記に明らかに該当する場合のみ適用し、判断が難しい場合は通常の商品別カテゴライズを行うこと`
    : '';

  return `カテゴリ定義（必ずこの定義に従うこと）:
${lines}
${storeTypeNote}

カテゴライズ手順：
1. まず店名から店舗タイプを判断し、店舗タイプ系カテゴリに該当するか確認する
2. 該当する場合は全商品をそのカテゴリで統一し、小カテゴリは商品名から個別に判断する
3. 該当しない場合は大カテゴリ→中カテゴリの順に絞り込みながら商品に合う中カテゴリを判断する
4. 一致した中カテゴリの小カテゴリ一覧から最も近いものを選ぶ
5. どの小カテゴリにも当てはまらない場合は、その中カテゴリの最後の選択肢を使う
6. どの中カテゴリにも当てはまらない場合は middle_category="その他"、small_category="その他" とする
7. middle_category と small_category は必ず上記定義の文字列をそのまま使うこと（独自の文字列を作らない）`;
}
