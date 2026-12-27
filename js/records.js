/* 明細頁：月份、圓餅圖、每天的記錄。 */
import { categoryLookup } from "./categories.js";
import { currencyTag } from "./currencies.js";
import { listExpenses, updateExpense, deleteExpense, todayISO, dayLabel, monthLabel, sumOf } from "./expenses.js";
import { escapeHtml, formatMoney, showToast, openSheet, holdButton, wireHold, GLYPH } from "./ui.js";
import { oreSample } from "./art.js";
import { foldSlices, pieHtml } from "./pie.js";

let root, body, strip, search, searchInput;
let all = [];
let lookup = null;
let month = todayISO().slice(0, 7);
let picked = null;
let query = "";

export function mount(element) {
  root = element;
  root.innerHTML = `<div class="bar">
      <div class="months" role="group" aria-label="月份"></div>
      <button class="ib" data-open-search aria-label="搜尋">${GLYPH.search}</button>
      <div class="search"><input type="search" placeholder="搜尋" aria-label="搜尋明細" enterkeyhint="search" autocomplete="off"><button class="ib" data-close-search aria-label="關閉搜尋">${GLYPH.close}</button></div>
    </div><div class="body"></div>`;
  body = root.querySelector(".body");
  strip = root.querySelector(".months");
  search = root.querySelector(".search");
  searchInput = search.querySelector("input");

  strip.addEventListener("click", (e) => {
    const button = e.target.closest("[data-month]");
    if (!button) return;
    month = button.dataset.month;
    picked = null;
    movePill();
    render();
  });
  root.querySelector("[data-open-search]").addEventListener("click", () => {
    search.classList.add("open");
    searchInput.focus();
  });
  search.querySelector("[data-close-search]").addEventListener("click", closeSearch);
  searchInput.addEventListener("input", () => {
    query = searchInput.value.trim().toLowerCase();
    render();
  });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSearch();
    if (e.key === "Enter") searchInput.blur();
  });
  body.addEventListener("click", (e) => {
    const slice = e.target.closest("[data-slice]");
    if (slice) return pick(slice.dataset.slice, slice.tagName === "BUTTON");
    if (e.target.closest("[data-clear]")) return pick(null);
    const row = e.target.closest("[data-expense]");
    if (row) edit(all.find((x) => x.id === Number(row.dataset.expense)));
  });
}

function closeSearch() {
  search.classList.remove("open");
  searchInput.value = query = "";
  render();
  root.querySelector("[data-open-search]").focus();
}

function pick(id, refocus = false) {
  picked = picked === id ? null : id;
  render();
  if (refocus) [...body.querySelectorAll(".legend button")].find((b) => b.dataset.slice === id)?.focus();
}

export async function show() {
  [all, lookup] = await Promise.all([listExpenses(), categoryLookup()]);
  const thisMonth = todayISO().slice(0, 7);
  const months = [...new Set([thisMonth, ...all.map((e) => e.date.slice(0, 7))])].sort();
  if (!months.includes(month)) month = thisMonth;
  strip.innerHTML = `<i class="pill" aria-hidden="true"></i>${months.map((m) => `<button data-month="${m}">${monthLabel(m)}</button>`).join("")}`;
  strip.classList.toggle("few", months.length < 3);
  movePill(true);
  render();
}

function movePill(instant = false) {
  const buttons = [...strip.querySelectorAll("button")];
  const button = buttons.find((b) => b.dataset.month === month);
  const pill = strip.querySelector(".pill");
  buttons.forEach((b) => b.setAttribute("aria-pressed", b === button));
  if (instant) pill.style.transition = "none";
  pill.style.width = `${button.offsetWidth}px`;
  pill.style.transform = `translateX(${button.offsetLeft}px)`;
  if (instant) {
    void pill.offsetWidth;
    pill.style.transition = "";
  }
  strip.scrollTo({ left: button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2, behavior: instant ? "instant" : "smooth" });
}

const matches = (e) =>
  `${e.note || ""}\n${lookup.get(e.categoryId).name}\n${Math.round(e.amount)}`.toLowerCase().includes(query);

function render() {
  const scope = query ? all.filter(matches) : all.filter((e) => e.date.startsWith(month));
  if (!scope.length) {
    body.innerHTML = `<p class="empty">${query ? "找不到記錄" : "還沒有記錄"}</p>`;
    return;
  }

  const totals = new Map();
  for (const e of scope) {
    const c = lookup.get(e.categoryId);
    const key = c.missing ? "missing" : c.id;
    const item = totals.get(key) || { ...c, id: key, total: 0 };
    item.total += Number(e.amount) || 0;
    totals.set(key, item);
  }
  const slices = foldSlices([...totals.values()]);
  const active = query ? null : slices.find((s) => s.id === picked);
  if (!active) picked = null;
  const list = active
    ? scope.filter((e) => active.ids.includes(lookup.get(e.categoryId).missing ? "missing" : e.categoryId))
    : scope;

  body.innerHTML = `<div class="total"><span>${active ? `${escapeHtml(active.name)}，` : ""}${list.length} 筆</span>
      ${active ? '<button class="link" data-clear>看全部</button>' : ""}<b class="fig">${formatMoney(sumOf(list))}</b></div>
    ${query || !slices.length ? "" : pieHtml(slices, picked)}${daysHtml(list)}`;
}

function daysHtml(list) {
  const days = new Map();
  for (const e of list) days.set(e.date, [...(days.get(e.date) || []), e]);
  const thisYear = String(new Date().getFullYear());
  return [...days]
    .map(
      ([day, items]) => `<h3 class="day"><span>${day.startsWith(thisYear) ? "" : `${day.slice(0, 4)}/`}${dayLabel(day)}</span><span class="fig">${formatMoney(sumOf(items))}</span></h3>${items
        .map((e) => {
          const c = lookup.get(e.categoryId);
          return `<button class="row" data-expense="${e.id}">${oreSample(c.texture)}<span class="what">${escapeHtml(e.note || c.name)}${e.note ? `<small>${escapeHtml(c.name)}</small>` : ""}</span>${currencyTag(e.currency)}<b class="fig">${formatMoney(e.amount)}</b></button>`;
        })
        .join("")}`
    )
    .join("");
}

function edit(expense) {
  if (!expense) return;
  const current = lookup.get(expense.categoryId);
  const options = [...(current.missing ? [current] : []), ...lookup.list]
    .map((c) => `<option value="${escapeHtml(c.id)}"${c.id === expense.categoryId ? " selected" : ""}>${escapeHtml(c.name)}</option>`)
    .join("");
  const { form, close } = openSheet(
    "修改記錄",
    `<label>金額<input name="amount" class="fig" type="number" inputmode="decimal" min="0" step="any" required></label>
     <label>分類<select name="category">${options}</select></label>
     <label>日期<input name="date" type="date" max="${todayISO()}" required></label>
     <label>備註<input name="note" maxlength="60" autocomplete="off"></label>
     <button class="btn main">儲存修改</button>${holdButton("按住刪除")}`
  );
  const field = form.elements;
  field.amount.value = expense.amount;
  field.date.value = expense.date;
  field.note.value = expense.note || "";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const amount = Number(field.amount.value);
    if (!(amount > 0)) return showToast("金額要大於 0");
    try {
      await updateExpense(expense.id, { amount, categoryId: field.category.value, date: field.date.value, note: field.note.value });
      await close();
      await show();
    } catch (err) {
      showToast(`沒有存成功：${err.message}`);
    }
  });
  wireHold(form.querySelector(".hold"), async () => {
    try {
      const restore = await deleteExpense(expense.id);
      await close();
      await show();
      showToast("已刪除", async () => {
        await restore();
        await show();
      });
    } catch (err) {
      showToast(`沒有刪掉：${err.message}`);
    }
  });
}
