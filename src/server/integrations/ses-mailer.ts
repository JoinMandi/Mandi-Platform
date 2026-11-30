/**
 * SES adapter for the mailer port: SES v2 in af-south-1 through the AWS SDK,
 * server only (the same way the app already talks to S3 and Cognito).
 * Credentials come from the default chain: the instance role on staging.
 *
 * HTML with a plain-text part, and attachments where an email has them
 * (SES v2 Simple content). The display name is per template; the address
 * is always MAIL_FROM_ADDRESS, so the IAM ses:FromAddress condition holds. No
 * open or click tracking is asked for here. The custom MAIL FROM domain (mail.joinmandi.com) and the
 * default configuration set are attached to the joinmandi.com identity in SES,
 * not set per message.
 */
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { fromHeader, redactAddresses, type Mailer, type OutgoingEmail, type SendResult } from "@/server/integrations/mailer";

export const SES_REGION = "af-south-1";

let client: SESv2Client | undefined;

function ses(): SESv2Client {
  client ??= new SESv2Client({ region: SES_REGION });
  return client;
}

export function createSesMailer(send: SESv2Client["send"] = (cmd) => ses().send(cmd)): Mailer {
  return {
    async send(email: OutgoingEmail): Promise<SendResult> {
      try {
        const out = await send(
          new SendEmailCommand({
            FromEmailAddress: fromHeader(email.fromName),
            Destination: { ToAddresses: [email.to] },
            ...(email.replyTo ? { ReplyToAddresses: [email.replyTo] } : {}),
            Content: {
              Simple: {
                Subject: { Data: email.subject, Charset: "UTF-8" },
                Body: {
                  Text: { Data: email.text, Charset: "UTF-8" },
                  ...(email.html ? { Html: { Data: email.html, Charset: "UTF-8" } } : {}),
                },
                ...(email.headers?.length
                  ? { Headers: email.headers.map((h) => ({ Name: h.name, Value: h.value })) }
                  : {}),
                ...(email.attachments?.length
                  ? {
                      Attachments: email.attachments.map((a) => ({
                        FileName: a.filename,
                        ContentType: a.contentType,
                        ContentDisposition: "ATTACHMENT" as const,
                        ContentTransferEncoding: "BASE64" as const,
                        RawContent: a.content,
                      })),
                    }
                  : {}),
              },
            },
          }),
        );
        return { ok: true, messageId: out.MessageId ?? "" };
      } catch (err) {
        const code = err instanceof Error ? err.name : "UnknownError";
        const message = err instanceof Error ? redactAddresses(err.message) : "";
        // AWS's code and message only: never the address, subject or body.
        console.error(`SES send failed: ${code}: ${message}`);
        return { ok: false, code };
      }
    },
  };
}

let mailer: Mailer | undefined;

export function getMailer(): Mailer {
  mailer ??= createSesMailer();
  return mailer;
}
