/* 設定頁：記錄存在哪、備份、分類。 */
import { STORE_EXPENSES, STORE_RECEIPTS, countStore } from "./db.js";
import { listCategories, createCategory, renameCategory, deleteCategory } from "./categories.js";
import { exportJSON, exportCSV, readBackup, restoreBackup, lastBackupAt } from "./exportImport.js";
import { listExpenses } from "./expenses.js";
import { escapeHtml, showToast, runWithProgress, openSheet, holdButton, wireHold, GLYPH } from "./ui.js";
import { oreSample } from "./art.js";

let root;

const progressButton = (id, text, main = "") =>
  `<button class="btn ${main}" id="${id}"><span>${text}</span><i class="fill" aria-hidden="true">${GLYPH.check}</i></button>`;

export function mount(element) {
  root = element;
  root.innerHTML = `
    <h2>記錄</h2>
    <dl></dl>
    ${progressButton("backup", "備份到檔案", "main")}
    ${progressButton("csv", "匯出試算表")}
    <label class="btn file"><span>用備份檔還原</span><input type="file" accept=".json,application/json"></label>
    <h2>分類</h2>
    <div class="cats"></div>
    <button class="btn" id="add-category"><span>新增分類</span></button>`;

  const run = (id, task) =>
    root.querySelector(id).addEventListener("click", async (e) => {
      try {
        await runWithProgress(e.currentTarget, task);
        await facts();
      } catch (err) {
        showToast(`沒有匯出成功：${err.message}`);
      }
    });
  run("#backup", exportJSON);
  run("#csv", exportCSV);
  root.querySelector("input[type=file]").addEventListener("change", async (e) => {
    const [file] = e.target.files;
    e.target.value = "";
    if (file) await confirmRestore(file);
  });
  root.querySelector("#add-category").addEventListener("click", () => editCategory(null));
  root.querySelector(".cats").addEventListener("click", async (e) => {
    const row = e.target.closest("[data-category]");
    if (row) editCategory((await listCategories()).find((c) => c.id === row.dataset.category));
  });
}

export async function show() {
  await Promise.all([facts(), categories()]);
}

async function offlineReady() {
  if (!("serviceWorker" in navigator)) return false;
  return Boolean((await navigator.serviceWorker.getRegistration())?.active);
}

async function facts() {
  const [count, receipts, offline] = await Promise.all([
    countStore(STORE_EXPENSES),
    countStore(STORE_RECEIPTS),
    offlineReady(),
  ]);
  const at = lastBackupAt();
  const when = at ? new Date(at) : null;
  const rows = [
    ["存放位置", "只在這台裝置"],
    ["筆數", `${count} 筆`],
    ["上次備份", when ? `${when.getFullYear()}/${when.getMonth() + 1}/${when.getDate()}` : "沒有"],
  ];
  /* 平常不顯示，有狀況才提醒。 */
  if (!offline) rows.push(["離線使用", "請連網重開一次"]);
  if (receipts) rows.push(["收據照片", `${receipts} 張，不在備份裡`]);
  root.querySelector("dl").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
}

async function categories() {
  root.querySelector(".cats").innerHTML = (await listCategories())
    .map((c) => `<button class="row" data-category="${escapeHtml(c.id)}">${oreSample(c.texture)}<span class="what">${escapeHtml(c.name)}</span></button>`)
    .join("");
}

async function confirmRestore(file) {
  let data;
  try {
    data = await readBackup(file);
  } catch (err) {
    showToast(err.message);
    return;
  }
  const now = await countStore(STORE_EXPENSES);
  const { form, close } = openSheet(
    "用備份檔還原",
    `<p>備份的 <b>${data.expenses.length} 筆</b>會取代現在的 <b>${now} 筆</b>，不能復原。</p>${holdButton("按住取代")}`
  );
  wireHold(form.querySelector(".hold"), async () => {
    try {
      await restoreBackup(data);
      await close();
      await show();
      showToast(`已還原 ${data.expenses.length} 筆記錄`);
    } catch (err) {
      showToast(`沒有還原，原本的記錄都還在：${err.message}`);
    }
  });
}

async function editCategory(category) {
  const used = category ? (await listExpenses()).filter((e) => e.categoryId === category.id).length : 0;
  const { form, close } = openSheet(
    category ? "修改分類" : "新增分類",
    `<label>名稱<input name="title" maxlength="8" required autocomplete="off"></label><button class="btn main">儲存</button>
     ${category ? `${used ? `<p>刪除後，${used} 筆記錄會改成「未分類」。</p>` : ""}${holdButton("按住刪除分類")}` : ""}`
  );
  const input = form.elements.title;
  input.value = category?.name || "";
  const finish = async (task) => {
    try {
      await task();
      await close();
      await categories();
    } catch (err) {
      showToast(err.message);
    }
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return showToast("請輸入名稱");
    finish(() => (category ? renameCategory(category.id, name) : createCategory(name)));
  });
  if (category) wireHold(form.querySelector(".hold"), () => finish(() => deleteCategory(category.id)));
}
