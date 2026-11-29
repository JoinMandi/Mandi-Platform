import { describe, expect, it } from "vitest";
import { signRequest } from "./aws-sigv4";

// AWS's published SigV4 test suite (get-vanilla, post-vanilla, get-vanilla-query-order-key).
const credentials = {
  accessKeyId: "AKIDEXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
};
const date = new Date("2015-08-30T12:36:00Z");
const base = { region: "us-east-1", service: "service", credentials, date };

function signature(headers: Record<string, string>): string {
  return headers.authorization.split("Signature=")[1];
}

describe("signRequest", () => {
  it("matches get-vanilla", () => {
    const h = signRequest({ ...base, method: "GET", url: "https://example.amazonaws.com/" });
    expect(h.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, " +
        "SignedHeaders=host;x-amz-date, " +
        "Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31",
    );
    expect(h["x-amz-date"]).toBe("20150830T123600Z");
    expect(h.host).toBeUndefined();
  });

  it("matches post-vanilla", () => {
    const h = signRequest({ ...base, method: "POST", url: "https://example.amazonaws.com/" });
    expect(signature(h)).toBe("5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b");
  });

  it("sorts query parameters (get-vanilla-query-order-key)", () => {
    const h = signRequest({
      ...base,
      method: "GET",
      url: "https://example.amazonaws.com/?Param2=value2&Param1=value1",
    });
    expect(signature(h)).toBe("b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500");
  });

  it("signs the session token when there is one", () => {
    const h = signRequest({
      ...base,
      credentials: { ...credentials, sessionToken: "tok" },
      method: "POST",
      url: "https://email.af-south-1.amazonaws.com/v2/email/outbound-emails",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(h["x-amz-security-token"]).toBe("tok");
    expect(h.authorization).toContain("SignedHeaders=content-type;host;x-amz-date;x-amz-security-token");
  });
});
