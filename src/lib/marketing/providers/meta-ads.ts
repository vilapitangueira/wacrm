import { createHash } from "crypto";
import type { ConversionPayload, ConversionProvider, ConversionResult } from "./shared";
import { notConfigured } from "./shared";

/**
 * Meta Conversions API adapter (stub). Same non-fabrication contract
 * as src/lib/marketing/providers/google-ads.ts — see that file's
 * header comment for the rationale.
 *
 * Required env vars (Meta Conversions API —
 * https://developers.facebook.com/docs/marketing-api/conversions-api):
 *   META_CAPI_PIXEL_ID
 *   META_CAPI_ACCESS_TOKEN
 */

const REQUIRED_VARS = ["META_CAPI_PIXEL_ID", "META_CAPI_ACCESS_TOKEN"] as const;

function missingVars(): string[] {
  return REQUIRED_VARS.filter((v) => !process.env[v]);
}

/** Meta requires phone numbers hashed (SHA-256, lowercased, digits-only) before transmission. */
function hashPhone(phone: string): string {
  const digitsOnly = phone.replace(/\D/g, "");
  return createHash("sha256").update(digitsOnly).digest("hex");
}

export const metaAdsProvider: ConversionProvider = {
  name: "meta-ads",

  isConfigured(): boolean {
    return missingVars().length === 0;
  },

  async sendConversion(payload: ConversionPayload): Promise<ConversionResult> {
    const missing = missingVars();
    if (missing.length > 0) return notConfigured(missing);

    if (!payload.fbclid && !payload.phone) {
      return {
        status: "not_configured",
        detail: "No fbclid or phone available for this contact — nothing to send.",
      };
    }

    // Conversions API event payload shape, ready for the real POST to
    // graph.facebook.com/{pixel_id}/events once wired up:
    const eventPayload = {
      event_name: payload.conversionType,
      event_time: Math.floor(new Date(payload.occurredAt).getTime() / 1000),
      action_source: "business_messaging",
      user_data: {
        ph: payload.phone ? [hashPhone(payload.phone)] : undefined,
        fbc: payload.fbclid ?? undefined,
      },
      custom_data: {
        value: payload.conversionValue ?? undefined,
        currency: payload.currency ?? undefined,
      },
    };

    // TODO: wire the real Graph API POST once credentials are
    // provided. Not implemented against a live endpoint — no
    // credentials exist to test against.
    console.info(
      "[module=meta-ads] sendConversion called but the real API call is not yet wired up:",
      { contactId: payload.contactId, event_name: eventPayload.event_name },
    );
    return {
      status: "not_configured",
      detail: "Meta Conversions API call not yet implemented — see src/lib/marketing/providers/meta-ads.ts",
    };
  },
};
