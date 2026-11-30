import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import V4Landing from "./page";

// tsconfig keeps JSX as "preserve", so Vitest compiles page.tsx to React.createElement.
vi.stubGlobal("React", React);

const languagePill = (html: string) =>
  html.match(/<a[^>]*href="\/language"[^>]*>([^<]*)<\/a>/)?.[1];

describe("landing language pill", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("shows EN by default", () => {
    expect(languagePill(renderToStaticMarkup(createElement(V4Landing)))).toBe("EN ▾");
  });

  it("shows AF after switching to Afrikaans", async () => {
    await i18n.changeLanguage("af");
    expect(languagePill(renderToStaticMarkup(createElement(V4Landing)))).toBe("AF ▾");
  });
});
