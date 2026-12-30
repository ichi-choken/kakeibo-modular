// グラフの配色

export function cssVar(name) {
  return getComputedStyle(document.body).getPropertyValue(name).trim();
}

export const CHART_COLORS = [
  '#c8ff57','#57d4ff','#ff7f57','#c857ff','#57ffc8',
  '#ffd457','#ff57a8','#57a8ff','#a8ff57','#ff5757',
  '#57ffef','#ffa857','#b457ff','#57ff7f','#ff57d4'
];
