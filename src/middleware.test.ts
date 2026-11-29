import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

function get(url: string) {
  return middleware(new NextRequest(new URL(url), { headers: { host: new URL(url).host } }));
}

describe("middleware redirects", () => {
  it("sends /consent to /v4/consent, keeping the query string", () => {
    const res = get("https://joinmandi.com/consent?utm_source=resources&lang=zu");
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/v4/consent");
    expect(to.search).toBe("?utm_source=resources&lang=zu");
  });

  it("sends a bare /consent there too", () => {
    const bare = new URL(get("https://joinmandi.com/consent").headers.get("location")!);
    expect(bare.pathname).toBe("/v4/consent");
    expect(bare.search).toBe("");
  });

  it("leaves /v4/consent and other paths alone", () => {
    expect(get("https://joinmandi.com/v4/consent").headers.get("location")).toBeNull();
    expect(get("https://joinmandi.com/consent-form").headers.get("location")).toBeNull();
  });

  it("sends campaign paths to /v4", () => {
    const to = new URL(get("https://joinmandi.com/kyknet?utm_source=tv").headers.get("location")!);
    expect(to.pathname).toBe("/v4");
    expect(to.search).toBe("?utm_source=tv");
  });
});
