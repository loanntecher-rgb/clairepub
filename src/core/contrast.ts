import type { CssContrastFinding, RgbaColor } from '../types/epub';

/**
 * Standard CSS Color Level 4 named colors (compact hex lookup, zero external deps).
 */
const NAMED_COLORS: Record<string, string> = {
  aliceblue: '#f0f8ff',
  antiquewhite: '#faebd7',
  aqua: '#00ffff',
  aquamarine: '#7fffd4',
  azure: '#f0ffff',
  beige: '#f5f5dc',
  bisque: '#ffe4c4',
  black: '#000000',
  blanchedalmond: '#ffebcd',
  blue: '#0000ff',
  blueviolet: '#8a2be2',
  brown: '#a52a2a',
  burlywood: '#deb887',
  cadetblue: '#5f9ea0',
  chartreuse: '#7fff00',
  chocolate: '#d2691e',
  coral: '#ff7f50',
  cornflowerblue: '#6495ed',
  cornsilk: '#fff8dc',
  crimson: '#dc143c',
  cyan: '#00ffff',
  darkblue: '#00008b',
  darkcyan: '#008b8b',
  darkgoldenrod: '#b8860b',
  darkgray: '#a9a9a9',
  darkgreen: '#006400',
  darkgrey: '#a9a9a9',
  darkkhaki: '#bdb76b',
  darkmagenta: '#8b008b',
  darkolivegreen: '#556b2f',
  darkorange: '#ff8c00',
  darkorchid: '#9932cc',
  darkred: '#8b0000',
  darksalmon: '#e9967a',
  darkseagreen: '#8fbc8f',
  darkslateblue: '#483d8b',
  darkslategray: '#2f4f4f',
  darkslategrey: '#2f4f4f',
  darkturquoise: '#00ced1',
  darkviolet: '#9400d3',
  deeppink: '#ff1493',
  deepskyblue: '#00bfff',
  dimgray: '#696969',
  dimgrey: '#696969',
  dodgerblue: '#1e90ff',
  firebrick: '#b22222',
  floralwhite: '#fffaf0',
  forestgreen: '#228b22',
  fuchsia: '#ff00ff',
  gainsboro: '#dcdcdc',
  ghostwhite: '#f8f8ff',
  gold: '#ffd700',
  goldenrod: '#daa520',
  gray: '#808080',
  green: '#008000',
  greenyellow: '#adff2f',
  grey: '#808080',
  honeydew: '#f0fff0',
  hotpink: '#ff69b4',
  indianred: '#cd5c5c',
  indigo: '#4b0082',
  ivory: '#fffff0',
  khaki: '#f0e68c',
  lavender: '#e6e6fa',
  lavenderblush: '#fff0f5',
  lawngreen: '#7cfc00',
  lemonchiffon: '#fffacd',
  lightblue: '#add8e6',
  lightcoral: '#f08080',
  lightcyan: '#e0ffff',
  lightgoldenrodyellow: '#fafad2',
  lightgray: '#d3d3d3',
  lightgreen: '#90ee90',
  lightgrey: '#d3d3d3',
  lightpink: '#ffb6c1',
  lightsalmon: '#ffa07a',
  lightseagreen: '#20b2aa',
  lightskyblue: '#87cefa',
  lightslategray: '#778899',
  lightslategrey: '#778899',
  lightsteelblue: '#b0c4de',
  lightyellow: '#ffffe0',
  lime: '#00ff00',
  limegreen: '#32cd32',
  linen: '#faf0e6',
  magenta: '#ff00ff',
  maroon: '#800000',
  mediumaquamarine: '#66cdaa',
  mediumblue: '#0000cd',
  mediumorchid: '#ba55d3',
  mediumpurple: '#9370db',
  mediumseagreen: '#3cb371',
  mediumslateblue: '#7b68ee',
  mediumspringgreen: '#00fa9a',
  mediumturquoise: '#48d1cc',
  mediumvioletred: '#c71585',
  midnightblue: '#191970',
  mintcream: '#f5fffa',
  mistyrose: '#ffe4e1',
  moccasin: '#ffe4b5',
  navajowhite: '#ffdead',
  navy: '#000080',
  oldlace: '#fdf5e6',
  olive: '#808000',
  olivedrab: '#6b8e23',
  orange: '#ffa500',
  orangered: '#ff4500',
  orchid: '#da70d6',
  palegoldenrod: '#eee8aa',
  palegreen: '#98fb98',
  paleturquoise: '#afeeee',
  palevioletred: '#db7093',
  papayawhip: '#ffefd5',
  peachpuff: '#ffdab9',
  peru: '#cd853f',
  pink: '#ffc0cb',
  plum: '#dda0dd',
  powderblue: '#b0e0e6',
  purple: '#800080',
  rebeccapurple: '#663399',
  red: '#ff0000',
  rosybrown: '#bc8f8f',
  royalblue: '#4169e1',
  saddlebrown: '#8b4513',
  salmon: '#fa8072',
  sandybrown: '#f4a460',
  seagreen: '#2e8b57',
  seashell: '#fff5ee',
  sienna: '#a0522d',
  silver: '#c0c0c0',
  skyblue: '#87ceeb',
  slateblue: '#6a5acd',
  slategray: '#708090',
  slategrey: '#708090',
  snow: '#fffafa',
  springgreen: '#00ff7f',
  steelblue: '#4682b4',
  tan: '#d2b48c',
  teal: '#008080',
  thistle: '#d8bfd8',
  tomato: '#ff6347',
  turquoise: '#40e0d0',
  violet: '#ee82ee',
  wheat: '#f5deb3',
  white: '#ffffff',
  whitesmoke: '#f5f5f5',
  yellow: '#ffff00',
  yellowgreen: '#9acd32',
};

const WHITE: RgbaColor = { r: 255, g: 255, b: 255, a: 1 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseRgbChannel(token: string): number | null {
  const trimmed = token.trim();
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    if (Number.isNaN(pct)) return null;
    return clamp(Math.round((pct / 100) * 255), 0, 255);
  }
  const num = Number.parseFloat(trimmed);
  if (Number.isNaN(num)) return null;
  return clamp(Math.round(num), 0, 255);
}

function parseAlpha(token: string): number | null {
  const trimmed = token.trim();
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    if (Number.isNaN(pct)) return null;
    return clamp(pct / 100, 0, 1);
  }
  const num = Number.parseFloat(trimmed);
  if (Number.isNaN(num)) return null;
  return clamp(num, 0, 1);
}

function hslToRgb(hDeg: number, sPct: number, lPct: number): { r: number; g: number; b: number } {
  const h = ((hDeg % 360) + 360) % 360;
  const s = clamp(sPct, 0, 100) / 100;
  const l = clamp(lPct, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

/**
 * Parse CSS color values (#hex, rgb(), rgba(), hsl(), hsla(), CSS named colors, transparent).
 */
export function parseCssColor(input: string): RgbaColor | null {
  const cleaned = input.trim().replace(/\s*!important$/i, '').trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 };
  }

  const namedHex = NAMED_COLORS[cleaned];
  const value = namedHex ?? cleaned;

  // Hex formats: #rgb, #rgba, #rrggbb, #rrggbbaa
  if (value.startsWith('#')) {
    const hex = value.slice(1);
    if (!/^[0-9a-f]+$/.test(hex)) return null;
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      const a = hex.length === 4 ? Number.parseInt(hex[3]! + hex[3]!, 16) / 255 : 1;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    return null;
  }

  // rgb(...) / rgba(...)
  const rgbMatch = /^rgba?\(([^)]+)\)$/.exec(value);
  if (rgbMatch && rgbMatch[1]) {
    const inner = rgbMatch[1].trim();
    let rgbPart = inner;
    let alphaPart: string | null = null;
    if (inner.includes('/')) {
      const split = inner.split('/');
      if (split.length !== 2) return null;
      rgbPart = split[0]!.trim();
      alphaPart = split[1]!.trim();
    }
    const parts = rgbPart.includes(',')
      ? rgbPart.split(',').map((s) => s.trim())
      : rgbPart.split(/\s+/).filter(Boolean);
    if (parts.length === 4 && alphaPart === null) {
      alphaPart = parts[3]!;
    } else if (parts.length !== 3) {
      return null;
    }
    const r = parseRgbChannel(parts[0]!);
    const g = parseRgbChannel(parts[1]!);
    const b = parseRgbChannel(parts[2]!);
    const a = alphaPart !== null ? parseAlpha(alphaPart) : 1;
    if (r === null || g === null || b === null || a === null) return null;
    return { r, g, b, a };
  }

  // hsl(...) / hsla(...)
  const hslMatch = /^hsla?\(([^)]+)\)$/.exec(value);
  if (hslMatch && hslMatch[1]) {
    const inner = hslMatch[1].trim();
    let hslPart = inner;
    let alphaPart: string | null = null;
    if (inner.includes('/')) {
      const split = inner.split('/');
      if (split.length !== 2) return null;
      hslPart = split[0]!.trim();
      alphaPart = split[1]!.trim();
    }
    const parts = hslPart.includes(',')
      ? hslPart.split(',').map((s) => s.trim())
      : hslPart.split(/\s+/).filter(Boolean);
    if (parts.length === 4 && alphaPart === null) {
      alphaPart = parts[3]!;
    } else if (parts.length !== 3) {
      return null;
    }
    const h = Number.parseFloat(parts[0]!.replace(/deg$/i, ''));
    const s = Number.parseFloat(parts[1]!.replace(/%$/, ''));
    const l = Number.parseFloat(parts[2]!.replace(/%$/, ''));
    const a = alphaPart !== null ? parseAlpha(alphaPart) : 1;
    if ([h, s, l].some(Number.isNaN) || a === null) return null;
    const { r, g, b } = hslToRgb(h, s, l);
    return { r, g, b, a };
  }

  return null;
}

/**
 * Alpha-composite foreground color over an opaque background color.
 */
function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const alpha = clamp(fg.a, 0, 1);
  return {
    r: Math.round(fg.r * alpha + bg.r * (1 - alpha)),
    g: Math.round(fg.g * alpha + bg.g * (1 - alpha)),
    b: Math.round(fg.b * alpha + bg.b * (1 - alpha)),
    a: 1,
  };
}

/**
 * Compute WCAG 2.1 relative luminance for an opaque sRGB color.
 */
export function relativeLuminance(color: RgbaColor): number {
  const toLinear = (channel: number): number => {
    const srgb = clamp(channel, 0, 255) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(color.r) + 0.7152 * toLinear(color.g) + 0.0722 * toLinear(color.b);
}

/**
 * Compute WCAG 2.1 contrast ratio between two CSS colors (returns 1..21 or null if unparseable).
 */
export function computeContrastRatio(fgCssColor: string, bgCssColor: string): number | null {
  const fg = parseCssColor(fgCssColor);
  const bg = parseCssColor(bgCssColor);
  if (!fg || !bg) return null;

  const opaqueBg = bg.a < 1 ? compositeOver(bg, WHITE) : bg;
  const opaqueFg = fg.a < 1 ? compositeOver(fg, opaqueBg) : fg;

  const l1 = relativeLuminance(opaqueFg);
  const l2 = relativeLuminance(opaqueBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

interface ParsedCssRule {
  selector: string;
  color: string | null;
  backgroundColor: string | null;
  fontSize: string | null;
  fontWeight: string | null;
  inDarkMedia: boolean;
}

/**
 * Extract a valid color value from CSS `background` shorthand (ignoring url(), gradients, keywords).
 */
function extractColorFromBackgroundShorthand(value: string): string | null {
  const cleaned = value.replace(/\s*!important$/i, '').trim();
  // Try functional colors first
  const fnMatch = /(?:rgba?|hsla?)\([^)]+\)/i.exec(cleaned);
  if (fnMatch && parseCssColor(fnMatch[0])) {
    return fnMatch[0];
  }
  const tokens = cleaned.split(/\s+/);
  for (const token of tokens) {
    if (token.toLowerCase() === 'transparent') continue;
    if (parseCssColor(token)) {
      return token;
    }
  }
  return null;
}

/**
 * Estimate whether a CSS rule targets WCAG "large text"
 * (>= 18pt / 24px regular, or >= 14pt / 18.66px bold, or h1/h2 headings).
 */
function detectLargeText(selector: string, fontSize: string | null, fontWeight: string | null): boolean {
  const cleanSelector = selector.toLowerCase();
  const isBold =
    fontWeight !== null &&
    (/\bbold\b/i.test(fontWeight) ||
      (Number.parseInt(fontWeight, 10) >= 700 && !Number.isNaN(Number.parseInt(fontWeight, 10))));

  let pxSize: number | null = null;
  if (fontSize) {
    const val = fontSize.trim().replace(/\s*!important$/i, '').toLowerCase();
    const num = Number.parseFloat(val);
    if (!Number.isNaN(num)) {
      if (val.endsWith('px')) pxSize = num;
      else if (val.endsWith('pt')) pxSize = num * (96 / 72);
      else if (val.endsWith('rem') || val.endsWith('em')) pxSize = num * 16;
      else if (val.endsWith('%')) pxSize = (num / 100) * 16;
    }
  }

  if (pxSize !== null) {
    if (pxSize >= 24) return true;
    if (pxSize >= 18.66 && isBold) return true;
    return false;
  }

  // Fallback by semantic heading tag if font-size is not explicitly overridden
  if (/(^|[\s,>+~])h1([\s.:#\[,>+~]|$)/.test(cleanSelector)) return true;
  if (/(^|[\s,>+~])h2([\s.:#\[,>+~]|$)/.test(cleanSelector)) return true;
  return false;
}

/**
 * Parse flat and @media-wrapped CSS rules deterministically without regex backtracking hazards.
 */
function extractCssRules(cssText: string, inDarkMedia = false): ParsedCssRule[] {
  // Strip CSS comments
  const source = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: ParsedCssRule[] = [];
  let i = 0;
  const n = source.length;

  while (i < n) {
    // Skip whitespace
    while (i < n && /\s/.test(source[i]!)) i++;
    if (i >= n) break;

    // Read prelude up to '{' or ';'
    const preludeStart = i;
    while (i < n && source[i] !== '{' && source[i] !== ';') i++;
    if (i >= n) break;

    if (source[i] === ';') {
      // Statement at-rule like @charset, @import, @namespace
      i++;
      continue;
    }

    const prelude = source.slice(preludeStart, i).trim();
    i++; // consume '{'

    // Read balanced block body
    const bodyStart = i;
    let depth = 1;
    while (i < n && depth > 0) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    const body = source.slice(bodyStart, i - 1);

    if (prelude.startsWith('@')) {
      const lowerPrelude = prelude.toLowerCase();
      if (lowerPrelude.startsWith('@media') || lowerPrelude.startsWith('@supports')) {
        const dark = inDarkMedia || /prefers-color-scheme\s*:\s*dark/i.test(lowerPrelude);
        rules.push(...extractCssRules(body, dark));
      }
      // Skip @font-face, @page, @keyframes, etc.
      continue;
    }

    let color: string | null = null;
    let backgroundColor: string | null = null;
    let fontSize: string | null = null;
    let fontWeight: string | null = null;

    const declarations = body.split(';');
    for (const decl of declarations) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx === -1) continue;
      const prop = decl.slice(0, colonIdx).trim().toLowerCase();
      const val = decl.slice(colonIdx + 1).trim();
      if (!val) continue;

      if (prop === 'color') {
        color = val;
      } else if (prop === 'background-color') {
        backgroundColor = val;
      } else if (prop === 'background' && backgroundColor === null) {
        const extracted = extractColorFromBackgroundShorthand(val);
        if (extracted) backgroundColor = extracted;
      } else if (prop === 'font-size') {
        fontSize = val;
      } else if (prop === 'font-weight') {
        fontWeight = val;
      }
    }

    const selectors = prelude
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const selector of selectors) {
      rules.push({
        selector,
        color,
        backgroundColor,
        fontSize,
        fontWeight,
        inDarkMedia,
      });
    }
  }

  return rules;
}

/**
 * Analyze CSS rules for WCAG 2.1 AA contrast compliance (4.5:1 normal text, 3.0:1 large text).
 */
export function analyzeCssContrast(cssText: string, filePath = 'inline.css'): CssContrastFinding[] {
  const rules = extractCssRules(cssText);
  const findings: CssContrastFinding[] = [];

  // Map light-mode selector backgrounds for ancestor / body fallback resolution
  const selectorBgMap = new Map<string, string>();
  for (const rule of rules) {
    if (rule.inDarkMedia || !rule.backgroundColor) continue;
    const parsedBg = parseCssColor(rule.backgroundColor);
    if (parsedBg && parsedBg.a > 0) {
      selectorBgMap.set(rule.selector.trim(), rule.backgroundColor);
    }
  }

  const defaultBg = selectorBgMap.get('body') ?? selectorBgMap.get('html') ?? '#ffffff';

  for (const rule of rules) {
    if (!rule.color) continue;
    const parsedFg = parseCssColor(rule.color);
    if (!parsedFg || parsedFg.a === 0) continue;

    let effectiveBg = rule.backgroundColor;
    if (effectiveBg) {
      const parsedBg = parseCssColor(effectiveBg);
      if (!parsedBg || parsedBg.a === 0) {
        effectiveBg = null;
      }
    }

    if (!effectiveBg) {
      if (rule.inDarkMedia) {
        // Inside dark media query without explicit local background: skip rather than assume white
        continue;
      }
      // Try matching an ancestor prefix selector (e.g. ".dark-card p" -> ".dark-card")
      const tokens = rule.selector.split(/\s+/);
      let inheritedBg: string | null = null;
      for (let len = tokens.length - 1; len >= 1; len--) {
        const prefix = tokens.slice(0, len).join(' ');
        const found = selectorBgMap.get(prefix);
        if (found) {
          inheritedBg = found;
          break;
        }
      }
      effectiveBg = inheritedBg ?? defaultBg;
    }

    const ratio = computeContrastRatio(rule.color, effectiveBg);
    if (ratio === null) continue;

    const isLargeText = detectLargeText(rule.selector, rule.fontSize, rule.fontWeight);
    const requiredRatio = isLargeText ? 3.0 : 4.5;
    const roundedRatio = Math.round(ratio * 100) / 100;

    findings.push({
      filePath,
      selector: rule.selector,
      color: rule.color,
      backgroundColor: effectiveBg,
      ratio: roundedRatio,
      requiredRatio,
      isLargeText,
      passes: ratio >= requiredRatio,
    });
  }

  return findings;
}
