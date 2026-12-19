import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { renderIcon } from '../src/render.ts';

describe('renderIcon', () => {
  test('regular icons serialize to inline SVG with inherited color and 1em size', async () => {
    const html = await renderIcon({ name: 'home' });
    assert.equal(html.startsWith('<svg '), true);
    assert.ok(html.includes('viewBox="0 0 24 24"'));
    assert.ok(html.includes('focusable="false"'));
    assert.ok(html.includes('aria-hidden="true"'));
    assert.ok(html.includes('fill:currentColor'));
    assert.ok(html.includes('width:var(--fluent-icon-size,var(--_fluent-icon-size,1em))'));
    assert.ok(html.includes('<path d="'));
    assert.equal(html.includes('<script'), false);
    assert.equal(html.includes('fluent-icon>'), false);
    assert.equal(html.includes('role="img"'), false);
  });

  test('color icons keep gradients and unique IDs across repeats', async () => {
    const first = await renderIcon({ name: 'mail', variant: 'color', size: 24, label: 'Inbox' });
    const second = await renderIcon({ name: 'mail', variant: 'color', size: 24 });
    assert.ok(first.includes('role="img"'));
    assert.ok(first.includes('aria-label="Inbox"'));
    assert.ok(first.includes('linearGradient'));
    assert.ok(first.includes('fill:none'));
    assert.ok(first.includes('--_fluent-icon-size:24px'));

    const ids = (html: string) => [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]!);
    const refs = (html: string) => [...html.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]!);
    const firstIds = ids(first);
    const secondIds = ids(second);
    assert.ok(firstIds.length > 0);
    assert.equal(new Set(firstIds).size, firstIds.length);
    assert.equal(firstIds.some((id) => secondIds.includes(id)), false);
    for (const ref of refs(first)) assert.ok(firstIds.includes(ref));
    for (const ref of refs(second)) assert.ok(secondIds.includes(ref));
  });

  test('unknown and invalid names throw at build time', async () => {
    await assert.rejects(renderIcon({ name: 'not-a-real-fluent-icon' }), /Unknown Fluent icon/);
    await assert.rejects(renderIcon({ name: '../home' }), /Unknown Fluent icon/);
    await assert.rejects(renderIcon({ name: '' }), /Unknown Fluent icon/);
    await assert.rejects(renderIcon({ name: '__proto__' }), /Unknown Fluent icon/);
  });

  test('labels are HTML-escaped and flipRtl is a CSS hook, not JavaScript', async () => {
    const html = await renderIcon({ name: 'arrow-left', flipRtl: true, label: 'Go "home" <here>' });
    assert.ok(html.includes('flip-rtl'));
    assert.ok(html.includes('aria-label="Go &quot;home&quot; &lt;here&gt;"'));
    assert.equal(html.includes('dir='), false);
    assert.equal(html.includes('<script'), false);
  });
});
