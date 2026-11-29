/**
 * Sanitizes LLM-generated SVG markup so it can be rendered safely on the board
 * without XSS vectors (no scripts, foreignObject, event handlers, or external URLs).
 */
export function sanitizeSvgMarkup(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const svgMatch = trimmed.match(/<svg[\s\S]*<\/svg>/i);
  if (!svgMatch) return null;

  let svg = svgMatch[0];

  // Remove dangerous elements completely
  svg = svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|link|meta|style)[\s\S]*?>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|link|meta)\b[^>]*\/?>/gi, '');

  // Strip inline event handlers (onload, onclick, etc.)
  svg = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Strip javascript: or external http(s):// href/xlink:href attributes (allow local #id refs)
  svg = svg.replace(
    /\s+(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi,
    ''
  );

  // Ensure responsive viewBox and sizing attributes
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 900 540"');
  }

  return svg;
}
