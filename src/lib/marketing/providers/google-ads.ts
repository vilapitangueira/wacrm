import type { ConversionPayload, ConversionProvider, ConversionResult } from "./shared";
import { notConfigured } from "./shared";

/**
 * Google Ads offline-conversion-import adapter (stub).
 *
 * No credentials exist for this repo/account today. Per CLAUDE.md §30
 * this is built to the real interface and env-var contract so wiring
 * up the actual API call later is a self-contained change — but it
 * never fabricates a call. `sendConversion` returns `not_configured`
 * until every required env var is set.
 *
 * Required env vars (Google Ads API, offline conversion import via
 * GCLID — see https://developers.google.com/google-ads/api/docs/conversions/upload-clicks):
 *   GOOGLE_ADS_CLIENT_ID
 *   GOOGLE_ADS_CLIENT_SECRET
 *   GOOGLE_ADS_REFRESH_TOKEN
 *   GOOGLE_ADS_CUSTOMER_ID
 *   GOOGLE_ADS_CONVERSION_ACTION_ID
 *   GOOGLE_ADS_DEVELOPER_TOKEN
 */

const REQUIRED_VARS = [
  "GOOGLE_ADS_CLIENT_ID",
  "GOOGLE_ADS_CLIENT_SECRET",
  "GOOGLE_ADS_REFRESH_TOKEN",
  "GOOGLE_ADS_CUSTOMER_ID",
  "GOOGLE_ADS_CONVERSION_ACTION_ID",
  "GOOGLE_ADS_DEVELOPER_TOKEN",
] as const;

function missingVars(): string[] {
  return REQUIRED_VARS.filter((v) => !process.env[v]);
}

export const googleAdsProvider: ConversionProvider = {
  name: "google-ads",

  isConfigured(): boolean {
    return missingVars().length === 0;
  },

  async sendConversion(payload: ConversionPayload): Promise<ConversionResult> {
    const missing = missingVars();
    if (missing.length > 0) return notConfigured(missing);

    if (!payload.gclid) {
      return {
        status: "not_configured",
        detail: "No gclid available for this contact — nothing to send.",
      };
    }

    // TODO: wire the real Google Ads API call once credentials are
    // provided. Uses the `UploadClickConversions` endpoint with the
    // stored GCLID, conversion action resource name, and value.
    // Deliberately not implemented against a live endpoint here — no
    // credentials exist to test against, and CLAUDE.md §14 forbids
    // fabricating marketing data or pretending a send happened.
    console.info(
      "[module=google-ads] sendConversion called but the real API call is not yet wired up (credentials would be present):",
      { contactId: payload.contactId, conversionType: payload.conversionType },
    );
    return {
      status: "not_configured",
      detail: "Google Ads API call not yet implemented — see src/lib/marketing/providers/google-ads.ts",
    };
  },
};
