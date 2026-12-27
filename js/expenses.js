import { STORE_EXPENSES, STORE_RECEIPTS, getAll, getById, put, add, remove } from "./db.js";
import { DEFAULT_CURRENCY } from "./currencies.js";

const WEEKDAYS = "日一二三四五六";

export function dateToISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const todayISO = () => dateToISO(new Date());

/* 直接拆數字組本地日期。new Date("2026-09-02") 會被當成 UTC，跨時區會差一天。 */
export function isoToDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function shiftDate(iso, days) {
  const d = isoToDate(iso);
  d.setDate(d.getDate() + days);
  return dateToISO(d);
}

export function dayLabel(iso) {
  const d = isoToDate(iso);
  const diff = Math.round((isoToDate(todayISO()) - d) / 86400000);
  return `${d.getMonth() + 1}/${d.getDate()} ${["今天", "昨天", "前天"][diff] || `週${WEEKDAYS[d.getDay()]}`}`;
}

export function monthLabel(yearMonth) {
  const [y, m] = yearMonth.split("-").map(Number);
  return y === new Date().getFullYear() ? `${m} 月` : `${y}/${m}`;
}

export const sumOf = (list) => list.reduce((total, e) => total + (Number(e.amount) || 0), 0);

/* 新的在前。同一天的照輸入順序。 */
export async function listExpenses() {
  const all = await getAll(STORE_EXPENSES);
  return all.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

export async function createExpense({ amount, categoryId, date, note }) {
  const expense = {
    amount,
    categoryId,
    date,
    yearMonth: date.slice(0, 7),
    note: note.trim(),
    rating: 0,
    currency: DEFAULT_CURRENCY,
    createdAt: Date.now(),
  };
  return { ...expense, id: await add(STORE_EXPENSES, expense) };
}

/* 只改這四個欄位，舊版留下的評分、分帳、方案等資料原樣保留。 */
export async function updateExpense(id, { amount, categoryId, date, note }) {
  const existing = await getById(STORE_EXPENSES, id);
  if (!existing) throw new Error("找不到這筆記錄");
  await put(STORE_EXPENSES, { ...existing, amount, categoryId, date, yearMonth: date.slice(0, 7), note: note.trim() });
}

/* 回傳一個能完整復原的函式，舊版夾的收據照片也一起放回去。 */
export async function deleteExpense(id) {
  const expense = await getById(STORE_EXPENSES, id);
  const receipt = await getById(STORE_RECEIPTS, id);
  await remove(STORE_EXPENSES, id);
  if (receipt) await remove(STORE_RECEIPTS, id);
  return async () => {
    if (expense) await put(STORE_EXPENSES, expense);
    if (receipt) await put(STORE_RECEIPTS, receipt);
  };
}
