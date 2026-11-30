/**
 * The alerts port (Stage 6a). One interface for posting a short team alert to
 * #pilot-alerts, so the Make adapter can be swapped or faked. Server only.
 *
 * An alert carries a pilot ID and an event only (src/lib/domain/alerts.ts).
 * Adapters never log the webhook URL, the text or the provider's reply: a
 * failure carries a short code only.
 */

export interface Alert {
  text: string;
}

export type AlertResult = { ok: true } | { ok: false; code: string };

export interface Alerts {
  post(alert: Alert): Promise<AlertResult>;
}
