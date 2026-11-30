/**
 * Coming back to the questionnaire. Pure: the caller reads the device and
 * the server and passes what it found.
 */
import { isAnsweredFor } from "./answers";
import { questions } from "./questions";

export type Answers = Record<string, unknown>;

/**
 * Her answers on return. The server copy only fills gaps: anything she
 * answered on this device wins, including answers the server hasn't stored
 * yet (still in `mandi-unsynced-answers`) or stored in an older form.
 */
export function mergeResumeAnswers(server: Answers | null | undefined, device: Answers | null | undefined): Answers {
  return { ...(server ?? {}), ...(device ?? {}) };
}

/** True when there is at least one saved answer to come back to. */
export function hasSavedAnswers(answers: Answers | null | undefined): boolean {
  return !!answers && Object.keys(answers).length > 0;
}

/**
 * Where "Let's start" on the arrive screen goes. Once she has given C1 on
 * this device and has answers saved (here, or a run on the server), she goes
 * straight to /questionnaire, which opens on TP15 "Welcome back"; otherwise
 * to /consent.
 */
export function startHref(state: { hasC1: boolean; hasDeviceAnswers: boolean; hasServerRun: boolean }): "/questionnaire" | "/consent" {
  return state.hasC1 && (state.hasDeviceAnswers || state.hasServerRun) ? "/questionnaire" : "/consent";
}

/**
 * Where she picks up: the index, among the questions she is shown, of the
 * first one without an answer in the merged answers (the last question when
 * all are answered). Never the device's saved index, which at a section break
 * still points at the finished section's last question.
 */
export function resumeIndex(answers: Answers): number {
  const byId = answers as Record<number, unknown>;
  const visible = questions.filter((q) => !q.skipCondition || !q.skipCondition(byId));
  const first = visible.findIndex((q) => !isAnsweredFor(q, byId[q.id]));
  return first < 0 ? Math.max(0, visible.length - 1) : first;
}
