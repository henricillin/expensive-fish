export function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function formatMoney(n) {
  return "$" + Math.round(n).toLocaleString("en-US");
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function reducedMotion() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* 提示列。給 undo 就會出現「復原」，停留久一點讓人來得及按。 */
let toastTimer = 0;
export function showToast(message, undo) {
  const el = document.getElementById("toast");
  const [text, button] = el.children;
  text.textContent = message;
  button.hidden = !undo;
  button.onclick = async () => {
    el.classList.remove("show");
    try {
      await undo();
    } catch (err) {
      showToast(`復原失敗：${err.message}`);
    }
  };
  el.classList.add("show");
  /* 開著面板時頁面其他部分點不到，提示要搬進面板裡才按得到。 */
  (document.querySelector("dialog[open]") || document.getElementById("app")).append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), undo ? 6000 : 2600);
}

/* 按鈕本身顯示進度，完成後變打勾。task 回傳 false 代表使用者取消，不打勾。 */
export async function runWithProgress(button, task) {
  if (button.classList.contains("busy")) return;
  button.classList.add("busy");
  button.setAttribute("aria-busy", "true");
  try {
    const [result] = await Promise.all([task(), wait(reducedMotion() ? 0 : 320)]);
    if (result !== false) {
      button.classList.add("done");
      await wait(900);
    }
  } finally {
    button.classList.remove("busy", "done");
    button.removeAttribute("aria-busy");
  }
}

/* 長按到進度填滿才執行，放開就取消。鍵盤按住空白鍵或 Enter 也一樣。 */
export const HOLD_MS = 900;
export function wireHold(button, action) {
  const label = button.querySelector("span");
  const original = label.textContent;
  let timer = 0;
  const cancel = () => {
    clearTimeout(timer);
    timer = 0;
    button.classList.remove("on");
    label.textContent = original;
  };
  const start = () => {
    if (timer) return;
    button.classList.add("on");
    label.textContent = "繼續按住…";
    timer = setTimeout(() => {
      cancel();
      action();
    }, HOLD_MS);
  };
  button.addEventListener("pointerdown", (e) => {
    if (e.button === 0) start();
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel", "blur"]) {
    button.addEventListener(type, cancel);
  }
  button.addEventListener("contextmenu", (e) => e.preventDefault());
  button.addEventListener("keydown", (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) start();
  });
  button.addEventListener("keyup", cancel);
}

export const holdButton = (text) =>
  `<button type="button" class="btn hold"><i aria-hidden="true"></i><span>${text}</span></button>`;

/* 底部面板，用原生 <dialog>：焦點鎖定和 Esc 關閉都交給瀏覽器。 */
export function openSheet(title, body) {
  const dialog = document.createElement("dialog");
  dialog.className = "sheet";
  dialog.setAttribute("aria-label", title);
  dialog.innerHTML = `<form method="dialog"><div class="sheet-head"><h2>${title}</h2>
    <button type="button" class="ib" data-close aria-label="關閉">${GLYPH.close}</button></div>${body}</form>`;
  const close = async () => {
    if (dialog.classList.contains("closing")) return;
    dialog.classList.add("closing");
    await wait(reducedMotion() ? 0 : 160);
    const toast = dialog.querySelector("#toast");
    if (toast) document.getElementById("app").append(toast);
    dialog.close();
    dialog.remove();
  };
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog || e.target.closest("[data-close]")) close();
  });
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, form: dialog.firstElementChild, close };
}

const glyph = (d, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${d}"/></svg>`;
export const GLYPH = {
  prev: glyph("M15 4 7 12l8 8", 20),
  next: glyph("m9 4 8 8-8 8", 20),
  del: glyph("M8 5h13v14H8l-6-7zM11 9l6 6M17 9l-6 6", 26),
  close: glyph("m5 5 14 14M19 5 5 19"),
  search: glyph("M10.5 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M15.500 15.500l5 5"),
  check: glyph("m5 12.500 4.500 4.500L19 7.500", 24),
};
