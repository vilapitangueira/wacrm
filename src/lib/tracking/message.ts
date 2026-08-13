import { encodeInvisible } from "@/lib/tracking/invisible-encoding";

/** Matches the reference format: "(Protocolo nº: 991100768) ...". */
export const DEFAULT_MESSAGE_TEMPLATE =
  "(Protocolo nº: {protocol}) Não apague esta mensagem, envie para iniciarmos seu atendimento. Olá, tenho algumas dúvidas e gostaria de iniciar meu atendimento.";

export interface TrackingLinkLike {
  message_template?: string | null;
}

/** Substitutes the `{protocol}` placeholder into a link's message template. */
export function buildWhatsAppMessage(
  link: TrackingLinkLike,
  protocol: string,
): string {
  const template = link.message_template?.trim() || DEFAULT_MESSAGE_TEMPLATE;
  return template.replaceAll("{protocol}", protocol);
}

/**
 * Optionally layers the invisible zero-width encoding on top of the
 * visible message. The visible protocol text produced by
 * `buildWhatsAppMessage` always remains the primary, self-sufficient
 * mechanism — this is additive.
 */
export function applyInvisibleProtocol(
  message: string,
  protocol: string,
  enabled: boolean,
): string {
  return enabled ? encodeInvisible(message, protocol) : message;
}

/** Builds the final `api.whatsapp.com/send?phone=...&text=...` deep link. */
export function buildWhatsAppUrl(phone: string, message: string): string {
  const digitsOnly = phone.replace(/\D/g, "");
  const params = new URLSearchParams({ phone: digitsOnly, text: message });
  return `https://api.whatsapp.com/send?${params.toString()}`;
}
