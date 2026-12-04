/**
 * Menopause 101 (Stage 8a, TP26): the content list. Pure, no I/O.
 *
 * Six lessons. Lesson 1 is "What is happening in your body"; the others are
 * placeholders until the content is decided (Newson or Dr Renscha). Titles
 * are locale keys. A lesson with no video shows "Coming soon" and cannot be
 * marked done. She has done a lesson when she plays it to the end.
 */

export interface Lesson {
  /** Stored in web.lesson_progress. Never renumber. */
  id: string;
  n: number;
  /** Locale key for the title. */
  titleKey: string;
  /** Length in minutes, shown as "6 min". Null until there is a video. */
  minutes: number | null;
  /** The video's URL, or null ("Coming soon"). Lesson 1's film is still being made. */
  videoUrl: string | null;
}

export const LESSONS: readonly Lesson[] = [
  { id: "lesson-1", n: 1, titleKey: "member.learn.lessons.l1", minutes: null, videoUrl: null },
  { id: "lesson-2", n: 2, titleKey: "member.learn.lessons.placeholder", minutes: null, videoUrl: null },
  { id: "lesson-3", n: 3, titleKey: "member.learn.lessons.placeholder", minutes: null, videoUrl: null },
  { id: "lesson-4", n: 4, titleKey: "member.learn.lessons.placeholder", minutes: null, videoUrl: null },
  { id: "lesson-5", n: 5, titleKey: "member.learn.lessons.placeholder", minutes: null, videoUrl: null },
  { id: "lesson-6", n: 6, titleKey: "member.learn.lessons.placeholder", minutes: null, videoUrl: null },
];

export const LESSON_COUNT = LESSONS.length;

export function findLesson(id: unknown, list: readonly Lesson[] = LESSONS): Lesson | null {
  return list.find((l) => l.id === id) ?? null;
}

/** Only a lesson with a video can be done. */
export function canMarkDone(lesson: Lesson): boolean {
  return lesson.videoUrl !== null;
}

/** "lesson-3" from "#lesson-3", or null. */
export function lessonFromHash(hash: string | null | undefined): Lesson | null {
  return findLesson((hash ?? "").replace(/^#/, ""));
}

export interface LessonProgress {
  done: number;
  /** The first lesson not yet done; the last one when all are done. */
  current: Lesson;
  doneIds: ReadonlySet<string>;
}

export function lessonProgress(doneIds: Iterable<string>, list: readonly Lesson[] = LESSONS): LessonProgress {
  const done = new Set(Array.from(doneIds).filter((id) => findLesson(id, list)));
  const current = list.find((l) => !done.has(l.id)) ?? list[list.length - 1];
  return { done: done.size, current, doneIds: done };
}

/** How a lesson row is drawn: done (tick), current (ringed) or later. */
export function lessonState(lesson: Lesson, progress: LessonProgress): "done" | "current" | "later" {
  if (progress.doneIds.has(lesson.id)) return "done";
  return lesson.id === progress.current.id ? "current" : "later";
}
