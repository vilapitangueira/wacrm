import { createHash } from "crypto";

/**
 * Best-effort client IP from proxy headers. Mirrors the helper in
 * src/app/api/invitations/[token]/peek/route.ts — duplicated locally
 * rather than extracted into a shared cross-cutting module, matching
 * how this codebase already handles that helper.
 */
export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  const xri = request.headers.get("x-real-ip");
  if (xri) return xri.trim();
  return "unknown";
}

/**
 * Salted, one-way hash of an IP address for storage on whatsapp_clicks
 * (LGPD data minimization — CLAUDE.md §21: never store the raw IP).
 * The salt is a plain env var, not a secret requiring rotation
 * ceremony — its only purpose is to stop trivial rainbow-table lookup
 * of common IPs, not to be a security boundary.
 */
export function hashIp(ip: string): string {
  const salt = process.env.TRACKING_IP_SALT || "wacrm-tracking";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}
