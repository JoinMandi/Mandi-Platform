import { HermiScreen } from "@/components/join/JoiningScreens";
import { hermiWhatsApp } from "@/server/whatsapp";

export const dynamic = "force-dynamic";

/**
 * TP37b, Meet Hermi. The number is the server setting WHATSAPP_NUMBER; the
 * chat opens with a first message ready in her language (no health data).
 * Unset: nothing about WhatsApp is shown.
 */
export default function HermiPage() {
  return <HermiScreen whatsappNumber={hermiWhatsApp()} />;
}
