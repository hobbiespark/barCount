// Screen text in each language. Changing the language never touches the engine or the microphone.
// 언어별 화면 문구. 언어를 바꿔도 엔진과 마이크는 건드리지 않는다.

import en from "./en.js";
import ko from "./ko.js";

export const LOCALES = { ko, en };
export const LOCALE_NAMES = { ko: "한국어", en: "English" };

const STORAGE_KEY = "barcount.locale";
let current = "en";

/**
 * Picks the saved language first, then the first supported browser language, then English.
 * 저장한 언어, 브라우저 언어 중 지원하는 첫 언어, 영어 순서로 고른다.
 */
export function pickLocale(saved, languages) {
  if (saved in LOCALES) return saved;
  return languages.map((tag) => tag.toLowerCase().split("-")[0]).find((code) => code in LOCALES) ?? "en";
}

/**
 * Storage can be blocked, for example in private browsing. The page still works without it.
 * 시크릿 창 등에서는 저장소가 막힐 수 있다. 그래도 화면은 동작한다.
 */
function stored(action) {
  try {
    return action(localStorage);
  } catch {
    return null;
  }
}

export function setLocale(code, { save = false } = {}) {
  current = code;
  document.documentElement.lang = code;
  if (save) stored((storage) => storage.setItem(STORAGE_KEY, code));
}

export function initLocale() {
  setLocale(pickLocale(stored((storage) => storage.getItem(STORAGE_KEY)), navigator.languages ?? []));
  return current;
}

export function t(id, args = {}) {
  const message = LOCALES[current][id] ?? en[id] ?? id;
  return typeof message === "function" ? message(args) : message;
}

/**
 * Fills elements marked with data-i18n (text) and data-i18n-label (accessible name).
 * data-i18n(글자)과 data-i18n-label(접근성 이름)이 붙은 요소를 채운다.
 */
export function translatePage() {
  document.title = t("app.title");
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-label]")) el.setAttribute("aria-label", t(el.dataset.i18nLabel));
}
