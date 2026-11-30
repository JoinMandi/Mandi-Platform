import { afterEach, describe, expect, it, vi } from "vitest";
import { SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createSesMailer } from "./ses-mailer";
import { redactAddresses } from "./mailer";

const email = { to: "her@example.com", subject: "Hello there", text: "The body text" };

afterEach(() => vi.restoreAllMocks());

describe("SES mailer", () => {
  it("sends plain text from Mandi <hello@joinmandi.com>", async () => {
    const send = vi.fn(async (_cmd: unknown) => ({ MessageId: "m-1" }));
    const res = await createSesMailer(send as never).send(email);
    expect(res).toEqual({ ok: true, messageId: "m-1" });
    const cmd = send.mock.calls[0][0] as SendEmailCommand;
    expect(cmd).toBeInstanceOf(SendEmailCommand);
    expect(cmd.input.FromEmailAddress).toBe("Mandi <hello@joinmandi.com>");
    expect(cmd.input.Destination?.ToAddresses).toEqual(["her@example.com"]);
    expect(cmd.input.Content?.Simple?.Body?.Html).toBeUndefined();
    expect(cmd.input.Content?.Simple?.Body?.Text?.Data).toBe("The body text");
  });

  it("logs AWS's code and message on failure, never the address or content", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(
      new Error("Email address is not verified. The following identities failed the check in region AF-SOUTH-1: her@example.com"),
      { name: "MessageRejected" },
    );
    const send = vi.fn(async () => {
      throw err;
    });
    const res = await createSesMailer(send as never).send(email);
    expect(res).toEqual({ ok: false, code: "MessageRejected" });
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toContain("MessageRejected");
    expect(logged).toContain("Email address is not verified");
    expect(logged).not.toContain("her@example.com");
    expect(logged).not.toContain("Hello there");
    expect(logged).not.toContain("The body text");
  });
});

describe("redactAddresses", () => {
  it("replaces every address", () => {
    expect(redactAddresses("a b@c.co.za and <x.y@z.com>")).toBe("a [address] and <[address]>");
  });
});
