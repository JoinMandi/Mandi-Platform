import { randomUUID } from "node:crypto";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { requireEnv } from "@/server/env";

let client: S3Client | undefined;

function s3(): S3Client {
  if (!client) {
    client = new S3Client({ region: process.env.AWS_REGION ?? "af-south-1" });
  }
  return client;
}

/**
 * Uploads a public image (doctor photo) that has already been checked as JPEG
 * or PNG by its bytes (src/lib/domain/doctor-onboarding.ts, photoCheck), and
 * returns its local URL. The name the browser sent is never used.
 */
export async function putPublicImage(
  bytes: Uint8Array,
  type: "jpeg" | "png",
  prefix = "doctor-photos",
): Promise<string> {
  const key = `${prefix}/${randomUUID()}.${type === "png" ? "png" : "jpg"}`;
  await s3().send(
    new PutObjectCommand({
      Bucket: requireEnv("S3_BUCKET"),
      Key: key,
      Body: bytes,
      ContentType: type === "png" ? "image/png" : "image/jpeg",
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  return `/media/${key}`;
}

export async function getObject(
  key: string,
): Promise<{ body: Uint8Array | null; contentType: string }> {
  const result = await s3().send(
    new GetObjectCommand({ Bucket: requireEnv("S3_BUCKET"), Key: key }),
  );
  return {
    body: result.Body ? await result.Body.transformToByteArray() : null,
    contentType: result.ContentType ?? "application/octet-stream",
  };
}
