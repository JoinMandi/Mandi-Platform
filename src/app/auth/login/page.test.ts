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
  it.each([undefined, "false", "1"])("uses the hosted UI when NATIVE_SIGNIN_ENABLED is %s", (flag) => {
    vi.stubEnv("NATIVE_SIGNIN_ENABLED", flag as string);
    expect(target({ next: "/admin" })).toBe("/auth/sso/login?next=%2Fadmin");
    expect(target({})).toBe("/auth/sso/login");
  });

  it("opens Mandi's own sign-in page when the flag is true", () => {
    vi.stubEnv("NATIVE_SIGNIN_ENABLED", "true");
    expect(target({ next: "/admin" })).toBe("/signin?next=%2Fadmin");
    expect(target({})).toBe("/signin");
  });
});
