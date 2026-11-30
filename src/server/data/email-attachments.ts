/**
 * Data access — web.email_attachments.
 *
 * `insertEmailAttachment` runs on the caller's transaction, right after its
 * outbox row (the app role may insert, nothing else; a trigger only accepts
 * an attachment for a waiting results email). `attachmentsFor` is the
 * dispatcher's and needs a `withService` client. Attachments are deleted by a
 * trigger once their email is sent or finally fails.
 */
import type { Db } from "@/server/db/pool";
import { all, run } from "@/server/db/sql";
import type { EmailAttachmentRow } from "@/lib/types/database";

export type NewEmailAttachment = Pick<EmailAttachmentRow, "filename" | "content_type"> & {
  content: Uint8Array;
};

export async function insertEmailAttachment(
  db: Db,
  key: string,
  position: number,
  attachment: NewEmailAttachment,
): Promise<void> {
  await run(
    db,
    `insert into web.email_attachments (idempotency_key, position, filename, content_type, content)
     values ($1, $2, $3, $4, $5)`,
    [key, position, attachment.filename, attachment.content_type, Buffer.from(attachment.content)],
  );
}

/** The attachments of one email, in order (service). */
export async function attachmentsFor(db: Db, key: string): Promise<NewEmailAttachment[]> {
  const rows = await all<Pick<EmailAttachmentRow, "filename" | "content_type" | "content">>(
    db,
    `select filename, content_type, content
       from web.email_attachments
      where idempotency_key = $1
      order by position`,
    [key],
  );
  return rows.map((r) => ({ filename: r.filename, content_type: r.content_type, content: new Uint8Array(r.content) }));
}
