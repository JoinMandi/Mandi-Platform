"use client";

/**
 * The questionnaire's split screens from Evelien's Stage 1d boards: welcome
 * (TP12), resume (TP15) and the Q17 safety panel (TP16). Presentation only:
 * the questionnaire page owns state and passes in what each button does.
 */
import { useTranslation } from "react-i18next";
import Quilt from "@/components/ui/Quilt";
import { Actions, CREAM_CARD, MAIN_BUTTON, OUTLINE_BUTTON, Split } from "@/components/v4/kit";
import type { QuiltPatch } from "@/lib/domain/quilt";

/** Text that says "computer" on a computer (lg) and "phone" on a phone. */
function ByDevice({ computer, phone }: { computer: string; phone: string }) {
  return (
    <>
      <span className="hidden lg:inline">{computer}</span>
      <span className="lg:hidden">{phone}</span>
    </>
  );
}

function Point({ lead, children }: { lead: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 text-sm leading-relaxed text-brown-soft">
      <span aria-hidden className="mt-[7px] h-2.5 w-2.5 flex-shrink-0 rounded-full bg-mandi-button" />
      <span>
        <strong className="font-bold text-brown">{lead}</strong> {children}
      </span>
    </li>
  );
}

/** TP12. */
export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation("common");
  return (
    <Split
      phoneBand
      title={t("questionnaire.welcome.title")}
      line={t("questionnaire.welcome.sub")}
      titleClassName="lg:leading-[1.1]"
    >
      <p className="text-[15px] leading-relaxed text-brown-deep lg:text-base">{t("questionnaire.welcome.body")}</p>
      <ul className={`${CREAM_CARD} space-y-2.5 px-5 py-[18px]`}>
        <Point lead={t("questionnaire.welcome.point1")}>{t("questionnaire.welcome.point2")}</Point>
        <Point lead={t("questionnaire.welcome.point3")}>
          <ByDevice
            computer={t("questionnaire.layout.point2Computer")}
            phone={t("questionnaire.layout.point2Phone")}
          />
        </Point>
        <Point lead={t("questionnaire.welcome.point5")}>{t("questionnaire.welcome.point6")}</Point>
      </ul>
      <p className="text-[15px] leading-relaxed text-brown-deep">{t("questionnaire.welcome.point7")}</p>
      <Actions>
        <button type="button" onClick={onStart} className={MAIN_BUTTON}>
          {t("questionnaire.welcome.cta")}
        </button>
      </Actions>
    </Split>
  );
}

/** TP15. */
export function ResumeScreen({
  questionNumber,
  total,
  patches,
  answered,
  onContinue,
  onStartAgain,
}: {
  questionNumber: number;
  total: number;
  patches: QuiltPatch[];
  answered: number;
  onContinue: () => void;
  onStartAgain: () => void;
}) {
  const { t } = useTranslation("common");
  return (
    <Split title={t("questionnaire.layout.resumeTitle")} line={t("questionnaire.layout.resumeLine")}>
      <p className="text-base text-brown">
        {t("questionnaire.layout.resumeAt", { current: questionNumber, total })}
      </p>
      <div className={`${CREAM_CARD} flex items-center gap-5 px-5 py-[18px]`}>
        <Quilt patches={patches} answered={answered} patchPx={20} gapPx={4} pendingOutline />
        <p className="text-base font-bold text-brown">
          {t("questionnaire.layout.resumePatches", { count: answered })}
        </p>
      </div>
      <p className="text-sm leading-relaxed text-brown-soft">
        <ByDevice
          computer={t("questionnaire.layout.resumeKeptComputer")}
          phone={t("questionnaire.layout.resumeKeptPhone")}
        />
      </p>
      <Actions>
        <button type="button" onClick={onContinue} className={MAIN_BUTTON}>
          {t("questionnaire.layout.resumeCarryOn")}
        </button>
        <button type="button" onClick={onStartAgain} className={OUTLINE_BUTTON}>
          {t("questionnaire.layout.resumeStartAgain")}
        </button>
      </Actions>
    </Split>
  );
}

/**
 * TP16, after Q17 answered 3. The wording (SADAG, 0800 567 567, 112) is
 * frozen: only the layout here may change.
 */
export function SafetyScreen({ onCarryOn }: { onCarryOn: () => void }) {
  const { t } = useTranslation("common");
  return (
    <Split title={t("questionnaire.safety.title")} line={t("questionnaire.safety.body")}>
      <div className="rounded-[24px] bg-mandi-dark px-7 py-[26px] text-cream">
        <p className="text-lg font-bold leading-snug">{t("questionnaire.safety.sadagLabel")}</p>
        <p className="mt-1 text-sm leading-relaxed">{t("questionnaire.safety.sadagNote")}</p>
        <a href="tel:0800567567" className={`${MAIN_BUTTON} mt-5 w-full text-lg lg:w-auto`}>
          0800 567 567
        </a>
      </div>
      <p className="text-sm font-semibold leading-relaxed text-brown">{t("questionnaire.safety.emergency")}</p>
      <p className="text-sm leading-relaxed text-brown-soft">{t("questionnaire.safety.note")}</p>
      <Actions>
        <button type="button" onClick={onCarryOn} className={OUTLINE_BUTTON}>
          {t("questionnaire.safety.cta")}
        </button>
      </Actions>
    </Split>
  );
}
