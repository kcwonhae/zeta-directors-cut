import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isZetaUrl, getPlotIdFromUrl } from '../modules/zeta-page.js';

test('제타 주소 인식과 플롯 ID', () => {
  assert.equal(isZetaUrl('https://zeta-ai.io/ko/plots/be40ed3e-71f0-4165-b6f4-894ca8ace9e0/profile'), true);
  assert.equal(getPlotIdFromUrl('https://zeta-ai.io/ko/plots/be40ed3e-71f0-4165-b6f4-894ca8ace9e0/profile'), 'be40ed3e-71f0-4165-b6f4-894ca8ace9e0');
  assert.equal(getPlotIdFromUrl('https://zeta-ai.io/ko'), null);
  assert.equal(isZetaUrl('https://example.com/plots/x'), false);
  assert.equal(isZetaUrl('잘못된 주소'), false);
});
