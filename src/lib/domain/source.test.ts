import { describe, expect, it } from "vitest";
import {
  campaignForPath,
  decodeFirstTouch,
  encodeFirstTouch,
  firstTouch,
  sourceForPath,
} from "./source";

describe("landing source", () => {
  it.each([
    ["/kyknet", "kyknet"],
    ["/fb", "fb"],
    ["/rooirose", "rooirose"],
    ["/share", "share"],
    ["/KykNet/", "kyknet"],
  ])("maps %s to %s", (path, source) => {
    expect(campaignForPath(path)).toBe(source);
    expect(sourceForPath(path)).toBe(source);
  });

  it("treats any other path as direct", () => {
    expect(campaignForPath("/welcome")).toBeNull();
    expect(sourceForPath("/welcome")).toBe("direct");
    expect(sourceForPath("/")).toBe("direct");
    expect(sourceForPath("/kyknet/extra")).toBe("direct");
    expect(sourceForPath("/constructor")).toBe("direct");
  });

  it("round-trips through the cookie value", () => {
    const touch = firstTouch("/kyknet", "staging.joinmandi.com");
    expect(touch).toEqual({ source: "kyknet", path: "/kyknet", host: "staging.joinmandi.com" });
    expect(decodeFirstTouch(encodeFirstTouch(touch!))).toEqual(touch);
    expect(decodeFirstTouch(encodeURIComponent(encodeFirstTouch(touch!)))).toEqual(touch);
  });

  it("never keeps a query string", () => {
    expect(firstTouch("/fb?utm=x&answer=3", "joinmandi.com")?.path).toBe("/fb");
  });

  it("rejects junk", () => {
    expect(decodeFirstTouch(null)).toBeNull();
    expect(decodeFirstTouch("")).toBeNull();
    expect(decodeFirstTouch("nobar")).toBeNull();
    expect(decodeFirstTouch("/fb|evil host")).toBeNull();
    expect(decodeFirstTouch("fb|joinmandi.com")).toBeNull();
    expect(decodeFirstTouch("%E0%A4%A")).toBeNull();
  });
});
