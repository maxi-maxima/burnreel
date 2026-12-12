import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assemble } from '../build.mjs';

test('HTML is self-contained, deterministic and permits only its exact app script', async () => {
  const html = await assemble();
  assert.equal(html, await assemble());
  assert.doesNotMatch(html, /<(?:img|script|link)[^>]*(?:src|href)=["'](?:https?:|\/)/i);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /worker-src blob:/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  const hash = createHash('sha256').update(scripts[0][1]).digest('base64');
  assert.ok(html.includes("script-src 'sha256-" + hash + "'"));
  assert.doesNotMatch(html, /(?:localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|sendBeacon)/);
});
