/* 圓餅圖：每塊是一種礦石，靠紋理和名稱分辨，不靠顏色。 */
import { escapeHtml, formatMoney } from "./ui.js";
import { oreFill, oreSample } from "./art.js";

const C = 100;
const R = 88;
const MAX_SLICES = 8;
const NAME_ON_SLICE = 0.16;
const LONG_AMOUNT = 10000;

const at = (turn, r) => {
  const a = (turn - 0.25) * Math.PI * 2;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
const f = (n) => n.toFixed(2);

/* 小於 1% 不寫 0%。 */
export function percent(share) {
  const p = share * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
}

/* items: [{ id, name, texture, total }]。最多八塊，其餘併成一塊。 */
export function foldSlices(items) {
  const sorted = items.filter((i) => i.total > 0).sort((a, b) => b.total - a.total);
  if (sorted.length <= MAX_SLICES) return sorted.map((s) => ({ ...s, ids: [s.id] }));
  const rest = sorted.slice(MAX_SLICES - 1);
  return [
    ...sorted.slice(0, MAX_SLICES - 1).map((s) => ({ ...s, ids: [s.id] })),
    { id: "rest", name: `其餘 ${rest.length} 類`, texture: -1, total: rest.reduce((t, s) => t + s.total, 0), ids: rest.map((s) => s.id) },
  ];
}

export function pieHtml(slices, selectedId) {
  const total = slices.reduce((t, s) => t + s.total, 0);
  let turn = 0;
  const shapes = [];
  const names = [];
  for (const s of slices) {
    const share = s.total / total;
    const mid = turn + share / 2;
    const [dx, dy] = at(mid, 9).map((v) => v - C);
    const picked = s.id === selectedId;
    const move = picked && share < 1 ? ` style="transform:translate(${f(dx)}px,${f(dy)}px)"` : "";
    const dim = selectedId && !picked ? " dim" : "";
    const attrs = `class="slice${dim}" data-slice="${escapeHtml(s.id)}"${move}`;
    if (share > 0.9999) {
      shapes.push(`<circle ${attrs} cx="${C}" cy="${C}" r="${R}" fill="${oreFill(s.texture)}"/>`);
    } else {
      const [x1, y1] = at(turn, R);
      const [x2, y2] = at(turn + share, R);
      shapes.push(`<path ${attrs} d="M${C} ${C}L${f(x1)} ${f(y1)}A${R} ${R} 0 ${share > 0.5 ? 1 : 0} 1 ${f(x2)} ${f(y2)}Z" fill="${oreFill(s.texture)}"/>`);
    }
    if (share >= NAME_ON_SLICE && s.name.length <= 4) {
      const [x, y] = share > 0.9999 ? [C, C] : at(mid, R * 0.6);
      names.push(`<text class="slice-name" x="${f(x)}" y="${f(y + 6)}" text-anchor="middle">${escapeHtml(s.name)}</text>`);
    }
    turn += share;
  }
  const summary = slices.map((s) => `${s.name} ${percent(s.total / total)}`).join("，");
  const wide = slices.some((s) => s.total >= LONG_AMOUNT) ? " wide" : "";
  return `<div class="pie${wide}">
    <svg viewBox="0 0 200 200" role="img" aria-label="各分類佔比：${escapeHtml(summary)}">${shapes.join("")}${names.join("")}</svg>
    <div class="legend">${slices
      .map(
        (s) => `<button data-slice="${escapeHtml(s.id)}" aria-pressed="${s.id === selectedId}">${oreSample(s.texture)}<span>${escapeHtml(s.name)}</span><b class="fig">${formatMoney(s.total)}</b><i class="fig">${percent(s.total / total)}</i></button>`
      )
      .join("")}</div></div>`;
}
