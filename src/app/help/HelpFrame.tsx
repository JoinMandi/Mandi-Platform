import NavBar from "@/components/NavBar";
import { MemberShell } from "@/components/member/kit";
import { findMember } from "@/server/member";
import { memberTranslator, navLabels } from "@/server/member-text";

/**
 * Help for a signed-in member sits inside her member shell (phone tabs,
 * computer menu with Help selected), so Home is always one tap away.
 * Anyone else gets the page as it was: the public site's top bar when
 * `publicNav`, or the page's own chrome (Hermi).
 */
export async function HelpFrame({ publicNav, children }: { publicNav: boolean; children: React.ReactNode }) {
  const m = await findMember();
  if (m) {
    return (
      <MemberShell current="help" nav={navLabels(memberTranslator(m.lang))} lang={m.lang}>
        {children}
      </MemberShell>
    );
  }
  return (
    <>
      {publicNav && <NavBar />}
      {children}
    </>
  );
}
