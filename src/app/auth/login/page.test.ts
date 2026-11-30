import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { path });
  },
}));

import LoginPage from "./page";

function target(searchParams: { next?: string }): string {
  try {
    LoginPage({ searchParams });
  } catch (error) {
    return (error as { path: string }).path;
  }
  throw new Error("no redirect");
}

afterEach(() => vi.unstubAllEnvs());

describe("/auth/login", () => {
  it("uses the hosted UI only when NATIVE_SIGNIN_ENABLED is false", () => {
    vi.stubEnv("NATIVE_SIGNIN_ENABLED", "false");
    expect(target({ next: "/admin" })).toBe("/auth/sso/login?next=%2Fadmin");
    expect(target({})).toBe("/auth/sso/login");
  });

  it.each(["true", "", "1"])("opens Mandi's own sign-in page for members and staff (flag %j)", (flag) => {
    vi.stubEnv("NATIVE_SIGNIN_ENABLED", flag);
    expect(target({ next: "/admin" })).toBe("/signin?next=%2Fadmin");
    expect(target({})).toBe("/signin");
  });

  it("opens Mandi's own sign-in page when the setting is not there at all", () => {
    delete process.env.NATIVE_SIGNIN_ENABLED;
    expect(target({})).toBe("/signin");
  });
});
