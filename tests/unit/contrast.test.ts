import { describe, expect, it } from 'vitest';
import {
  analyzeCssContrast,
  computeContrastRatio,
  parseCssColor,
} from '../../src/core/contrast';

describe('contrast (WCAG 2.1 luminance & CSS contrast analysis)', () => {
  it('parses hex, rgb/rgba, hsl/hsla, CSS4 syntax, and named CSS colors', () => {
    expect(parseCssColor('#000')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseCssColor('#ffffff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('#ff008080')).toEqual({
      r: 255,
      g: 0,
      b: 128,
      a: 128 / 255,
    });
    expect(parseCssColor('rgb(31, 36, 41)')).toEqual({ r: 31, g: 36, b: 41, a: 1 });
    expect(parseCssColor('rgba(255, 0, 0, 0.5)')).toEqual({ r: 255, g: 0, b: 0, a: 0.5 });
    expect(parseCssColor('rgb(100% 50% 0% / 50%)')).toEqual({ r: 255, g: 128, b: 0, a: 0.5 });
    expect(parseCssColor('hsl(120, 100%, 25%)')).toEqual({ r: 0, g: 128, b: 0, a: 1 });
    expect(parseCssColor('rebeccapurple !important')).toEqual({ r: 102, g: 51, b: 153, a: 1 });
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseCssColor('inherit')).toBeNull();
    expect(parseCssColor('var(--text-color)')).toBeNull();
  });

  it('computes exact WCAG 2.1 contrast ratios', () => {
    expect(computeContrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 2);
    expect(computeContrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 2);
    expect(computeContrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(computeContrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(computeContrastRatio('#9c9c9c', '#ffffff')).toBeCloseTo(2.75, 2);
    // Semi-transparent black over white
    const alphaRatio = computeContrastRatio('rgba(0, 0, 0, 0.5)', '#ffffff');
    expect(alphaRatio).not.toBeNull();
    expect(alphaRatio!).toBeLessThan(4.5);
    expect(alphaRatio!).toBeGreaterThan(3.5);
  });

  it('analyzes CSS stylesheets with 4.5:1 normal and 3.0:1 large text thresholds', () => {
    const css = `
      /* Editorial stylesheet */
      body { color: #222222; background-color: #ffffff; }
      .low-contrast { color: #9c9c9c; background-color: #ffffff; }
      h1 { color: #777777; background-color: #ffffff; }
      .big-bold { color: #777777; background: #ffffff; font-size: 19px; font-weight: bold; }
      .dark-box { background-color: #111111; }
      .dark-box p { color: #f5f5f5; }
      @media (prefers-color-scheme: dark) {
        body { color: #eeeeee; }
      }
    `;

    const findings = analyzeCssContrast(css, 'OEBPS/styles/book.css');
    const bySelector = new Map(findings.map((f) => [f.selector, f]));

    expect(bySelector.get('body')?.passes).toBe(true);
    expect(bySelector.get('.low-contrast')?.passes).toBe(false);
    expect(bySelector.get('.low-contrast')?.requiredRatio).toBe(4.5);

    // #777 on #fff is 4.48:1: passes for h1 and big bold text (3.0:1 threshold)
    expect(bySelector.get('h1')?.isLargeText).toBe(true);
    expect(bySelector.get('h1')?.passes).toBe(true);
    expect(bySelector.get('.big-bold')?.isLargeText).toBe(true);
    expect(bySelector.get('.big-bold')?.passes).toBe(true);

    // Ancestor background inheritance prevents false positive on dark cards
    expect(bySelector.get('.dark-box p')?.backgroundColor).toBe('#111111');
    expect(bySelector.get('.dark-box p')?.passes).toBe(true);
  });
});
