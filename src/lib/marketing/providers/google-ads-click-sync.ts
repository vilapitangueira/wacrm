import { GoogleAdsApi } from "google-ads-api";

/**
 * Resolves a gclid to the Google Ads keyword that matched the click,
 * via the Google Ads API's `click_view` resource.
 *
 * IMPORTANT — this is NOT the literal search query the user typed.
 * Google does not expose that anywhere keyed by gclid (competitive-
 * intel protection); `click_view.keyword_info.text` is the matched
 * KEYWORD (what you bid on), which is often close to but not
 * identical to the query. Never claim this is the verbatim search
 * term — CLAUDE.md §14 forbids overstating marketing data. Callers
 * store this as `contact_attribution.google_search_term` for
 * user-facing continuity with how the feature was requested, but the
 * caveat lives in that column's DB comment and in
 * docs/GOOGLE_ADS_TRACKING.md too.
 *
 * `click_view` has a hard API constraint: every query MUST filter to
 * exactly one day via `segments.date`, and only returns data for
 * clicks in the last 90 days. Callers must therefore batch by day.
 *
 * Required env vars (same Google Ads OAuth app as the conversion
 * upload stub in ./google-ads.ts — one app, two use cases):
 *   GOOGLE_ADS_CLIENT_ID
 *   GOOGLE_ADS_CLIENT_SECRET
 *   GOOGLE_ADS_REFRESH_TOKEN
 *   GOOGLE_ADS_CUSTOMER_ID
 *   GOOGLE_ADS_DEVELOPER_TOKEN
 */

const REQUIRED_VARS = [
  "GOOGLE_ADS_CLIENT_ID",
  "GOOGLE_ADS_CLIENT_SECRET",
  "GOOGLE_ADS_REFRESH_TOKEN",
  "GOOGLE_ADS_CUSTOMER_ID",
  "GOOGLE_ADS_DEVELOPER_TOKEN",
] as const;

function missingVars(): string[] {
  return REQUIRED_VARS.filter((v) => !process.env[v]);
}

export function isGoogleAdsClickSyncConfigured(): boolean {
  return missingVars().length === 0;
}

export interface ClickTermMatch {
  gclid: string;
  /** The matched keyword text, NOT the verbatim search query — see module doc comment. */
  keyword: string | null;
  campaignId: string | null;
  adGroupId: string | null;
}

export interface FetchClickTermsResult {
  configured: boolean;
  /** Missing env var names, only populated when `configured` is false. */
  missingVars?: string[];
  matches: Map<string, ClickTermMatch>;
}

interface ClickViewRow {
  click_view?: {
    gclid?: string | null;
    keyword_info?: { text?: string | null } | null;
  } | null;
  campaign?: { id?: number | string | null } | null;
  ad_group?: { id?: number | string | null } | null;
}

/**
 * Fetch click_view rows for a single day and return whichever of the
 * given gclids matched. Rows for gclids not present in the response
 * (non-search clicks, clicks with no keyword, or clicks Google simply
 * didn't return) are just absent from the returned map — callers
 * decide what "no match" means for their own retry bookkeeping.
 *
 * Returns `{ configured: false }` (empty map) when credentials are
 * missing, mirroring `googleAdsProvider.sendConversion`'s guard
 * clause in ./google-ads.ts — never attempts a call without full
 * credentials.
 */
export async function fetchClickTerms(
  gclids: string[],
  date: string,
): Promise<FetchClickTermsResult> {
  const missing = missingVars();
  if (missing.length > 0) {
    return { configured: false, missingVars: missing, matches: new Map() };
  }
  if (gclids.length === 0) {
    return { configured: true, matches: new Map() };
  }

  const client = new GoogleAdsApi({
    client_id: process.env.GOOGLE_ADS_CLIENT_ID!,
    client_secret: process.env.GOOGLE_ADS_CLIENT_SECRET!,
    developer_token: process.env.GOOGLE_ADS_DEVELOPER_TOKEN!,
  });
  const customer = client.Customer({
    customer_id: process.env.GOOGLE_ADS_CUSTOMER_ID!,
    refresh_token: process.env.GOOGLE_ADS_REFRESH_TOKEN!,
  });

  // click_view requires a single-day segments.date filter — this is a
  // hard API constraint, not a style choice. gclid has no wildcard/IN
  // escaping concerns here since callers only ever pass gclids we
  // generated/observed ourselves (never user-supplied free text), but
  // values are still quoted individually to keep the GAQL well-formed.
  const gclidList = gclids.map((g) => `"${g}"`).join(", ");
  const rows = await customer.query<ClickViewRow[]>(`
    SELECT
      click_view.gclid,
      click_view.keyword_info.text,
      campaign.id,
      ad_group.id
    FROM click_view
    WHERE segments.date = "${date}"
      AND click_view.gclid IN (${gclidList})
  `);

  const matches = new Map<string, ClickTermMatch>();
  for (const row of rows) {
    const gclid = row.click_view?.gclid;
    if (!gclid) continue;
    matches.set(gclid, {
      gclid,
      keyword: row.click_view?.keyword_info?.text ?? null,
      campaignId: row.campaign?.id != null ? String(row.campaign.id) : null,
      adGroupId: row.ad_group?.id != null ? String(row.ad_group.id) : null,
    });
  }

  return { configured: true, matches };
}
