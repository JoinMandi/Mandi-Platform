import { describe, expect, it } from "vitest";
import { CONSENT_WORDING, type ConsentCode } from "@/lib/domain/consent";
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
  // After the paywall: English and Afrikaans only, so isiZulu and isiXhosa read the English.
  "C2-2026-11-30": {
    en: "f239b650092b7620084961fe2316953ca0e8eb3cb2a1b84ac81dc6a7de357dde",
    zu: "f239b650092b7620084961fe2316953ca0e8eb3cb2a1b84ac81dc6a7de357dde",
    xh: "f239b650092b7620084961fe2316953ca0e8eb3cb2a1b84ac81dc6a7de357dde",
    af: "f5c3efceff6b7c307b0b2038a4baaaff9a0efb9cf6b5a4a08d7966750e6186b2",
  },
  "C3-2026-11-30": {
    en: "d4d1b8f538d7be9fa8d465db6589fe7f1644e9fe6870b6b5741b9740b44cbe9c",
    zu: "d4d1b8f538d7be9fa8d465db6589fe7f1644e9fe6870b6b5741b9740b44cbe9c",
    xh: "d4d1b8f538d7be9fa8d465db6589fe7f1644e9fe6870b6b5741b9740b44cbe9c",
    af: "76666e8280ed47d42b2ab783efe266bb1d851edfdba3482b3d9482195f91e9e0",
  },
  // DRAFT until the legal adviser signs off (D03, D09, D16); then frozen.
  "C4-2026-12-04-draft": {
    en: "cd5e01f84f58724eda1baa4de43edf647485a42d569e266c5e541c2d24ef3036",
    zu: "cd5e01f84f58724eda1baa4de43edf647485a42d569e266c5e541c2d24ef3036",
    xh: "cd5e01f84f58724eda1baa4de43edf647485a42d569e266c5e541c2d24ef3036",
    af: "d9f8f95c09da37465a5f6a392b6a1e583c920e45d902a3cc47e16d5e9771bcc6",
  },
  "C5-2026-11-30": {
    en: "be00edec5682aac6c4333bea9afac7670804904fa7efe685ecd74b3261e28945",
    zu: "be00edec5682aac6c4333bea9afac7670804904fa7efe685ecd74b3261e28945",
    xh: "be00edec5682aac6c4333bea9afac7670804904fa7efe685ecd74b3261e28945",
    af: "738d1de56e9fb66bea5e01ea5a904beaa071c628abd59a338dcef5007d3ec9a0",
  },
  "C6-2026-11-30c": {
    en: "08d12a4754ac59e7d947ace5554a65424d86d47891612bcbef8eac028c8415ea",
    zu: "fd7b48f6b6419a0a7bafa0d75159cd6187f1ab16ae61634d6384dfe28e76f077",
    xh: "ad2c85dc59170cf046fbb5729e24b2511aff2d06c97dabfcded7d7d8bc0b5001",
    af: "931301a69dba2423fbc5cf29d0e1d6f286c84a96d0a3ea694ca6587bf02e4668",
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
        const proof = consentWordingProof(code as ConsentCode, lang);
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
    expect(version).toBe("C6-2026-11-30c");
    expect(hash).toBe(PINNED["C6-2026-11-30c"].zu);
    expect(lang).toBe("zu");
  });

  it("C6's wording is the email form she ticked: both ticks are in it", () => {
    const keys = CONSENT_WORDING.C6!.keys;
    expect(keys).toContain("roadmap.emailForm.tickResearch");
    expect(keys).toContain("roadmap.emailForm.tickHear");
  });

  it("refuses a code without registered wording and writes nothing", async () => {
    const { db, calls } = fakeDb();
    await expect(writeConsent(db, { code: "C9" as ConsentCode, language: "en" })).rejects.toThrow(
      /no registered wording/,
    );
    expect(calls).toHaveLength(0);
  });

  it("writes C5 with the channels she ticked, once each", async () => {
    const { db, calls } = fakeDb();
    await writeConsent(db, { code: "C5", language: "en", userId: "u-1", channels: ["email", "whatsapp", "email"] });
    expect(calls[0].values[3]).toBe("C5-2026-11-30");
    expect(calls[0].values[9]).toEqual(["email", "whatsapp"]);
  });

  it("keeps channels off every other code", async () => {
    const { db, calls } = fakeDb();
    await writeConsent(db, { code: "C2", language: "af", userId: "u-1" });
    expect(calls[0].values[3]).toBe("C2-2026-11-30");
    expect(calls[0].values[9]).toBeNull();
    await expect(writeConsent(db, { code: "C3", language: "en", channels: ["email"] })).rejects.toThrow(/no channels/);
  });
});
