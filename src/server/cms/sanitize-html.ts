/**
 * Strips executable markup, embedded frames, inline event handlers, and dangerous
 * URI schemes from editorial WordPress HTML before rendering on B2C pages.
 */
const BLOCKED_CONTAINER_TAGS = /<\s*(script|style|iframe|object|embed|form|applet)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const BLOCKED_VOID_TAGS = /<\s*\/?\s*(script|style|iframe|object|embed|form|input|button|textarea|select|meta|link|base)\b[^>]*>/gi;
const INLINE_EVENT_ATTRS = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_URI_ATTRS =
  /\s+(href|src|xlink:href)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*'|(?:\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^\s>]*))/gi;

export function sanitizeCmsHtml(rawHtml: string): string {
  return rawHtml
    .replace(BLOCKED_CONTAINER_TAGS, "")
    .replace(BLOCKED_VOID_TAGS, "")
    .replace(INLINE_EVENT_ATTRS, "")
    .replace(DANGEROUS_URI_ATTRS, "");
}
