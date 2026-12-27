/* 記帳頁：按金額裝車，把礦車拖進坑道（或直接點坑道）就記好。 */
import { categoryLookup, uncategorized } from "./categories.js";
import { createExpense, deleteExpense, listExpenses, todayISO, shiftDate, dayLabel, monthLabel, sumOf } from "./expenses.js";
import { escapeHtml, formatMoney, showToast, reducedMotion, wait, GLYPH } from "./ui.js";
import { cart as cartArt, headframe, pile, PILE_LENGTH, rock } from "./art.js";

const MAX_DIGITS = 7;
const TUNNEL_ENTRY = 22; // 往左推超過這麼多才算進坑道
const TUNNEL_REACH = 170;

let root, pit, levels, cart, rope, amountEl, noteEl, dateEl;
let tunnels = [];
let digits = "";
let date = todayISO();
let lastSeenToday = todayISO();
let busy = false;
let drag = null;

const find = (selector) => root.querySelector(selector);
const amount = () => Number(digits) || 0;

/* 更新程式要重新整理時會先問這裡，打到一半就不打斷。 */
export const hasDraft = () => busy || Boolean(digits || noteEl?.value);

export function mount(element) {
  root = element;
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0"];
  root.innerHTML = `
    <header class="head">
      <div class="date">
        <button class="ib" data-day="-1" aria-label="前一天">${GLYPH.prev}</button>
        <div class="day-face"><b></b><input type="date" aria-label="選日期"></div>
        <button class="ib" data-day="1" aria-label="後一天">${GLYPH.next}</button>
      </div>
      <div class="sum"><span></span><b class="fig"></b></div>
      ${headframe}
    </header>
    <div class="pit">
      ${rock()}
      <div class="shaft" aria-hidden="true"><svg><rect width="100%" height="100%" fill="url(#ladder)"/></svg></div>
      <div class="rope" aria-hidden="true"></div>
      <div class="levels"></div>
      <div class="dock">
        <output class="amount fig zero">$0</output>
        <input class="note" maxlength="60" placeholder="備註" aria-label="備註" enterkeyhint="done" autocomplete="off">
      </div>
      <div class="cart" aria-hidden="true">${cartArt}</div>
    </div>
    <div class="pad">${keys.map((k) => `<button class="fig" data-key="${k}">${k}</button>`).join("")}<button data-key="del" aria-label="刪一位">${GLYPH.del}</button></div>`;

  pit = find(".pit");
  levels = find(".levels");
  cart = find(".cart");
  rope = find(".rope");
  amountEl = find(".amount");
  noteEl = find(".note");
  dateEl = find(".day-face input");

  root.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => setDate(shiftDate(date, Number(b.dataset.day)))));
  dateEl.addEventListener("change", () => setDate(dateEl.value || todayISO()));
  dateEl.addEventListener("click", () => {
    try {
      dateEl.showPicker?.();
    } catch {
      /* 不支援就用瀏覽器原本的方式打開 */
    }
  });
  find(".pad").addEventListener("click", (e) => {
    const key = e.target.closest("[data-key]")?.dataset.key;
    if (key) press(key);
  });
  noteEl.addEventListener("keydown", (e) => e.key === "Enter" && noteEl.blur());
  levels.addEventListener("click", (e) => {
    const button = e.target.closest("button.level");
    if (button) send(Number(button.dataset.index));
  });
  document.addEventListener("keydown", onKeyboard);
  wireCart();
  new ResizeObserver(() => {
    if (!root.hidden && tunnels.length) layoutPiles();
  }).observe(pit);
  showAmount();
}

export async function show() {
  /* App 常常放在背景過夜。原本停在「今天」的話，要跟著換到新的今天。 */
  const today = todayISO();
  if (today !== lastSeenToday) {
    if (date === lastSeenToday) date = today;
    lastSeenToday = today;
  }
  await refresh();
}

async function setDate(iso) {
  const today = todayISO();
  date = iso > today ? today : iso;
  await refresh();
}

async function refresh() {
  const [{ list, get }, all] = await Promise.all([categoryLookup(), listExpenses()]);
  const month = all.filter((e) => e.date.startsWith(date.slice(0, 7)));
  tunnels = list.map((c) => ({ ...c, total: sumOf(month.filter((e) => e.categoryId === c.id)) }));
  const orphans = month.filter((e) => get(e.categoryId).missing);
  if (orphans.length) tunnels.push({ ...uncategorized(null), total: sumOf(orphans) });

  find(".day-face b").textContent = dayLabel(date);
  dateEl.value = date;
  dateEl.max = todayISO();
  find('[data-day="1"]').disabled = date >= todayISO();
  find(".sum span").textContent = monthLabel(date.slice(0, 7));
  find(".sum b").textContent = formatMoney(sumOf(month));

  /* 坑道沒變就只更新數字，礦堆才有得「變長」。 */
  const signature = tunnels.map((t) => `${t.id}|${t.name}`).join("\n");
  if (levels.dataset.signature !== signature) {
    levels.dataset.signature = signature;
    levels.innerHTML = tunnels
      .map((t, i) => {
        const tag = t.missing ? "div" : "button";
        return `<${tag} class="level" data-index="${i}"><span class="name">${escapeHtml(t.name)}</span><span class="tunnel">${pile}<b class="fig value"></b></span></${tag}>`;
      })
      .join("");
  }
  layoutPiles();
}

function layoutPiles() {
  /* 坑道放不下時，讓最下面那條露出一半，才看得出還能往下捲。 */
  const height = levels.clientHeight;
  const fits = tunnels.length * 37 <= height;
  levels.style.setProperty("--row", fits ? "37px" : `${height / (Math.floor(height / 38 - 0.5) + 0.5)}px`);
  const most = Math.max(1, ...tunnels.map((t) => t.total));
  [...levels.children].forEach((level, i) => {
    const { name, total, missing } = tunnels[i];
    const value = level.querySelector(".value");
    value.textContent = formatMoney(total);
    const room = level.querySelector(".tunnel").clientWidth - value.offsetWidth - 14;
    const length = total > 0 ? Math.max(8, Math.min(1, total / most) * room) : 0;
    level.querySelector(".pile").style.clipPath = `inset(-2px ${PILE_LENGTH - length}px 0 0)`;
    value.style.transform = `translateX(${length}px)`;
    if (!missing) level.setAttribute("aria-label", `記到${name}，這個月 ${formatMoney(total)}`);
  });
  if (!drag && !busy) place(0, 0);
}

function press(key) {
  if (busy) return;
  digits = key === "del" ? digits.slice(0, -1) : (digits + key).replace(/^0+/, "").slice(0, MAX_DIGITS);
  showAmount();
}

function onKeyboard(e) {
  if (root.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches("input, select") || document.querySelector("dialog[open]")) return;
  if (/^\d$/.test(e.key)) press(e.key);
  else if (e.key === "Backspace") press("del");
}

function showAmount() {
  const n = amount();
  amountEl.textContent = formatMoney(n);
  amountEl.classList.toggle("zero", !n);
  amountEl.classList.toggle("long", n > 999999);
  /* 金額越大，車上的礦堆越高。用對數，差十倍才看得出差一截。 */
  find(".load").style.transform = `scaleY(${n ? Math.min(1.25, 0.45 + Math.log10(n) / 5) : 0.02})`;
}

/* ---- 礦車 ---- */

function place(x, y) {
  cart.style.transform = `translate(${x}px, ${y}px)`;
  rope.style.transform = `scaleY(${Math.max(0.01, (cart.offsetTop + y + 27) / pit.clientHeight)})`;
}

/* 第 i 條坑道的軌道，相對礦車停放處的高度。 */
function railOf(i) {
  const box = levels.children[i].querySelector(".tunnel").getBoundingClientRect();
  return box.bottom - 2 - pit.getBoundingClientRect().top - (cart.offsetTop + cart.offsetHeight - 3);
}

function highlight(index) {
  [...levels.children].forEach((level, i) => level.classList.toggle("on", i === index));
}

function wireCart() {
  cart.addEventListener("pointerdown", (e) => {
    if (busy || drag || e.button) return;
    e.preventDefault();
    cart.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, index: -1 };
    cart.classList.add("drag");
  });
  cart.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    scrollAtEdge(e.clientY);
    const left = Math.min(0, e.clientX - drag.x);
    const up = Math.min(0, e.clientY - drag.y);
    const view = levels.getBoundingClientRect();
    let nearest = -1;
    let gap = 60;
    [...levels.children].forEach((level, i) => {
      const box = level.getBoundingClientRect();
      const middle = (box.top + box.bottom) / 2;
      if (tunnels[i].missing || middle < view.top || middle > view.bottom) return;
      const distance = Math.abs(railOf(i) - up);
      if (distance < gap) [nearest, gap] = [i, distance];
    });
    drag.index = left < -TUNNEL_ENTRY ? nearest : -1;
    highlight(drag.index);
    if (drag.index >= 0) place(Math.max(-TUNNEL_REACH, left), railOf(drag.index));
    else place(0, Math.max(-cart.offsetTop, up));
  });
  cart.addEventListener("pointerup", () => {
    if (!drag) return;
    const { index } = drag;
    drag = null;
    if (index >= 0) send(index, true);
    else goHome();
  });
  cart.addEventListener("pointercancel", () => {
    drag = null;
    goHome();
  });
}

/* 分類多到要捲動時，拖到邊緣會帶著捲。 */
function scrollAtEdge(y) {
  const view = levels.getBoundingClientRect();
  if (y < view.top + 28) levels.scrollTop -= 8;
  else if (y > view.bottom - 28 && y < view.bottom) levels.scrollTop += 8;
}

function goHome() {
  cart.classList.remove("drag");
  highlight(-1);
  place(0, 0);
}

function refuse() {
  goHome();
  amountEl.classList.remove("nudge");
  void amountEl.offsetWidth;
  amountEl.classList.add("nudge");
  showToast("先按金額");
}

async function send(index, dragged = false) {
  if (busy) return;
  const value = amount();
  if (!value) return refuse();
  busy = true;
  const target = tunnels[index];
  const entry = { amount: value, categoryId: target.id, date, note: noteEl.value };
  const pause = (ms) => (reducedMotion() ? Promise.resolve() : wait(ms));
  cart.classList.remove("drag");
  highlight(index);

  try {
    /* 先存檔再演動畫，中途關掉 App 也不會漏記。 */
    const saved = await createExpense(entry);
    const y = railOf(index);
    if (!dragged) {
      place(0, y);
      await pause(240);
    }
    place(-64, y);
    await pause(dragged ? 90 : 200);
    cart.classList.add("tip");
    await pause(140);
    digits = "";
    noteEl.value = "";
    amountEl.textContent = "$0";
    amountEl.classList.add("zero");
    amountEl.classList.remove("long");
    await refresh();
    showToast(`${target.name} ${formatMoney(value)}，記好了`, async () => {
      await deleteExpense(saved.id);
      if (!hasDraft()) {
        digits = String(value);
        noteEl.value = entry.note;
        showAmount();
      }
      await refresh();
    });
    await pause(200);
    place(0, y);
  } catch (err) {
    showToast(`沒有存成功：${err.message}`);
  } finally {
    busy = false;
    cart.classList.remove("tip");
    showAmount();
    goHome();
  }
}
