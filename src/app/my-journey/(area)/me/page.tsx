import Link from "next/link";
import LanguageSwitch from "@/components/member/LanguageSwitch";
import { M_LINK, M_OUTLINE, M_TITLE, MemberShell, PhoneTop } from "@/components/member/kit";
import { MemberText } from "@/components/member/MemberText";
import { dayMonth } from "@/lib/domain/member-dates";
import { securityNotice } from "@/lib/domain/signin";
import { addSigninApp, turnOffSigninApp } from "@/server/actions/security";
import { meScreen, requireMember } from "@/server/member";
import { memberStrings, memberTranslator, navLabels } from "@/server/member-text";

export const dynamic = "force-dynamic";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[#F6E3D1] py-3 text-[13px] lg:text-[15px]">
      <span className="font-bold text-brown">{label}</span>
      <div className="text-right text-brown-deep">{children}</div>
    </div>
  );
}

/** TP64b, Me. Never her full name. */
export default async function MePage({ searchParams }: { searchParams: { manage?: string; security?: string } }) {
  const m = await requireMember("/my-journey/me");
  const t = memberTranslator(m.lang);
  const me = await meScreen(m);
  const notice = securityNotice(searchParams.security);

  // Help: only the parts that exist (the WhatsApp line only when WHATSAPP_NUMBER is set).
  const help = [me.whatsApp ? t("member.me.helpWhatsApp") : null, t("member.me.helpMedicalAid"), t("member.me.helpPartner")]
    .filter(Boolean)
    .join(", ");
  const choices = me.privacyCount === 1 ? t("member.me.choicesOne") : t("member.me.choices", { count: me.privacyCount });

  return (
    <MemberShell current="me" nav={navLabels(t)} lang={m.lang}>
      <PhoneTop />
      <MemberText strings={memberStrings(m.lang)}>
        <div className="flex flex-col gap-3 px-5 pt-4 lg:max-w-[640px] lg:p-0">
          <h1 className={M_TITLE}>{t("member.me.title")}</h1>
          <div>
            {me.email && <Row label={t("member.me.email")}>{me.email}</Row>}
            {me.price && <Row label={t("member.me.membership")}>{t("member.me.perMonth", { price: me.price })}</Row>}
            {me.nextPayment && <Row label={t("member.me.nextPayment")}>{dayMonth(me.nextPayment, m.lang)}</Row>}
            {me.doctor && (
              <Row label={t("member.me.myDoctor")}>{me.doctor.kind === "doctor" ? me.doctor.name : t("member.me.beingMatched")}</Row>
            )}
            <Row label={t("member.me.help")}>
              <Link href="/help/hermi" className={M_LINK}>
                {help}
              </Link>
            </Row>
            <Row label={t("member.me.language")}>
              <LanguageSwitch current={m.lang} />
            </Row>
            {me.security && (
              <Row label={t("member.me.security")}>
                {me.security === "add" ? (
                  <form action={addSigninApp}>
                    <button type="submit" className={`${M_LINK} text-right`}>
                      {t("member.me.securityAdd")}
                    </button>
                  </form>
                ) : (
                  <>
                    <p>{t("member.me.securityOn")}</p>
                    {me.security === "turnOff" && (
                      <form action={turnOffSigninApp}>
                        <button type="submit" className={M_LINK}>
                          {t("member.me.securityTurnOff")}
                        </button>
                      </form>
                    )}
                  </>
                )}
                {notice && (
                  <p role={notice === "error" || notice === "signInAgain" ? "alert" : "status"} className="mt-1 text-[13px] text-terra">
                    {t(`member.me.securityNotice.${notice}`)}
                  </p>
                )}
              </Row>
            )}
            <Row label={t("member.me.privacy")}>
              <Link href="/my-journey/privacy" className={M_LINK}>
                {choices}
              </Link>
            </Row>
            <div className="border-b border-[#F6E3D1] py-3 text-[13px] lg:text-[15px]">
              <a href="/api/membership/manage" className={M_LINK}>
                {t("member.me.manage")}
              </a>
              {searchParams.manage === "error" && (
                <p role="alert" className="mt-1 text-[13px] text-terra">
                  {t("member.me.manageError")}
                </p>
              )}
            </div>
          </div>
          <a href="/auth/logout" className={`${M_OUTLINE} mt-3`}>
            {t("member.me.signOut")}
          </a>
        </div>
      </MemberText>
    </MemberShell>
  );
}
