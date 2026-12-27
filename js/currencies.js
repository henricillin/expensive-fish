/* 舊記錄可能標了外幣。金額本來就是換算好的台幣，標籤只是提醒，不影響加總。 */
export const DEFAULT_CURRENCY = "TWD";

export function currencyTag(currency) {
  return !currency || currency === DEFAULT_CURRENCY ? "" : `<small class="cur">${currency.replace(/[^A-Z]/g, "")}</small>`;
}
