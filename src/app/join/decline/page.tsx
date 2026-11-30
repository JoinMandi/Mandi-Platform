"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "react-i18next";
import { Actions, MAIN_BUTTON, Split } from "@/components/v4/kit";
import { DECLINE_OPTIONS, type DeclineReason } from "@/lib/domain/paywall";
import { declinePaywall } from "@/server/actions/paywall";

/**
 * TP28, "Not now" (board H). One of five reasons, or "Something else", or
 * Skip. Her journey records `declined` with the reason code only: what she
 * types under "Something else" is not sent or stored (it could hold her name
 * or her health), so it records `other`.
 */
export default function DeclinePage() {
  const router = useRouter();
  const { t } = useTranslation("common");
  const [reason, setReason] = useState<DeclineReason | null>(null);
  const [other, setOther] = useState("");
  const [pending, setPending] = useState(false);

  const chosen: DeclineReason | null = reason ?? (other.trim() ? "other" : null);

  const finish = async (withReason: DeclineReason | null) => {
    setPending(true);
    await declinePaywall(withReason).catch(() => {});
    router.push("/join/keep");
  };

  return (
    <Split title={t("join.decline.title")} line={t("join.decline.body")}>
      <div role="radiogroup" aria-label={t("join.decline.reasonsLabel")} className="grid gap-3">
        {DECLINE_OPTIONS.map((code) => {
          const isSelected = reason === code;
          return (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => {
                setReason(code);
                setOther("");
              }}
              className={`rounded-[18px] border-2 px-5 py-4 text-left text-base font-semibold text-brown transition-colors ${
                isSelected ? "border-coral bg-mandi-option" : "border-cream-deep bg-white hover:border-coral"
              }`}
            >
              {t(`join.decline.reason.${code}`)}
            </button>
          );
        })}
      </div>
      <div>
        <label htmlFor="decline-other" className="block text-sm font-bold text-brown">
          {t("join.decline.otherLabel")}
        </label>
        <input
          id="decline-other"
          type="text"
          maxLength={200}
          autoComplete="off"
          value={other}
          onChange={(event) => {
            setOther(event.target.value);
            if (event.target.value.trim()) setReason(null);
          }}
          className="mt-1 w-full rounded-[18px] border-2 border-cream-deep bg-white px-4 py-3 text-base text-brown focus:border-coral focus:outline-none"
        />
      </div>
      <Actions>
        <button type="button" disabled={pending || chosen === null} onClick={() => void finish(chosen)} className={MAIN_BUTTON}>
          {t("join.decline.send")}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => void finish(null)}
          className="py-2 text-center text-base font-bold text-terra-dark underline-offset-2 hover:underline disabled:opacity-50"
        >
          {t("join.decline.skip")}
        </button>
      </Actions>
    </Split>
  );
}
