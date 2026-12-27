import * as db from "./db.js";
import { DEFAULT_CURRENCY } from "./currencies.js";
import { dateToISO } from "./expenses.js";
import { mergeFoodAndDrinks } from "./categories.js";

const SCHEMA_VERSION = 3;
const LAST_BACKUP_KEY = "lastBackupAt";

/* 舊功能（方案、分帳等）的資料也一起備份，畫面上看不到不代表可以丟。
   收據照片例外：Blob 放不進 JSON。 */
const BACKUP_STORES = {
  categories: db.STORE_CATEGORIES,
  expenses: db.STORE_EXPENSES,
  budgets: db.STORE_BUDGETS,
  people: db.STORE_PEOPLE,
  settlements: db.STORE_SETTLEMENTS,
  trips: db.STORE_TRIPS,
  tripSettlements: db.STORE_TRIP_SETTLEMENTS,
  packingItems: db.STORE_PACKING_ITEMS,
};

export const lastBackupAt = () => Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0;

/* 手機走系統分享（可以存到「檔案」或傳給自己），電腦直接下載。
   回傳 false 代表使用者按了取消。 */
async function deliver(content, name, type) {
  const file = new File([content], name, { type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (err) {
      if (err.name === "AbortError") return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

export async function exportJSON() {
  const payload = { version: SCHEMA_VERSION, exportedAt: new Date().toISOString() };
  for (const [key, store] of Object.entries(BACKUP_STORES)) payload[key] = await db.getAll(store);
  const ok = await deliver(JSON.stringify(payload), `expense-backup-${dateToISO(new Date())}.json`, "application/json");
  if (ok) localStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
  return ok;
}

/* 開頭是 = + - @ 的文字，試算表會當成公式執行，前面補一個單引號。 */
const csvCell = (value) => {
  const text = String(value ?? "").replace(/\r?\n/g, " ");
  const safe = typeof value === "string" && /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function exportCSV() {
  const names = new Map((await db.getAll(db.STORE_CATEGORIES)).map((c) => [c.id, c.name]));
  const expenses = (await db.getAll(db.STORE_EXPENSES)).sort((a, b) => a.date.localeCompare(b.date));
  const rows = [
    ["日期", "分類", "金額", "幣別", "備註"],
    ...expenses.map((e) => [e.date, names.get(e.categoryId) || "未分類", e.amount, e.currency || DEFAULT_CURRENCY, e.note || ""]),
  ];
  const csv = "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  return deliver(csv, `expenses-${dateToISO(new Date())}.csv`, "text/csv");
}

/* 只讀檔和檢查，不動資料。真正覆蓋是 restoreBackup。 */
export async function readBackup(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("這個檔案不是備份檔");
  }
  if (!data || !Array.isArray(data.categories) || !data.categories.length || !Array.isArray(data.expenses)) {
    throw new Error("這個備份檔不完整");
  }
  const bad = data.expenses.find(
    (e) => !Number.isFinite(Number(e?.amount)) || !/^\d{4}-\d{2}-\d{2}$/.test(e?.date) || !e.categoryId
  );
  if (bad) throw new Error("備份檔裡有看不懂的記錄");
  /* v2 以前的方案叫 packingLists。 */
  if (!data.trips && data.packingLists) data.trips = data.packingLists;
  return data;
}

export async function restoreBackup(data) {
  const contents = {};
  for (const [key, store] of Object.entries(BACKUP_STORES)) {
    if (Array.isArray(data[key])) contents[store] = data[key];
  }
  contents[db.STORE_EXPENSES] = data.expenses.map((e) => ({
    ...e,
    amount: Number(e.amount),
    yearMonth: e.date.slice(0, 7),
    note: String(e.note || ""),
  }));
  await db.replaceStores(contents);
  await mergeFoodAndDrinks();
}
