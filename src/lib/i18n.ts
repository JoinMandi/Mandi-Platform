import i18n, { type BackendModule } from "i18next";
import { initReactI18next } from "react-i18next";

import enCommon from "../../public/locales/en/common.json";

/**
 * Only English ships in the main bundle. isiZulu, isiXhosa and Afrikaans are
 * separate chunks, fetched the first time someone switches to that language
 * (`i18n.changeLanguage` waits for the chunk before it switches, so callers
 * need no changes). This keeps about 150 KB of translations off every page.
 */
const lazyLocales: BackendModule = {
  type: "backend",
  init() {},
  read(language, namespace, callback) {
    import(`../../public/locales/${language}/${namespace}.json`)
      .then((module: { default: Record<string, unknown> }) =>
        callback(null, module.default),
      )
      .catch((error: Error) => callback(error, null));
  },
};

/**
 * i18n initialises with English as the language ALWAYS.
 *
 * We deliberately do NOT install LanguageDetector here. A detector that reads
 * localStorage runs only on the client and produces a different result from the
 * server (which has no localStorage), causing every translated string in the
 * SSR'd HTML to mismatch the client's first render — a hydration warning per
 * translated element.
 *
 * Instead, `I18nProvider` reads the saved language in a post-mount effect and
 * calls `i18n.changeLanguage(...)`. That keeps server + first-client-render
 * identical (English), then swaps to the saved language after hydration.
 */
if (!i18n.isInitialized) {
  void i18n
    .use(lazyLocales)
    .use(initReactI18next)
    .init({
      resources: { en: { common: enCommon } },
      partialBundledLanguages: true,
      ns: ["common"],
      lng: "en",
      defaultNS: "common",
      fallbackLng: "en",
      interpolation: { escapeValue: false },
    });
}

export default i18n;

export const LANG_STORAGE_KEY = "mandi-lang";
