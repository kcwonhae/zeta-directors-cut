import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getRestrictedSecrets, removeEpisode, moveEpisode, removeCharacter, setScenarioField,
  addEpisode, addEpisodeItem, removeEpisodeItem, getEpisodeLabel, getSecretsOf
} from '../modules/scenario.js';
import { createProject, addIdea, deleteIdea } from '../modules/projects.js';
import { createHotelProject, NOW } from './helpers.js';

test('작품 생성과 기본 정보 수정', () => {
  const project = createProject('새 작품', NOW);
  assert.equal(project.scenario.title, '새 작품');
  assert.equal(setScenarioField(project.scenario, ['genre'], '추리'), true);
  assert.equal(project.scenario.genre, '추리');
  assert.equal(setScenarioField(project.scenario, ['없는필드'], 'x'), false);
  assert.equal(setScenarioField(project.scenario, ['episodes', 'ep_없음', 'title'], 'x'), false);
});

test('경로로 깊은 항목을 고친다 (에피소드 필수 사건, 비밀 키워드)', () => {
  const { s, ep2, ev, culprit } = createHotelProject();
  setScenarioField(s, ['episodes', ep2.id, 'requiredEvents', ev.id, 'text'], '투숙객이 실종된다');
  assert.equal(ev.text, '투숙객이 실종된다');
  setScenarioField(s, ['secrets', culprit.id, 'keywords'], '범인, 서준, 범인');
  assert.deepEqual(culprit.keywords, ['범인', '서준']);
  setScenarioField(s, ['secrets', culprit.id, 'revealEpisodeId'], '');
  assert.equal(culprit.revealEpisodeId, null);
  assert.equal(setScenarioField(s, ['secrets', culprit.id, 'id'], 'hack'), false, 'ID는 바꿀 수 없다');
});

test('EP.04 공개 비밀은 EP.01~03에서만 비공개 항목이 된다', () => {
  const { s, ep1, ep2, ep3, ep4, culprit } = createHotelProject();
  for (const ep of [ep1, ep2, ep3]) assert.deepEqual(getRestrictedSecrets(s, ep.id).map(x => x.id), [culprit.id]);
  assert.deepEqual(getRestrictedSecrets(s, ep4.id), []);
});

test('공개 회차가 없는 비밀은 모든 회차에서 비공개', () => {
  const { s, ep4, culprit } = createHotelProject();
  culprit.revealEpisodeId = null;
  assert.equal(getRestrictedSecrets(s, ep4.id).length, 1);
});

test('에피소드 순서를 바꾸면 공개 규칙도 새 순서를 따른다', () => {
  const { s, ep4, culprit, ep2 } = createHotelProject();
  moveEpisode(s, ep4.id, -1); moveEpisode(s, ep4.id, -1); // EP.04를 두 번째 자리로
  assert.equal(getEpisodeLabel(s, ep4.id), 'EP.02 지하실의 비밀');
  assert.equal(getRestrictedSecrets(s, ep2.id).some(x => x.id === culprit.id), false, '이제 공개 회차 뒤이므로');
});

test('에피소드 추가와 삭제, 삭제 시 공개 회차는 미정이 된다', () => {
  const { s, ep4, culprit } = createHotelProject();
  const ep5 = addEpisode(s, '에필로그');
  assert.equal(s.episodes.length, 5);
  const item = addEpisodeItem(s, ep5.id, 'requiredEvents');
  removeEpisodeItem(s, ep5.id, 'requiredEvents', item.id);
  assert.equal(ep5.requiredEvents.length, 0);
  removeEpisode(s, ep4.id);
  assert.equal(s.episodes.length, 4);
  assert.equal(culprit.revealEpisodeId, null);
});

test('인물을 지우면 비밀은 남고 소유자만 비워진다', () => {
  const { s, seojun, culprit } = createHotelProject();
  assert.equal(getSecretsOf(s, seojun.id).length, 1);
  removeCharacter(s, seojun.id);
  assert.equal(s.secrets.length, 1);
  assert.equal(culprit.ownerId, null);
});

test('아이디어: 내 메모와 참고 장면은 분리 저장된다', () => {
  const project = createProject('x', NOW);
  const idea = addIdea(project, { title: '고립된 호텔', note: '모두가 거짓말을 하는 추리', reference: { text: '다른 작품의 장면', url: 'https://zeta-ai.io/ko/plots/a' } }, NOW);
  assert.equal(idea.note, '모두가 거짓말을 하는 추리');
  assert.equal(idea.reference.text, '다른 작품의 장면');
  const empty = addIdea(project, { note: '메모만', reference: { text: '   ' } }, NOW);
  assert.equal(empty.reference, null, '빈 참고 장면은 저장하지 않는다');
  assert.equal(deleteIdea(project, idea.id), true);
  assert.equal(project.ideas.length, 1);
});
