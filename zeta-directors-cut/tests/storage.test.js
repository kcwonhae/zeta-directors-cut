import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveProject, loadProject, loadIndex, deleteProject, saveActiveProjectId, loadActiveProjectId } from '../modules/storage.js';
import { createProject, normalizeProject, serializeProject, parseProjectImport, addIdea } from '../modules/projects.js';
import { saveVersion } from '../modules/versions.js';
import { buildZetaPasteSections, describeSecretRule } from '../modules/zeta-export.js';
import { createHotelProject, createMemoryStorageArea, NOW } from './helpers.js';

test('저장 후 복원, 작품 목록 갱신', async () => {
  const area = createMemoryStorageArea();
  const { project } = createHotelProject();
  saveVersion(project, '', NOW);
  await saveProject(project, area);
  const loaded = await loadProject(project.id, area);
  assert.equal(loaded.scenario.title, '폭설 속의 호텔');
  assert.equal(loaded.versions.length, 1);
  assert.equal((await loadIndex(area))[0].title, '폭설 속의 호텔');
});

test('작품 간 데이터 분리', async () => {
  const area = createMemoryStorageArea();
  const a = createProject('A', NOW);
  const b = createProject('B', NOW);
  a.scenario.genre = '추리';
  await saveProject(a, area);
  await saveProject(b, area);
  assert.equal((await loadProject(b.id, area)).scenario.genre, '');
  await deleteProject(a.id, area);
  assert.equal(await loadProject(a.id, area), null);
  assert.deepEqual((await loadIndex(area)).map(i => i.id), [b.id]);
  await saveActiveProjectId(b.id, area);
  assert.equal(await loadActiveProjectId(area), b.id);
});

test('손상된 데이터 복구', () => {
  assert.equal(normalizeProject('broken', NOW), null);
  const project = normalizeProject({
    id: 'p_1',
    scenario: { title: '복구', characters: [{ id: 'c_1', name: '도윤' }, { name: 'ID 없음' }], episodes: 'x' },
    testRuns: [{ id: 't_1', checks: [{ id: 'ck', result: '이상한값' }] }],
    issues: [{ id: 'is_1', status: '???' }]
  }, NOW);
  assert.equal(project.scenario.characters.length, 1);
  assert.deepEqual(project.scenario.episodes, []);
  assert.equal(project.testRuns[0].checks[0].result, 'unchecked');
  assert.equal(project.issues[0].status, 'open');
  assert.deepEqual(project.brief, { mood: '', conflict: '', endingStyle: '' });
});

test('내보내기/가져오기: 새 ID로 가져오고, 참고 장면은 기본으로 빠진다', () => {
  const { project } = createHotelProject();
  addIdea(project, { note: '내 메모', reference: { text: '다른 작품 장면' } }, NOW);
  saveVersion(project, '', NOW);

  const json = serializeProject(project, { includeReferences: false }, NOW);
  assert.doesNotMatch(json, /다른 작품 장면/);
  assert.equal(project.ideas[0].reference.text, '다른 작품 장면', '원본은 그대로');

  const result = parseProjectImport(json, NOW);
  assert.equal(result.ok, true);
  assert.notEqual(result.project.id, project.id);
  assert.equal(result.project.versions.length, 1);
  assert.equal(result.project.ideas[0].note, '내 메모');

  assert.equal(parseProjectImport('not json', NOW).error, 'INVALID_JSON');
  assert.equal(parseProjectImport('{"format":"other"}', NOW).error, 'WRONG_FORMAT');
});

test('제타 제작 화면용 복사 텍스트에 공개 시점 규칙이 들어간다', () => {
  const { s, culprit } = createHotelProject();
  s.episodes[0].opening = '눈보라 속에 호텔에 도착한다.';
  assert.equal(describeSecretRule(s, culprit), '(서준의 비밀) 서준이 범인이다 EP.04 지하실의 비밀 전에는 어떤 인물도 이 사실을 말하거나 암시하지 않는다.');
  const sections = buildZetaPasteSections(s);
  assert.ok(sections.some(sec => sec.id === 'intro' && sec.text === '눈보라 속에 호텔에 도착한다.'));
  assert.ok(sections.find(sec => sec.id === 'details').text.includes('[공개 시점이 정해진 비밀]'));
});
