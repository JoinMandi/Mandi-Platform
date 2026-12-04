import { describe, expect, it } from "vitest";
import { LESSONS, canMarkDone, lessonFromHash, lessonProgress, lessonState, type Lesson } from "./lessons";

describe("Menopause 101 (TP26)", () => {
  it("has six lessons, lesson 1 first", () => {
    expect(LESSONS).toHaveLength(6);
    expect(LESSONS[0]).toMatchObject({ id: "lesson-1", titleKey: "member.learn.lessons.l1" });
  });

  it("can't mark a lesson with no video done", () => {
    expect(LESSONS.every((l) => !canMarkDone(l))).toBe(true);
    expect(canMarkDone({ ...LESSONS[0], videoUrl: "https://example.test/l1.mp4" })).toBe(true);
  });

  it("starts on lesson 1 and moves on as lessons are done", () => {
    expect(lessonProgress([]).current.id).toBe("lesson-1");
    const p = lessonProgress(["lesson-1", "lesson-2", "not-a-lesson"]);
    expect(p.done).toBe(2);
    expect(p.current.id).toBe("lesson-3");
    expect(lessonState(LESSONS[0], p)).toBe("done");
    expect(lessonState(LESSONS[2], p)).toBe("current");
    expect(lessonState(LESSONS[5], p)).toBe("later");
  });

  it("stays on the last lesson once all are done", () => {
    const all = LESSONS.map((l) => l.id);
    expect(lessonProgress(all)).toMatchObject({ done: 6, current: { id: "lesson-6" } });
  });

  it("opens the lesson named in the link (#lesson-1 after joining)", () => {
    expect(lessonFromHash("#lesson-1")?.n).toBe(1);
    expect(lessonFromHash("#nope")).toBeNull();
  });

  it("takes another content list", () => {
    const list: Lesson[] = [{ id: "a", n: 1, titleKey: "x", minutes: 5, videoUrl: "https://example.test/a.mp4" }];
    expect(lessonProgress([], list).current.id).toBe("a");
  });
});
