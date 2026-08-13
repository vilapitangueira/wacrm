/**
 * Shared shape for offline-conversion adapters, mirroring
 * src/lib/ai/providers/shared.ts's error-isolation pattern: each
 * provider fails independently and never throws into the caller
 * (CLAUDE.md §23 "Google offline ≠ WhatsApp offline" — extended here
 * to "Google offline ≠ Meta offline").
 */

export type ConversionSyncStatus = "not_configured" | "sent" | "error";

export interface ConversionResult {
  status: ConversionSyncStatus;
  detail?: string;
}

export interface ConversionPayload {
  contactId: string;
  conversionType: string;
  conversionValue?: number | null;
  currency?: string | null;
  gclid?: string | null;
  fbclid?: string | null;
  phone?: string | null;
  occurredAt: string;
}

export interface ConversionProvider {
  /** Human-readable name for logs (`[module=google-ads]` / `[module=meta-ads]`). */
  readonly name: string;
  /** True once the required env vars are present — checked before attempting a send. */
  isConfigured(): boolean;
  sendConversion(payload: ConversionPayload): Promise<ConversionResult>;
}

/** Standard "missing configuration" result — never a fabricated send. */
export function notConfigured(missingVars: string[]): ConversionResult {
  return {
    status: "not_configured",
    detail: `Missing environment variables: ${missingVars.join(", ")}`,
  };
}
