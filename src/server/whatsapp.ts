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

/**
 * The help line on "How to join" (TP45): "Stuck? ... or call [number]", from
 * MANDI_HELP_NUMBER (+27 and nine digits). Null when unset or not a number:
 * then the line asks her to reply to her booking email only.
 */
export function helpNumber(setting: string | undefined = process.env.MANDI_HELP_NUMBER): string | null {
  const v = setting?.replace(/\s+/g, "") ?? "";
  return /^\+27\d{9}$/.test(v) ? `+27 ${v.slice(3, 5)} ${v.slice(5, 8)} ${v.slice(8)}` : null;
}
