/**
 * The member area's text in her language, on the server (Stage 8a). Pages
 * render in English or Afrikaans from her account's language, so there is no
 * flash of English while the browser catches up. Client parts get the
 * `member` strings only (MemberText), never the whole locale.
 */
import { translator, type Translate } from "@/lib/domain/locale-text";
import type { MemberLanguage } from "@/lib/domain/member-dates";
import en from "../../public/locales/en/common.json";
import af from "../../public/locales/af/common.json";

const LOCALES: Record<MemberLanguage, unknown> = { en, af };

/** Any key in her language, falling back to English. */
export function memberTranslator(lang: MemberLanguage): Translate {
  return translator(LOCALES[lang], en);
}

/** The `member` subtree in her language with English filling any gap: what client parts receive. */
export function memberStrings(lang: MemberLanguage): Record<string, unknown> {
  const merge = (base: unknown, over: unknown): unknown => {
    if (!base || typeof base !== "object") return typeof over === "string" ? over : base;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(base as Record<string, unknown>)) {
      out[k] = merge(v, over && typeof over === "object" ? (over as Record<string, unknown>)[k] : undefined);
    }
    return out;
  };
  return merge((en as { member: unknown }).member, (LOCALES[lang] as { member?: unknown }).member) as Record<string, unknown>;
}

/** The menu and tab labels, in her language. */
export function navLabels(t: Translate) {
  return {
    label: t("member.nav.label"),
    home: t("member.nav.home"),
    blanket: t("member.nav.blanket"),
    diary: t("member.nav.diary"),
    learn: t("member.nav.learn"),
    me: t("member.nav.me"),
    myBlankets: t("member.nav.myBlankets"),
    menopause101: t("member.nav.menopause101"),
    help: t("member.nav.help"),
  };
}

/** The doctor onboarding page's strings (Stage 7c, English only like the doctor pages): `doctorSide.onboarding`. */
export function doctorOnboardingStrings(): Record<string, unknown> {
  return (en as { doctorSide: { onboarding: Record<string, unknown> } }).doctorSide.onboarding;
}
