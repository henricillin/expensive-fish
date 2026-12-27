import { STORE_CATEGORIES, STORE_EXPENSES, getAll, getById, put, add, remove, countStore, replaceStores } from "./db.js";

export const DEFAULT_CATEGORIES = [
  { id: "food", name: "飲食", icon: "utensils", color: "#ff6b35", ratable: true, isDefault: true, order: 0, merged: true },
  { id: "entertainment", name: "娛樂", icon: "tag", color: "#f5a524", ratable: false, isDefault: true, order: 1 },
  { id: "daily", name: "生活用品", icon: "bottle", color: "#2ec4b6", ratable: false, isDefault: true, order: 2 },
  { id: "transport", name: "交通", icon: "bus", color: "#3a86ff", ratable: false, isDefault: true, order: 3 },
];

/* 舊版分成「食物」和「飲料」，現在合併成「飲食」，第二格換成「娛樂」。
   飲料的舊記錄要跟著搬到飲食，不然拿鐵會變成娛樂；原本的分類留在 oldCategoryId。
   自己改過名字的分類不動。做過一次會在 food 記上 merged，不會重做。 */
export async function mergeFoodAndDrinks() {
  const categories = await getAll(STORE_CATEGORIES);
  const food = categories.find((c) => c.id === "food");
  if (!food || food.merged || food.name !== "食物") return;

  const drinks = categories.find((c) => c.id === "drinks" && c.name === "飲料");
  const renamed = { ...food, name: "飲食", merged: true };
  if (!drinks) return put(STORE_CATEGORIES, renamed);

  const fun = categories.find((c) => c.name === "娛樂") || { ...DEFAULT_CATEGORIES[1], createdAt: Date.now() };
  const others = categories.filter((c) => ![food.id, drinks.id, fun.id].includes(c.id));
  const expenses = await getAll(STORE_EXPENSES);
  await replaceStores({
    [STORE_CATEGORIES]: [renamed, { ...fun, order: drinks.order }, ...others],
    [STORE_EXPENSES]: expenses.map((e) =>
      e.categoryId === drinks.id ? { ...e, categoryId: food.id, oldCategoryId: drinks.id } : e
    ),
  });
}

export async function prepareCategories() {
  if ((await countStore(STORE_CATEGORIES)) > 0) return mergeFoodAndDrinks();
  for (const cat of DEFAULT_CATEGORIES) {
    await add(STORE_CATEGORIES, { ...cat, createdAt: Date.now() });
  }
}

/* texture 是礦石紋理的編號，跟著 order 走。刪掉別的分類不會讓它變樣。
   以前同步過的資料可能有重複的 order，後面那個改用下一個沒人用的編號。 */
export async function listCategories() {
  const all = await getAll(STORE_CATEGORIES);
  const taken = new Set(all.map((c) => c.order));
  const used = new Set();
  let spare = 0;
  return all
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((c) => {
      let texture = c.order;
      if (texture == null || used.has(texture)) {
        while (taken.has(spare)) spare++;
        texture = spare++;
      }
      used.add(texture);
      return { ...c, texture };
    });
}

/* 分類被刪掉的舊記錄歸在這裡。 */
export const uncategorized = (id) => ({ id, name: "未分類", texture: -1, missing: true });

export async function categoryLookup() {
  const list = await listCategories();
  const map = new Map(list.map((c) => [c.id, c]));
  return { list, get: (id) => map.get(id) || uncategorized(id) };
}

export async function createCategory(name) {
  const all = await listCategories();
  const category = {
    id: `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    icon: "tag",
    color: "#9a9086",
    ratable: false,
    isDefault: false,
    order: all.reduce((m, c) => Math.max(m, c.order ?? 0), -1) + 1,
    createdAt: Date.now(),
  };
  await add(STORE_CATEGORIES, category);
  return category;
}

export async function renameCategory(id, name) {
  const existing = await getById(STORE_CATEGORIES, id);
  if (!existing) throw new Error("找不到這個分類");
  await put(STORE_CATEGORIES, { ...existing, name });
}

export async function deleteCategory(id) {
  if ((await countStore(STORE_CATEGORIES)) <= 1) throw new Error("至少要保留一個分類");
  await remove(STORE_CATEGORIES, id);
}
