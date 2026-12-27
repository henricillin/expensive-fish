/* 坑道圖的線稿。全部是程式畫的 SVG，不用載入圖片。 */

const STROKE = 'fill="none" stroke="var(--strata)" stroke-width="1"';
const pattern = (id, w, h, body, extra = "") =>
  `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse" ${extra}>${body}</pattern>`;

/* 地質圖慣用的岩性符號：砂岩點、頁岩短線、石灰岩磚紋、斜紋。 */
const STRATA = [
  pattern("rock0", 12, 10, '<path d="M2 3h.1M8 8h.1" stroke="var(--strata)" stroke-width="1.6" stroke-linecap="round"/>'),
  pattern("rock1", 26, 10, `<path d="M1 3h13M14 8h11" ${STROKE}/>`),
  pattern("rock2", 28, 16, `<path d="M0 .5H28M0 8.500H28M7 0V8M21 8V16" ${STROKE}/>`),
  pattern("rock3", 7, 7, `<path d="M0 0V7" ${STROKE}/>`, 'patternTransform="rotate(38)"'),
];

/* 八種礦石紋理，黃銅底加墨藍刻線。超過八個分類時轉個角度再用。 */
const ORE = [
  [8, 8, '<path d="M0 0V8" stroke-width="1.6"/>', 45],
  [9, 9, '<circle cx="4.500" cy="4.500" r="1.500" fill="var(--cut)" stroke="none"/>', 0],
  [8, 8, '<path d="M0 4H8" stroke-width="1.6"/>', 0],
  [9, 9, '<path d="M0 0H9M0 0V9" stroke-width="1.2"/>', 45],
  [14, 10, '<path d="M0 8L7 2L14 8" stroke-width="1.4"/>', 0],
  [40, 40, "", 0],
  [16, 10, '<path d="M0 0H16M0 5H16M4 0V5M12 5V10" stroke-width="1.1"/>', 0],
  [4, 4, '<path d="M0 0V4" stroke-width="1.9"/>', 0],
];
const orePattern = (id, [w, h, body, angle], turn) =>
  pattern(id, w, h, `<rect width="${w}" height="${h}" fill="var(--brass)"/><g fill="none" stroke="var(--cut)">${body}</g>`, `patternTransform="rotate(${angle + turn})"`);

export function defs() {
  const ore = Array.from({ length: 16 }, (_, i) => orePattern(`ore${i}`, ORE[i % 8], i < 8 ? 0 : 30));
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${STRATA.join("")}${ore.join("")}
    ${pattern("ladder", 56, 34, '<path d="M7 0V34M49 0V34M7 1H49M7 1 49 34" fill="none" stroke="var(--hair)"/>')}</defs></svg>`;
}

/* 未分類（-1）用素面灰藍。 */
export const oreFill = (texture) => (texture < 0 ? "var(--mute)" : `url(#ore${texture % 16})`);

export const oreSample = (texture) =>
  `<svg class="ore" viewBox="0 0 36 36" aria-hidden="true"><path d="M3 13 12 3l14 2 7 12-4 13-15 3-11-9z" fill="${oreFill(texture)}" stroke="var(--cut)" stroke-width="1" stroke-linejoin="round"/></svg>`;

const points = (list) => list.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");

export function rock() {
  const depths = [0, 62, 128, 176, 250, 312, 372, 440];
  const kinds = [0, 1, 2, 3, 0, 2, 1];
  const edge = (y, k) =>
    Array.from({ length: 14 }, (_, i) => [i * 30, y && y + 9 * Math.sin(i * 0.55 + k) + 5 * Math.sin(i * 1.3 + k * 2)]);
  const bands = kinds.map(
    (kind, k) =>
      `<path d="M${points(edge(depths[k], k))}L${points(edge(depths[k + 1], k + 1).reverse())}Z" fill="url(#rock${kind})" stroke="var(--strata)" stroke-width="1.2"/>`
  );
  return `<svg class="rock" viewBox="0 0 390 430" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${bands.join("")}</svg>`;
}

/* 礦堆畫成固定長度，再用 clip-path 露出需要的部分，長度變化時不必重排版面。 */
export const PILE_LENGTH = 420;
export const pile = (() => {
  let seed = 7;
  const random = () => (seed = (seed * 73 + 41) % 101) / 101;
  const top = [[0, 5]];
  while (top.at(-1)[0] < PILE_LENGTH) top.push([top.at(-1)[0] + 7 + random() * 9, 3 + random() * 9]);
  const cracks = top.map(([x, y]) => `M${x.toFixed(1)} ${y.toFixed(1)}l${(random() * 8 - 4).toFixed(1)} 9l${(random() * 8 - 2).toFixed(1)} 8`);
  return `<svg class="pile" width="${PILE_LENGTH}" height="26" viewBox="0 0 ${PILE_LENGTH} 26" aria-hidden="true"><path d="M${points(top)}V26H0Z" fill="var(--brass)" stroke="var(--cut)" stroke-width="1.4"/><path d="${cracks.join("")}" fill="none" stroke="var(--cut)" stroke-width=".9"/></svg>`;
})();

export const headframe = `<svg class="tower" viewBox="0 0 72 60" fill="none" stroke="var(--ink)" stroke-width="1.8" aria-hidden="true"><path d="M22 60 32 15M50 60 40 15M26 43h20M24 52h24M29 29h14M26 43 43 29M46 43 29 29M8 60 32 20"/><circle cx="36" cy="13" r="9.500" fill="var(--paper)"/><path d="M36 3.500v19M26.500 13h19M29.300 6.300l13.400 13.400M42.700 6.300 29.300 19.700" stroke-width="1"/></svg>`;

export const cart = `<svg viewBox="0 0 64 60"><g class="load"><path d="M10 27 14 16 23 18 29 7 39 12 45 9 52 19 55 27Z" fill="var(--brass)" stroke="var(--cut)" stroke-width="1.6" stroke-linejoin="round"/><path d="M23 18 27 27M29 7 33 17 27 27M39 12 33 17 41 27M45 9 44 19 52 19M44 19 41 27" fill="none" stroke="var(--cut)"/></g><path d="M5 26H59L52 49H12Z" fill="var(--sheet)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/><path d="M7 32H57M22 26 25 49M42 26 39 49" stroke="var(--ink)" stroke-width="1.4"/><path d="M44 33 42 48M47 33 45 48M50 33 48 48M53 33 50 48" fill="none" stroke="var(--line)" stroke-width=".8"/><g fill="var(--sheet)" stroke="var(--ink)" stroke-width="2"><circle cx="20" cy="52" r="5.500"/><circle cx="44" cy="52" r="5.500"/></g><path d="M20 47v10M15 52h10M44 47v10M39 52h10" stroke="var(--ink)"/></svg>`;
