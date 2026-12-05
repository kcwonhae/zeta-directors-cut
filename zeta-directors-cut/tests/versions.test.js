import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveVersion, restoreVersion, diffScenarios, getWorkingCopyChanges, getChangedIds } from '../modules/versions.js';
import { addEpisode, moveEpisode, addEpisodeItem } from '../modules/scenario.js';
import { createHotelProject, NOW } from './helpers.js';

test('첫 버전은 v1, 바뀐 것이 없으면 저장하지 않는다', () => {
  const { project } = createHotelProject();
  const v1 = saveVersion(project, '', NOW);
  assert.equal(v1.ok, true);
  assert.equal(v1.version.number, 1);
  assert.equal(v1.version.note, '초기 시나리오');
  assert.deepEqual(saveVersion(project, '', NOW), { ok: false, error: 'NO_CHANGES' });
});

test('버전은 복사본이다: 작업본을 고쳐도 저장된 버전은 그대로다', () => {
  const { project, culprit } = createHotelProject();
  const { version } = saveVersion(project, '', NOW);
  culprit.text = '바뀐 내용';
  assert.equal(version.scenario.secrets[0].text, '서준이 범인이다');
});

test('수정 전후 비교: 필드 변경, 공개 회차, 추가·삭제, 필수 사건', () => {
  const { project, culprit, ep3, ep2, s } = createHotelProject();
  saveVersion(project, '', NOW);
  culprit.revealEpisodeId = ep3.id;
  s.characters.pop();
  addEpisode(s, '에필로그');
  const ev = addEpisodeItem(s, ep2.id, 'requiredEvents'); ev.text = '정전이 일어난다';

  const changes = getWorkingCopyChanges(project);
  const reveal = changes.find(c => c.field === 'revealEpisodeId');
  assert.equal(reveal.before, 'EP.04 지하실의 비밀');
  assert.equal(reveal.after, 'EP.03 모두가 거짓말을 한다');
  assert.ok(changes.some(c => c.kind === 'removed' && c.area === 'characters'));
  assert.ok(changes.some(c => c.kind === 'added' && c.area === 'episodes' && c.after.includes('에필로그')));
  const evChange = changes.find(c => c.area === 'events');
  assert.equal(evChange.kind, 'added');
  assert.equal(evChange.parentId, ep2.id);

  const ids = getChangedIds(changes);
  assert.ok(ids.has(culprit.id));
  assert.ok(ids.has(ep2.id), '필수 사건이 바뀐 에피소드도 표시된다');
});

test('순서 변경은 moved로 기록, 뒤에 추가해서 번호가 그대로면 기록하지 않음', () => {
  const { project, ep4, s } = createHotelProject();
  saveVersion(project, '', NOW);
  addEpisode(s, '에필로그');
  assert.equal(getWorkingCopyChanges(project).filter(c => c.kind === 'moved').length, 0);
  moveEpisode(s, ep4.id, -1);
  const moved = getWorkingCopyChanges(project).filter(c => c.kind === 'moved');
  assert.ok(moved.length >= 1);
});

test('버전 복원: 작업본만 바뀌고 버전·테스트 기록은 그대로', () => {
  const { project, culprit, ep3 } = createHotelProject();
  const v1 = saveVersion(project, '', NOW).version;
  culprit.revealEpisodeId = ep3.id;
  const v2 = saveVersion(project, '공개 조건 변경', NOW).version;
  project.testRuns.push({ id: 't_x', versionId: v2.id, episodeId: ep3.id, checks: [] });

  restoreVersion(project, v1.id);
  assert.equal(project.scenario.secrets[0].revealEpisodeId, v1.scenario.secrets[0].revealEpisodeId);
  assert.equal(project.versions.length, 2);
  assert.equal(project.testRuns[0].versionId, v2.id, '과거 테스트는 원래 버전을 가리킨다');
  assert.ok(getWorkingCopyChanges(project).length > 0, 'v2 대비 달라진 작업본');

  const v3 = saveVersion(project, 'v1로 되돌림', NOW).version;
  assert.equal(v3.number, 3, '복원 후 저장하면 새 번호');
});

test('같은 시나리오 비교는 빈 목록', () => {
  const { s } = createHotelProject();
  assert.deepEqual(diffScenarios(s, JSON.parse(JSON.stringify(s))), []);
});
