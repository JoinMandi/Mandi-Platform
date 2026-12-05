"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useMemberT } from "@/components/member/MemberText";
import { withdrawConsent } from "@/server/actions/member";

/**
 * TP63: "Withdraw" asks once to confirm, then writes a withdrawn row.
 * Check-in contact (C5) has "Change": stop check-ins (a withdrawn row), or
 * change how we reach her on the follow-up screen.
 */
export default function ConsentAction({ code, name, kind }: { code: string; name: string; kind: "withdraw" | "change" }) {
  const t = useMemberT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const confirm = () =>
    start(async () => {
      setFailed(false);
      const result = await withdrawConsent(code);
      if (!result.ok) {
        setFailed(true);
        return;
      }
      setOpen(false);
      router.refresh();
    });

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-[13px] font-semibold text-terra hover:text-[#8A2F15]">
        {kind === "change" ? t("privacy.change") : t("privacy.withdraw")}
      </button>
    );
  }

  const extra = code === "C3" ? t("privacy.confirmC3") : code === "C5" ? t("privacy.confirmC5") : null;
  return (
    <div role="dialog" aria-label={t("privacy.confirm", { name })} className="mt-2 w-full rounded-[14px] bg-cream-soft p-3 text-[13px] text-brown">
      <p className="font-bold">{t("privacy.confirm", { name })}</p>
      {extra && <p className="mt-1 text-brown-deep">{extra}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={confirm}
          disabled={pending}
          className="rounded-full bg-mandi-button px-4 py-2 text-[13px] font-bold text-brown disabled:opacity-60"
        >
          {kind === "change" ? t("privacy.stopC5") : t("privacy.confirmYes")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="font-semibold text-brown-soft">
          {t("privacy.confirmNo")}
        </button>
        {kind === "change" && (
          <Link href="/join/follow-up?from=my-mandi" className="font-semibold text-terra hover:text-[#8A2F15]">
            {t("privacy.changeC5")}
          </Link>
        )}
      </div>
      {failed && (
        <p role="alert" className="mt-2 font-semibold text-terra">
          {t("privacy.error")}
        </p>
      )}
    </div>
  );
}
