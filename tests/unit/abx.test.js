import assert from 'node:assert/strict';
import test from 'node:test';
import { verdict } from '../../src/abx.js';

test('só o acerto total conta como diferença audível', () => {
  assert.match(verdict(6), /muda o som/);
  assert.match(verdict(5), /repita/);
  for (const hits of [0, 3, 4]) assert.match(verdict(hits), /chute/);
});
