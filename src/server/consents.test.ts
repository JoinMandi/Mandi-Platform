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
        const proof = consentWordingProof(code as "C1", lang);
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

  it("refuses a code without registered wording and writes nothing", async () => {
    const { db, calls } = fakeDb();
    await expect(writeConsent(db, { code: "C4", language: "en" })).rejects.toThrow(
      /no registered wording/,
    );
    expect(calls).toHaveLength(0);
  });
});
