import { afterEach, describe, expect, it, vi } from "vitest";
import { SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createSesMailer } from "./ses-mailer";
import { MAIL_FROM_ADDRESS, fromHeader, redactAddresses, replyToAddress } from "./mailer";

const email = { to: "her@example.com", subject: "Hello there", text: "The body text" };

afterEach(() => vi.restoreAllMocks());

describe("SES mailer", () => {
  it("sends plain text alone from Mandi <hello@joinmandi.com>", async () => {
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

  it("attaches files as base64 attachments, and none when there are none", async () => {
    const send = vi.fn(async (_cmd: unknown) => ({ MessageId: "m-3" }));
    const pdf = new Uint8Array([37, 80, 68, 70]);
    await createSesMailer(send as never).send({
      ...email,
      attachments: [{ filename: "My-Mandi-results.pdf", contentType: "application/pdf", content: pdf }],
    });
    const cmd = send.mock.calls[0][0] as SendEmailCommand;
    expect(cmd.input.Content?.Simple?.Attachments).toEqual([
      {
        FileName: "My-Mandi-results.pdf",
        ContentType: "application/pdf",
        ContentDisposition: "ATTACHMENT",
        ContentTransferEncoding: "BASE64",
        RawContent: pdf,
      },
    ]);
    await createSesMailer(send as never).send(email);
    expect((send.mock.calls[1][0] as SendEmailCommand).input.Content?.Simple?.Attachments).toBeUndefined();
  });

  it("sends HTML and text as Mandi, with Reply-To and headers", async () => {
    const send = vi.fn(async (_cmd: unknown) => ({ MessageId: "m-2" }));
    await createSesMailer(send as never).send({
      ...email,
      html: "<p>The body text</p>",
      fromName: "Mandi",
      replyTo: "hello@joinmandi.com",
      headers: [{ name: "List-Unsubscribe", value: "<https://staging.joinmandi.co.za/email-preferences>" }],
    });
    const cmd = send.mock.calls[0][0] as SendEmailCommand;
    expect(cmd.input.FromEmailAddress).toBe("Mandi <hello@joinmandi.com>");
    expect(cmd.input.ReplyToAddresses).toEqual(["hello@joinmandi.com"]);
    expect(cmd.input.Content?.Simple?.Body?.Html?.Data).toBe("<p>The body text</p>");
    expect(cmd.input.Content?.Simple?.Body?.Text?.Data).toBe("The body text");
    expect(cmd.input.Content?.Simple?.Headers).toEqual([
      { Name: "List-Unsubscribe", Value: "<https://staging.joinmandi.co.za/email-preferences>" },
    ]);
  });

  it("keeps the bare address the IAM ses:FromAddress condition checks, whatever the name", () => {
    for (const name of ["Mandi", "Mandi, South Africa", 'Evil" <x@y.z>\r\nBcc: a@b.c']) {
      const header = fromHeader(name);
      expect(header.endsWith(` <${MAIL_FROM_ADDRESS}>`)).toBe(true);
      expect(header.match(/</g)).toHaveLength(1);
      expect(header).not.toMatch(/[\r\n]/);
    }
    expect(MAIL_FROM_ADDRESS).toBe("hello@joinmandi.com");
  });

  it("falls back to hello@ for a missing or malformed EMAIL_REPLY_TO", () => {
    expect(replyToAddress(undefined)).toBe("hello@joinmandi.com");
    expect(replyToAddress("not an address")).toBe("hello@joinmandi.com");
    expect(replyToAddress("a@b.co, c@d.co")).toBe("hello@joinmandi.com");
    expect(replyToAddress(" team@joinmandi.com ")).toBe("team@joinmandi.com");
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
