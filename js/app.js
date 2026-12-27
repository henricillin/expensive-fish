import { prepareCategories } from "./categories.js";
import { showToast } from "./ui.js";
import { defs } from "./art.js";
import * as home from "./home.js";
import * as records from "./records.js";
import * as settings from "./settings.js";

const VIEWS = { home, records, settings };
const NAMES = Object.keys(VIEWS);
let current = null;

const viewFromHash = () => {
  const name = location.hash.replace(/^#\/?/, "");
  return NAMES.includes(name) ? name : "home";
};

async function open(name) {
  current = name;
  for (const key of NAMES) document.getElementById(key).hidden = key !== name;
  document.querySelector(".tabs .pill").style.transform = `translateX(${NAMES.indexOf(name) * 100}%)`;
  document.querySelectorAll(".tabs a").forEach((a) => {
    if (a.hash === `#${name}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  try {
    await VIEWS[name].show();
  } catch (err) {
    console.error(err);
    showToast(`資料讀不出來：${err.message}`);
  }
}

async function start() {
  document.body.insertAdjacentHTML("afterbegin", defs());
  for (const name of NAMES) VIEWS[name].mount(document.getElementById(name));
  try {
    await prepareCategories();
  } catch (err) {
    console.error(err);
    showToast(err.message);
  }
  addEventListener("hashchange", () => open(viewFromHash()));
  await open(viewFromHash());

  /* 請瀏覽器空間不足時不要清掉記錄。被拒絕也能照常使用。 */
  navigator.storage?.persist?.().catch(() => {});
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && current === "home") VIEWS.home.show();
  });
  registerServiceWorker();
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const worker = navigator.serviceWorker;
  /* 第一次安裝時沒有舊版要換，不用重新整理。 */
  let hadController = Boolean(worker.controller);
  let updateReady = false;
  const applyUpdate = () => {
    if (updateReady && !home.hasDraft() && !document.querySelector("dialog[open]")) location.reload();
  };
  worker.addEventListener("controllerchange", () => {
    updateReady = hadController;
    hadController = true;
    applyUpdate();
  });
  worker
    .register("sw.js")
    .then((registration) => {
      /* iPhone 從背景叫回 App 不會重新載入，所以每次回到前景都問一次有沒有新版。
         打到一半的金額不打斷，等下次切換時再換新版。 */
      document.addEventListener("visibilitychange", () => {
        applyUpdate();
        if (document.visibilityState === "visible") registration.update().catch(() => {});
      });
    })
    .catch((err) => console.warn("離線功能註冊失敗", err));
}

start();
