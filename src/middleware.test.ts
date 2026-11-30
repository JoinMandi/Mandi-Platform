import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { NOT_FOUND_PATH } from "@/lib/domain/site";
import { FIRST_TOUCH_COOKIE } from "@/lib/cookies";
import { middleware } from "./middleware";

const ORIGINAL = process.env.MANDI_SITE;

function setSite(value: string | undefined) {
  if (value === undefined) delete process.env.MANDI_SITE;
  else process.env.MANDI_SITE = value;
}

afterEach(() => setSite(ORIGINAL));

function get(url: string) {
  return middleware(new NextRequest(new URL(url), { headers: { host: new URL(url).host } }));
}

/** The path a rewrite serves, or null when the request is not rewritten. */
function rewrittenTo(res: Response): string | null {
  const to = res.headers.get("x-middleware-rewrite");
  return to ? new URL(to).pathname : null;
}

function isNotFound(res: Response): boolean {
  return rewrittenTo(res) === NOT_FOUND_PATH;
}

describe.each([
  ["public", "public"],
  ["unset", undefined],
  ["empty", ""],
  ["a typo", "ap"],
])("MANDI_SITE %s behaves as the public site", (_label, value) => {
  it.each([
    ["/", "/site"],
    ["/about", "/site/about"],
    ["/doctors", "/site/doctors"],
    ["/privacy", "/site/privacy"],
  ])("allows %s, served from %s", (path, page) => {
    setSite(value);
    const res = get(`https://joinmandi.com${path}`);
    expect(res.headers.get("location")).toBeNull();
    expect(rewrittenTo(res)).toBe(page);
  });

  it.each(["/questionnaire", "/join/pay", "/admin", "/consent", "/language", "/my-journey", "/api/health", "/site/about"])(
    "404s %s",
    (path) => {
      setSite(value);
      const res = get(`https://joinmandi.com${path}`);
      expect(res.headers.get("location")).toBeNull();
      expect(isNotFound(res)).toBe(true);
    },
  );

  it("404s /admin instead of sending her to sign in", () => {
    setSite(value);
    expect(get("https://joinmandi.com/admin/users").headers.get("location")).toBeNull();
  });

  it("lets static assets through untouched", () => {
    setSite(value);
    const res = get("https://joinmandi.com/brand/mandi-v4-logo.png");
    expect(rewrittenTo(res)).toBeNull();
    expect(res.headers.get("location")).toBeNull();
  });
});

describe("MANDI_SITE=app", () => {
  it.each(["/", "/welcome", "/language", "/consent", "/questionnaire", "/join/pay", "/privacy"])(
    "serves %s as it is",
    (path) => {
      setSite("app");
      const res = get(`https://staging.joinmandi.co.za${path}`);
      expect(res.headers.get("location")).toBeNull();
      expect(rewrittenTo(res)).toBeNull();
    },
  );

  it("no longer redirects / or /consent anywhere", () => {
    setSite("app");
    expect(get("https://staging.joinmandi.co.za/").headers.get("location")).toBeNull();
    expect(get("https://staging.joinmandi.co.za/consent?lang=zu").headers.get("location")).toBeNull();
  });

  it.each(["/site", "/site/about", "/site/doctors", "/site/privacy"])("404s the public page %s", (path) => {
    setSite("app");
    expect(isNotFound(get(`https://staging.joinmandi.co.za${path}`))).toBe(true);
  });

  it("still sends signed-out visitors from /admin to sign in", () => {
    setSite("app");
    const to = new URL(get("https://staging.joinmandi.co.za/admin/checks").headers.get("location")!);
    expect(to.pathname).toBe("/auth/login");
    expect(to.searchParams.get("next")).toBe("/admin/checks");
  });

  it("does not bounce /auth/login back to next when the session cookie is expired", () => {
    setSite("app");
    // An expired or OAuth-state-only sealed cookie: present, but no valid user.
    const req = new NextRequest(new URL("https://staging.joinmandi.co.za/auth/login?next=/admin"), {
      headers: { host: "staging.joinmandi.co.za", cookie: "mandi_session=expired-sealed-value" },
    });
    const res = middleware(req);
    expect(res.headers.get("location")).toBeNull();
    expect(rewrittenTo(res)).toBeNull();
  });

  it("does not take an asset request as her first landing", () => {
    setSite("app");
    const res = get("https://staging.joinmandi.co.za/brand/mandi-v4-logo.png");
    expect(res.cookies.get(FIRST_TOUCH_COOKIE)).toBeUndefined();
  });
});

describe.each(["app", "public"])("campaign paths (MANDI_SITE=%s)", (mode) => {
  it.each(["/kyknet", "/fb", "/rooirose", "/share", "/KykNet/"])("sends %s to /, keeping the query", (path) => {
    setSite(mode);
    const res = get(`https://staging.joinmandi.co.za${path}?utm_source=tv`);
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/");
    expect(to.search).toBe("?utm_source=tv");
  });

  it("remembers the campaign as her first touch", () => {
    setSite(mode);
    const res = get("https://staging.joinmandi.co.za/kyknet");
    expect(res.cookies.get(FIRST_TOUCH_COOKIE)?.value).toContain("/kyknet|");
  });
});
