// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { sanitizeTeachingSvg } from '../src/core/ai/svg-sanitizer';

describe('P0 Security: SVG Sanitizer Post-DOMPurify Bypass Prevention', () => {
  it('blocks data-step="...><img onerror=...>" breakout after DOMPurify', () => {
    const payload =
      '<svg viewBox="0 0 300 120" width="500" height="300" data-step="1><img src=x onerror=alert(1)>">' +
      '<rect x="10" y="10" width="120" height="50" />' +
      '</svg>';

    const out = sanitizeTeachingSvg(payload, 'test_scope_');
    expect(out).toContain('<svg');
    expect(out).toContain('wl-diagram-svg');
    expect(out).not.toMatch(/onerror\s*=/i);
    expect(out).not.toContain('<img');
    expect(out).not.toMatch(/\bwidth=["']500["']/i);
    expect(out).not.toMatch(/\bheight=["']300["']/i);
    // Parse output back via DOM to verify zero stray <img> or script elements exist
    const container = document.createElement('div');
    container.innerHTML = out;
    expect(container.querySelectorAll('img, script, foreignObject, iframe')).toHaveLength(0);
    expect(container.querySelector('svg')?.classList.contains('wl-diagram-svg')).toBe(true);
    expect(container.querySelector('rect')?.getAttribute('fill')).toBe('var(--sheet)');
  });

  it('prevents $& / $\' replacement injection in id scoping and avoids duplicate class attributes', () => {
    const payload =
      '<svg class="custom-art" viewBox="0 0 200 100">' +
      '<defs><marker id="$&$\'arrow"><path d="M0 0 L6 3 L0 6 Z" /></marker></defs>' +
      '<path d="M10 50 L180 50" stroke="var(--primary)" marker-end="url(#$&$\'arrow)" />' +
      '<rect x="10" y="10" width="100" height="40" fill="#000000" />' +
      '</svg>';

    const out = sanitizeTeachingSvg(payload, 'p0_');
    const container = document.createElement('div');
    container.innerHTML = out;
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.classList.contains('custom-art')).toBe(true);
    expect(svg?.classList.contains('wl-diagram-svg')).toBe(true);
    // Must never produce two class="..." attributes on <svg>
    expect(out.match(/\bclass\s*=/gi)?.length).toBe(1);

    const marker = container.querySelector('marker');
    expect(marker?.getAttribute('id')).toBe('p0_$&$\'arrow');
    const line = container.querySelector('path[marker-end]');
    expect(line?.getAttribute('marker-end')).toBe('url(#p0_$&$\'arrow)');
    expect(line?.getAttribute('stroke')).toBe('var(--accent)');
    expect(container.querySelector('rect')?.getAttribute('fill')).toBe('var(--sheet)');
  });

  it('prevents breakout via data-say containing ><img onerror=...> payload', () => {
    const payload =
      '<svg viewBox="0 0 260 100" data-say="提示><img src=x onerror=alert(1)>">' +
      '<rect x="10" y="10" width="100" height="40" />' +
      '</svg>';

    const out = sanitizeTeachingSvg(payload, 'say_');
    expect(out).toContain('<svg');
    const container = document.createElement('div');
    container.innerHTML = out;
    expect(container.querySelectorAll('img, script, foreignObject, iframe')).toHaveLength(0);
    expect(container.querySelectorAll('[onerror]')).toHaveLength(0);
    expect(container.querySelector('svg')?.classList.contains('wl-diagram-svg')).toBe(true);
  });
});
