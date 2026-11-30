import { describe, expect, it } from "vitest";
import { CONSENT_WORDING } from "@/lib/domain/consent";
import type { Db } from "@/server/db/pool";
import { consentWordingProof, writeConsent } from "./consents";

/**
 * Pinned wording hashes per consent version. If one of these fails you have
 * changed consent copy in public/locales: bump the code's `version` in
 * src/lib/domain/consent.ts and pin the new hashes under the new version.
 */
const PINNED: Record<string, Record<string, string>> = {
  "C1-2026-12-14": {
    en: "bd5b74a407c9d7e4cf79fc10ffd9e25cab325e647946d42943444ecf9afa1710",
    zu: "0f6469647fb2775f600204770a5f8c91cbba3a5f74b0b8b992531dc4b905c0b1",
    xh: "4eeebf7465a92dab2fadb163a5f31bc65868bc15b91afc7c9552deb501a9d14a",
    af: "4490a127783ff14d43c672a32e3fdadafb52dc42ecd6ebd71f2afa59d7572f68",
  },
  "C6-2026-11-30b": {
    en: "42aa544ad760d46bcbe75db693513e9b196b933ffae92c52835e3d6ff6e03b0d",
    zu: "b1134f9232b990d739ba5e480d1f9bc37a58a92670165bf101a119fe2a9cbbb0",
    xh: "94f66779f7de3c80ce1d07c2d9e1366c44c664cb8334399293a9553cbb5d16c1",
    af: "5b240c948c3a5ce3da353adf014e3c64cb1a879788f8393ec4821b273f809a7f",
  },
};

function fakeDb() {
  const calls: { text: string; values: unknown[] }[] = [];
  const db: Db = {
    query: (async (text: string, values: unknown[] = []) => {
      calls.push({ text, values });
      return { rows: [], rowCount: 1, command: "INSERT", oid: 0, fields: [] };
    }) as Db["query"],
  };
  return { db, calls };
}

describe("consent wording proof", () => {
  it("matches the pinned hash for every language of every registered code", () => {
    for (const [code, wording] of Object.entries(CONSENT_WORDING)) {
      const pinned = PINNED[wording!.version];
      expect(pinned, `pin hashes for ${wording!.version}`).toBeDefined();
      for (const lang of ["en", "zu", "xh", "af"]) {
        const proof = consentWordingProof(code as "C1" | "C6", lang);
        expect(proof.hash, `${code} ${lang}`).toBe(pinned[lang]);
      }
    }
  });

  it("every C1 key exists in English", () => {
    const proof = consentWordingProof("C1", "en");
    expect(proof.version).toBe(CONSENT_WORDING.C1!.version);
    expect(proof.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes an unknown language as English", () => {
    expect(consentWordingProof("C1", "fr")).toEqual(consentWordingProof("C1", "en"));
  });
});

describe("writeConsent", () => {
  it("writes one row with the code, wording version, hash and language", async () => {
    const { db, calls } = fakeDb();
    const id = await writeConsent(db, { code: "C1", language: "af", visitorId: "v-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0].text).toMatch(/insert into care\.consent_records/);
    const [rowId, code, action, version, hash, lang, userId, runId, visitorId] = calls[0].values;
    expect(rowId).toBe(id);
    expect(code).toBe("C1");
    expect(action).toBe("granted");
    expect(version).toBe("C1-2026-12-14");
    expect(hash).toBe(PINNED["C1-2026-12-14"].af);
    expect(lang).toBe("af");
    expect(userId).toBeNull();
    expect(runId).toBeNull();
    expect(visitorId).toBe("v-1");
  });

  it("writes C6 with its own version and hash", async () => {
    const { db, calls } = fakeDb();
    await writeConsent(db, { code: "C6", language: "zu", visitorId: "v-1" });
    const [, code, , version, hash, lang] = calls[0].values;
    expect(code).toBe("C6");
    expect(version).toBe("C6-2026-11-30b");
    expect(hash).toBe(PINNED["C6-2026-11-30b"].zu);
    expect(lang).toBe("zu");
  });

  it("C6's wording is the email form she ticked: both ticks are in it", () => {
    const keys = CONSENT_WORDING.C6!.keys;
    expect(keys).toContain("roadmap.emailForm.tickResearch");
    expect(keys).toContain("roadmap.emailForm.tickHear");
  });

  it("refuses a code without registered wording and writes nothing", async () => {
    const { db, calls } = fakeDb();
    await expect(writeConsent(db, { code: "C4", language: "en" })).rejects.toThrow(
      /no registered wording/,
    );
    expect(calls).toHaveLength(0);
  });
});
