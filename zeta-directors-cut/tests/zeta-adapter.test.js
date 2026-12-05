// content/zeta-adapter.js는 브라우저용 일반 스크립트라, 가짜 window/document를 넣은 상자(vm)에서 실행해 확인한다.
// 실제 제타 화면에서의 동작은 이 테스트로 확인되지 않는다. (docs/TEST_CASES.md 참고)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function loadAdapter(selectionText, activeElement) {
  const source = readFileSync(new URL('../content/zeta-adapter.js', import.meta.url), 'utf8');
  const context = {
    window: { getSelection: () => ({ toString: () => selectionText }) },
    document: { title: '제타 대화방', activeElement: activeElement || null },
    location: { href: 'https://zeta-ai.io/ko/plots/abc/chat' }
  };
  vm.createContext(context);
  vm.runInContext(source + '\nthis.ZetaAdapter = ZetaAdapter;', context);
  return context.ZetaAdapter;
}

test('사용자가 선택한 글자만 가져온다', () => {
  const adapter = loadAdapter('  하린: "서준 씨가 범인이에요."  ');
  const scene = adapter.getSelectedScene();
  assert.equal(scene.text, '하린: "서준 씨가 범인이에요."');
  assert.equal(scene.truncated, false);
  assert.equal(scene.url, 'https://zeta-ai.io/ko/plots/abc/chat');
});

test('선택이 없으면 빈 글자 (패널은 "선택한 글자가 없어요" 안내로 대체)', () => {
  assert.equal(loadAdapter('').getSelectedScene().text, '');
});

test('너무 긴 선택은 앞부분만 가져온다', () => {
  const adapter = loadAdapter('가'.repeat(5000));
  const scene = adapter.getSelectedScene();
  assert.equal(scene.text.length, adapter.MAX_SCENE_LENGTH);
  assert.equal(scene.truncated, true);
});

test('입력창 안에서 선택한 글자도 읽는다', () => {
  const textarea = { value: '앞 선택한부분 뒤', selectionStart: 2, selectionEnd: 7 };
  assert.equal(loadAdapter('', textarea).getSelectedScene().text, '선택한부분');
});
