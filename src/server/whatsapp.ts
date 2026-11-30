/**
 * Hermi's WhatsApp number, from the one server setting WHATSAPP_NUMBER (not a
 * NEXT_PUBLIC_ one, so it never ships in the browser bundle). Used on
 * /help/hermi and for the welcome email's WhatsApp card. Null when unset:
 * then both show nothing about WhatsApp, never a placeholder.
 */
import { whatsAppNumber } from "@/lib/domain/joining";

export function hermiWhatsApp(setting: string | undefined = process.env.WHATSAPP_NUMBER): string | null {
  return whatsAppNumber(setting);
}
