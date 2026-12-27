const DB_NAME = "expenseTrackerDB";
const DB_VERSION = 6;

export const STORE_CATEGORIES = "categories";
export const STORE_EXPENSES = "expenses";
export const STORE_BUDGETS = "budgets";
export const STORE_PEOPLE = "people";
export const STORE_SETTLEMENTS = "settlements";
export const STORE_TRIPS = "trips";
export const STORE_TRIP_SETTLEMENTS = "tripSettlements";
/* 攜帶清單的項目。欄位仍叫 listId，值是方案 id（v4 之前是清單 id，兩者相同）。 */
export const STORE_PACKING_LISTS = "packingLists";
export const STORE_PACKING_ITEMS = "packingItems";
/* 收據照片。一筆支出最多一張，所以直接用 expenseId 當 key。
   值是壓縮過的 Blob，刻意跟 expenses 分開存——不然每次列支出都會把照片一起讀進記憶體。 */
export const STORE_RECEIPTS = "receipts";

/* v6：雲端同步用的兩個 store。同步功能已經拿掉，store 和欄位留著，
   舊資料才不用搬家，之後想接回來也接得上。
   syncMeta 放游標和帳號資訊，syncQueue 是「還沒上傳的變更」。 */
export const STORE_SYNC_META = "syncMeta";
export const STORE_SYNC_QUEUE = "syncQueue";

/* 會同步的 store，值代表 uid（跨裝置的身分）從哪裡來：
   "id"    → 主鍵本來就是字串而且全域唯一（slug + 亂碼），uid 就是 id
   "field" → 主鍵是 autoIncrement 的整數，每台裝置編號不一樣，
             所以另外存一個 uid 欄位，同步時只認 uid、不認 id
   收據（receipts）不在名單上：那是 Blob，走 JSON 同步會直接爆掉。 */
export const SYNCABLE_STORES = {
  [STORE_CATEGORIES]: "id",
  [STORE_EXPENSES]: "field",
  [STORE_BUDGETS]: "id",
  [STORE_PEOPLE]: "id",
  [STORE_SETTLEMENTS]: "field",
  [STORE_TRIPS]: "id",
  [STORE_TRIP_SETTLEMENTS]: "field",
  [STORE_PACKING_ITEMS]: "field",
};


let dbPromise = null;

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  /* 舊 WebView 沒有 randomUUID，退回自己拼一個 v4 */
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((n) => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/* 同一毫秒內連續兩次寫入要拿到不同的號碼，不然「送出去之後把佇列清掉」
   會誤刪中途剛排進來的那筆。 */
let lastStamp = 0;
function nextStamp() {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains(STORE_CATEGORIES)) {
        db.createObjectStore(STORE_CATEGORIES, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(STORE_EXPENSES)) {
        const expenses = db.createObjectStore(STORE_EXPENSES, {
          keyPath: "id",
          autoIncrement: true,
        });
        expenses.createIndex("date", "date", { unique: false });
        expenses.createIndex("categoryId", "categoryId", { unique: false });
        expenses.createIndex("yearMonth", "yearMonth", { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_BUDGETS)) {
        db.createObjectStore(STORE_BUDGETS, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(STORE_PEOPLE)) {
        db.createObjectStore(STORE_PEOPLE, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(STORE_SETTLEMENTS)) {
        const settlements = db.createObjectStore(STORE_SETTLEMENTS, {
          keyPath: "id",
          autoIncrement: true,
        });
        settlements.createIndex("personId", "personId", { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_PACKING_LISTS)) {
        db.createObjectStore(STORE_PACKING_LISTS, { keyPath: "id" });
      }

      if (!db.objectStoreNames.contains(STORE_PACKING_ITEMS)) {
        const items = db.createObjectStore(STORE_PACKING_ITEMS, {
          keyPath: "id",
          autoIncrement: true,
        });
        items.createIndex("listId", "listId", { unique: false });
      }

      /* v4：出門清單升級成「方案」。舊的 packingLists 一份一份搬過來，
         id 不變，所以底下的項目（listId）自動接上新的方案。
         舊 store 留著不刪，萬一搬家出問題還救得回來。 */
      if (!db.objectStoreNames.contains(STORE_TRIPS)) {
        const trips = db.createObjectStore(STORE_TRIPS, { keyPath: "id" });
        const legacy = req.transaction.objectStore(STORE_PACKING_LISTS);
        legacy.getAll().onsuccess = (ev) => {
          for (const list of ev.target.result || []) {
            trips.put({
              id: list.id,
              name: list.name,
              startDate: "",
              endDate: "",
              memberIds: [],
              note: "",
              createdAt: list.createdAt || Date.now(),
            });
          }
        };
      }

      if (!db.objectStoreNames.contains(STORE_TRIP_SETTLEMENTS)) {
        const tripSettlements = db.createObjectStore(STORE_TRIP_SETTLEMENTS, {
          keyPath: "id",
          autoIncrement: true,
        });
        tripSettlements.createIndex("tripId", "tripId", { unique: false });
      }

      /* v5：收據照片。方案封存（trips.archivedAt）不用 migration——
         沒有這個欄位就當成沒封存，normalize() 補上預設值。 */
      if (!db.objectStoreNames.contains(STORE_RECEIPTS)) {
        db.createObjectStore(STORE_RECEIPTS, { keyPath: "expenseId" });
      }

      /* v6：雲端同步。 */
      if (!db.objectStoreNames.contains(STORE_SYNC_META)) {
        db.createObjectStore(STORE_SYNC_META, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: "key" });
      }
      backfillSyncFields(req.transaction);
    };

    req.onsuccess = () => {
      const db = req.result;
      /* App 開在兩個分頁時，舊分頁要讓位，不然下次改版會卡住。 */
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () =>
      reject(new Error("資料庫要更新，但 App 還開在另一個分頁，請把其他分頁關掉再重新整理"));
  });
  return dbPromise;
}

/* v6 的搬家：自動編號的 store 加上 uid 索引，然後把既有資料補上 uid／updatedAt。
   補完順手全部排進上傳佇列——升級前就存在的資料伺服器沒看過，
   第一次同步本來就該整批上去。 */
function backfillSyncFields(upgradeTx) {
  for (const [storeName, mode] of Object.entries(SYNCABLE_STORES)) {
    const store = upgradeTx.objectStore(storeName);
    if (mode === "field" && !store.indexNames.contains("uid")) {
      store.createIndex("uid", "uid", { unique: true });
    }
  }

  const queue = upgradeTx.objectStore(STORE_SYNC_QUEUE);
  for (const [storeName, mode] of Object.entries(SYNCABLE_STORES)) {
    const store = upgradeTx.objectStore(storeName);
    store.openCursor().onsuccess = (ev) => {
      const cursor = ev.target.result;
      if (!cursor) return;
      const value = cursor.value;
      const uid = value.uid || (mode === "id" ? value.id : uuid());
      const updatedAt = value.updatedAt || value.createdAt || Date.now();
      if (value.uid !== uid || value.updatedAt !== updatedAt) {
        cursor.update({ ...value, uid, updatedAt });
      }
      queue.put({
        key: `${storeName}|${uid}`,
        collection: storeName,
        uid,
        deleted: false,
        updatedAt,
        stamp: nextStamp(),
      });
      cursor.continue();
    };
  }
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/* storeNames 可以是一個名字（fn 收到那個 store），也可以是陣列
   （fn 收到 { 名字: store }）。要跨 store 又要一起成功或一起失敗時用得到——
   例如「寫資料」跟「把它排進上傳佇列」就必須是同一筆交易。 */
export async function tx(storeNames, mode, fn) {
  const db = await openDB();
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(names, mode);
    const arg = Array.isArray(storeNames)
      ? Object.fromEntries(names.map((n) => [n, transaction.objectStore(n)]))
      : transaction.objectStore(names[0]);
    let result;
    Promise.resolve(fn(arg))
      .then((r) => {
        result = r;
      })
      .catch(reject);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function getAll(storeName) {
  return tx(storeName, "readonly", (store) => reqToPromise(store.getAll()));
}

export async function getById(storeName, id) {
  return tx(storeName, "readonly", (store) => reqToPromise(store.get(id)));
}

export async function countStore(storeName) {
  return tx(storeName, "readonly", (store) => reqToPromise(store.count()));
}

/* ---- 寫入：會同步的 store 一律蓋上 uid／updatedAt，並排進上傳佇列 ---- */

function stampForWrite(storeName, value) {
  const mode = SYNCABLE_STORES[storeName];
  if (!mode) return value;
  const record = { ...value, updatedAt: Date.now() };
  if (!record.uid) record.uid = mode === "id" ? value.id ?? uuid() : uuid();
  if (mode === "id" && !record.id) record.id = record.uid;
  return record;
}

function enqueue(queueStore, collection, uid, deleted, updatedAt) {
  queueStore.put({
    key: `${collection}|${uid}`,
    collection,
    uid,
    deleted,
    updatedAt,
    stamp: nextStamp(),
  });
}

export async function put(storeName, value) {
  if (!SYNCABLE_STORES[storeName]) {
    return tx(storeName, "readwrite", (store) => reqToPromise(store.put(value)));
  }
  const record = stampForWrite(storeName, value);
  const result = await tx([storeName, STORE_SYNC_QUEUE], "readwrite", (stores) => {
    enqueue(stores[STORE_SYNC_QUEUE], storeName, record.uid, false, record.updatedAt);
    return reqToPromise(stores[storeName].put(record));
  });
  return result;
}

export async function add(storeName, value) {
  if (!SYNCABLE_STORES[storeName]) {
    return tx(storeName, "readwrite", (store) => reqToPromise(store.add(value)));
  }
  const record = stampForWrite(storeName, value);
  const result = await tx([storeName, STORE_SYNC_QUEUE], "readwrite", (stores) => {
    enqueue(stores[STORE_SYNC_QUEUE], storeName, record.uid, false, record.updatedAt);
    return reqToPromise(stores[storeName].add(record));
  });
  return result;
}

/* 刪除要先把 uid 讀出來才刪得掉——沒有 uid 就沒辦法告訴伺服器「刪的是哪一筆」，
   那筆資料下次同步又會被別台裝置救回來。 */
export async function remove(storeName, id) {
  if (!SYNCABLE_STORES[storeName]) {
    return tx(storeName, "readwrite", (store) => reqToPromise(store.delete(id)));
  }
  const result = await tx([storeName, STORE_SYNC_QUEUE], "readwrite", async (stores) => {
    const existing = await reqToPromise(stores[storeName].get(id));
    const uid = existing?.uid || (SYNCABLE_STORES[storeName] === "id" ? id : null);
    if (uid) enqueue(stores[STORE_SYNC_QUEUE], storeName, uid, true, Date.now());
    return reqToPromise(stores[storeName].delete(id));
  });
  return result;
}

/* 還原備份：清空和寫入包在同一筆交易裡，任何一筆寫不進去就整個取消，
   原本的資料原封不動。contents 是 { store 名字: 記錄陣列 }。 */
export async function replaceStores(contents) {
  const names = Object.keys(contents);
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([...names, STORE_SYNC_QUEUE], "readwrite");
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error("備份檔有寫不進去的資料"));
    /* 舊佇列對應的是舊資料，換了一批就不算數了。 */
    transaction.objectStore(STORE_SYNC_QUEUE).clear();
    try {
      for (const name of names) {
        const store = transaction.objectStore(name);
        store.clear();
        for (const value of contents[name]) store.put(stampForWrite(name, value));
      }
    } catch (err) {
      transaction.onabort = () => reject(err);
      transaction.abort();
    }
  });
}
