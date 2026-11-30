import { describe, expect, it } from "vitest";
import { isFilePath, languageForHost, routeFor, siteMode } from "./site";

describe("siteMode", () => {
  it("is app only when MANDI_SITE says app", () => {
    expect(siteMode("app")).toBe("app");
    expect(siteMode(" APP ")).toBe("app");
  });

  it("is public for public, unset, empty or anything unexpected", () => {
    for (const value of ["public", undefined, null, "", "staging", "apps", "true"]) {
      expect(siteMode(value)).toBe("public");
    }
  });
});

describe("routeFor public", () => {
  it.each([
    ["/", "/site"],
    ["/about", "/site/about"],
    ["/about/", "/site/about"],
    ["/doctors", "/site/doctors"],
    ["/privacy", "/site/privacy"],
  ])("serves %s from %s", (path, to) => {
    expect(routeFor("public", path)).toEqual({ kind: "rewrite", to });
  });

  it.each([
    "/questionnaire",
    "/join/pay",
    "/admin",
    "/admin/checks",
    "/consent",
    "/language",
    "/welcome",
    "/roadmap",
    "/my-journey",
    "/api/health",
    "/api/auth/me",
    "/auth/login",
    "/site",
    "/site/about",
    "/About",
    "/media/photo.jpg",
    "/admin/users/abc.png",
    "/locales/en/common.json",
  ])("404s %s", (path) => {
    expect(routeFor("public", path)).toEqual({ kind: "notFound" });
  });

  it.each([
    "/_next/static/chunks/main.js",
    "/_next/image",
    "/brand/mandi-v4-logo.png",
    "/fonts/Carmos.subset.woff2",
    "/videos/mandi-for-doctors-en.mp4",
    "/team/busi.jpg",
    "/icon.png",
    "/favicon.ico",
    "/Mandi_Logo.svg",
  ])("lets the static asset %s through", (path) => {
    expect(routeFor("public", path)).toEqual({ kind: "next" });
  });
});

describe("routeFor app", () => {
  it.each(["/", "/language", "/consent", "/welcome", "/questionnaire", "/join/pay", "/admin", "/privacy"])(
    "serves %s as it is",
    (path) => {
      expect(routeFor("app", path)).toEqual({ kind: "next" });
    },
  );

  it.each(["/site", "/site/", "/site/about", "/site/doctors", "/site/privacy"])("404s %s", (path) => {
    expect(routeFor("app", path)).toEqual({ kind: "notFound" });
  });

  it("does not mistake /siteX for the public tree", () => {
    expect(routeFor("app", "/sitemap")).toEqual({ kind: "next" });
  });
});

describe("isFilePath", () => {
  it("spots files by a dot in the last segment", () => {
    expect(isFilePath("/brand/logo.png")).toBe(true);
    expect(isFilePath("/favicon.ico")).toBe(true);
    expect(isFilePath("/kyknet")).toBe(false);
    expect(isFilePath("/a.b/c")).toBe(false);
  });
});

describe("languageForHost", () => {
  it("asks in Afrikaans on praatmetmandi.co.za", () => {
    expect(languageForHost("praatmetmandi.co.za")).toBe("af");
    expect(languageForHost("www.praatmetmandi.co.za")).toBe("af");
    expect(languageForHost("PraatMetMandi.co.za:443")).toBe("af");
  });

  it("has no opinion anywhere else", () => {
    expect(languageForHost("staging.joinmandi.co.za")).toBeNull();
    expect(languageForHost("joinmandi.com")).toBeNull();
    expect(languageForHost("praatmetmandi.co.za.evil.example")).toBeNull();
    expect(languageForHost(null)).toBeNull();
  });
});
