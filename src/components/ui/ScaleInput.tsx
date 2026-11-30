"use client";

import { useTranslation } from "react-i18next";
import { OptionRow } from "@/components/questionnaire/Options";

interface ScaleInputProps {
  value: number | null;
  onChange: (value: number) => void;
  allowNotApplicable?: boolean;
  notApplicableValue?: string | number;
  notApplicableSelected?: boolean;
  onNotApplicable?: () => void;
}

const SCALE_VALUES = [0, 1, 2, 3] as const;

/** The four answers stacked full width (TP13, Stage 1d boards). */
export default function ScaleInput({
  value,
  onChange,
  allowNotApplicable = false,
  notApplicableSelected = false,
  onNotApplicable,
}: ScaleInputProps) {
  const { t } = useTranslation("common");

  return (
    <div className="flex flex-col gap-3">
      {SCALE_VALUES.map((v) => (
        <OptionRow key={v} selected={value === v && !notApplicableSelected} onClick={() => onChange(v)}>
          {t(`questionnaire.scale.${v}`)}
        </OptionRow>
      ))}
      {allowNotApplicable && onNotApplicable && (
        <OptionRow selected={notApplicableSelected} onClick={onNotApplicable}>
          {t("questionnaire.notApplicable")}
        </OptionRow>
      )}
    </div>
  );
}
