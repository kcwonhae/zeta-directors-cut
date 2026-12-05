import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCreativeRequest, parseAiResult, applyProposal, extractJsonText } from '../modules/ai-bridge.js';
import { createProject, addIdea } from '../modules/projects.js';
import { createHotelProject, NOW } from './helpers.js';

const SAMPLE_RESULT = `좋아요! 제안은 다음과 같습니다.
\`\`\`json
{
  "characters": [{ "name": "유나", "role": "투숙객", "personality": "조용함", "motivation": "언니를 찾는다" }, { "role": "이름 없음" }],
  "secrets": [{ "text": "유나는 실종자의 동생이다", "owner": "유나", "revealEpisode": "EP.03", "keywords": ["동생"] },
              { "text": "지배인이 장부를 숨겼다", "owner": "지배인", "revealEpisode": 9 }],
  "episodes": [{ "title": "에필로그", "requiredEvents": ["진실이 밝혀진다"], "branches": [{ "choice": "떠난다", "outcome": "열린 결말" }] }],
  "endings": [{ "title": "진범 체포", "condition": "모든 단서 확보" }],
  "conflicts": ["EP.02에서 서준의 알리바이가 약하다"],
  "mood": "무시될 항목"
}
\`\`\``;

test('요청문에는 내 메모는 들어가고 참고 장면은 들어가지 않는다', () => {
  const project = createProject('폭설 속의 호텔', NOW);
  project.brief.mood = '긴장감';
  addIdea(project, { title: '아이디어', note: '내 메모 내용', reference: { text: '다른 사람 작품의 문장' } }, NOW);
  const request = buildCreativeRequest(project, 'outline');
  assert.match(request, /내 메모 내용/);
  assert.match(request, /분위기: 긴장감/);
  assert.doesNotMatch(request, /다른 사람 작품의 문장/);
  assert.match(request, /"revealEpisode": 4/);
});

test('코드 블록 안의 JSON을 꺼내 검증하고, 잘못된 항목은 경고로 남긴다', () => {
  const result = parseAiResult(SAMPLE_RESULT);
  assert.equal(result.ok, true);
  assert.equal(result.proposal.characters.length, 1);
  assert.equal(result.proposal.secrets[0].revealEpisode, 3);
  assert.equal(result.proposal.conflicts.length, 1);
  assert.ok(result.warnings.some(w => w.includes('mood')));
  assert.ok(result.warnings.some(w => w.includes('characters 2번째')));
});

test('형식 오류 처리', () => {
  assert.equal(parseAiResult('').error, 'EMPTY');
  assert.equal(parseAiResult('JSON이 없는 답변').error, 'NO_JSON');
  assert.equal(parseAiResult('{ "characters": [ }').error, 'INVALID_JSON');
  assert.equal(parseAiResult('{ "characters": [] }').error, 'NOTHING_USABLE');
  assert.equal(parseAiResult('{"characters": "배열 아님", "premise": "소개"}').ok, true);
  assert.equal(extractJsonText('앞 설명 {"a":1} 뒤 설명'), '{"a":1}');
});

test('고른 제안만 반영하고, 인물 이름과 회차 번호를 ID로 연결한다', () => {
  const { s } = createHotelProject();
  const { proposal } = parseAiResult(SAMPLE_RESULT);
  const yuna = proposal.characters[0];
  const secret = proposal.secrets[0];
  const unknownOwner = proposal.secrets[1];
  const before = { characters: s.characters.length, secrets: s.secrets.length, episodes: s.episodes.length };

  const { added, warnings } = applyProposal(s, proposal, [yuna.pid, secret.pid, unknownOwner.pid]);

  assert.deepEqual(added, { characters: 1, episodes: 0, secrets: 2, endings: 0 });
  assert.equal(s.characters.length, before.characters + 1);
  assert.equal(s.episodes.length, before.episodes, '고르지 않은 에피소드는 추가되지 않는다');
  const added1 = s.secrets[before.secrets];
  assert.equal(added1.ownerId, s.characters.find(c => c.name === '유나').id);
  assert.equal(added1.revealEpisodeId, s.episodes[2].id);
  const added2 = s.secrets[before.secrets + 1];
  assert.equal(added2.ownerId, null);
  assert.equal(added2.revealEpisodeId, null);
  assert.equal(warnings.length, 2);
});

test('작품 소개는 덮어쓰지 않고 덧붙인다', () => {
  const { s } = createHotelProject();
  const { proposal } = parseAiResult('{"premise": "AI가 제안한 소개"}');
  applyProposal(s, proposal, ['premise']);
  assert.equal(s.premise, '폭설로 고립된 호텔에서 투숙객이 사라진다.\n\nAI가 제안한 소개');
});
