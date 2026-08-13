/**
 * First-touch / last-touch merge logic, shared by the collector
 * endpoint (new session for an existing visitor) and anywhere else
 * that needs to reconcile touch data.
 *
 * Rule (per the user's spec + CLAUDE.md §14 data integrity):
 *   - first_touch is set once, on the visitor's very first observed
 *     touch, and never overwritten by later sessions/campaigns.
 *   - last_touch always reflects the most recent touch.
 */

export interface TouchData {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_content?: string | null;
  gclid?: string | null;
  fbclid?: string | null;
  gbraid?: string | null;
  wbraid?: string | null;
  landing_page?: string | null;
  referrer?: string | null;
  captured_at: string;
}

export interface MergedTouch {
  firstTouch: TouchData;
  lastTouch: TouchData;
}

/**
 * `existingFirstTouch` is null only on a visitor's first-ever session.
 * Every subsequent call must pass the stored first_touch through
 * unchanged so it never drifts.
 */
export function mergeTouch(
  existingFirstTouch: TouchData | null,
  incoming: TouchData,
): MergedTouch {
  return {
    firstTouch: existingFirstTouch ?? incoming,
    lastTouch: incoming,
  };
}
