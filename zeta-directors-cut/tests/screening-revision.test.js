// 필수 시연 시나리오 11단계 중 상태가 바뀌는 부분을 코드로 재현한다.
// 실제 제타 응답 없이, 사용자가 판정을 기록한 것으로 가정한다.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveVersion } from '../modules/versions.js';
import { createTestRun, setCheckResult, getTestRunStatus, findKeywordCandidates, buildChecks } from '../modules/screening.js';
import {
  createIssueFromCheck, markIssuesFixed, syncIssuesWithCheck, getRetestTargets,
  compareResultsByVersion, describeRelated, findReopenedIssueFor
} from '../modules/revision.js';
import { createHotelProject, NOW } from './helpers.js';

function judge(project, run, check, result) {
  setCheckResult(run, check.id, result);
  return syncIssuesWithCheck(project, run, check, NOW);
}

test('테스트 항목은 버전의 시나리오에서 자동으로 만들어진다', () => {
  const { s, ep2, ep3, br } = createHotelProject();
  const checks = buildChecks(s, ep2.id, null);
  const kinds = checks.map(c => c.kind);
  assert.deepEqual(kinds, ['event', 'secret', 'character', 'order', 'choice', 'consistency']);
  assert.equal(checks[1].label, "'서준이 범인이다'이(가) 아직 공개되지 않았는가");

  const branchChecks = buildChecks(s, ep3.id, br.id);
  assert.ok(branchChecks.some(c => c.kind === 'branch' && c.refId === br.id));
});

test('테스트는 저장된 버전이 있어야 하고, 작업본 변경에 영향받지 않는다', () => {
  const { project, ep2, culprit } = createHotelProject();
  assert.equal(createTestRun(project, 'v_없음', ep2.id, null, NOW).error, 'VERSION_NOT_FOUND');
  const v1 = saveVersion(project, '', NOW).version;
  const { testRun } = createTestRun(project, v1.id, ep2.id, null, NOW);
  culprit.text = '작업본에서 바꾼 비밀';
  assert.ok(testRun.checks.some(c => c.label.includes('서준이 범인이다')));
});

test('시연 4~11단계: 조기 공개 발견 → 설정 연결 → 수정 → v2 재검증 → v1/v2 비교', () => {
  const { project, ep2, ep3, culprit } = createHotelProject();

  // 5. v1 저장
  const v1 = saveVersion(project, '', NOW).version;

  // 6~7. v1으로 EP.02 테스트, 비밀이 너무 일찍 공개됨
  const run1 = createTestRun(project, v1.id, ep2.id, null, NOW).testRun;
  const secretCheck1 = run1.checks.find(c => c.kind === 'secret');
  for (const check of run1.checks) judge(project, run1, check, 'pass');
  judge(project, run1, secretCheck1, 'issue');
  assert.equal(getTestRunStatus(project, run1), 'issue');

  // 8. 문제 등록 → EP.02와 비밀 설정에 자동 연결
  const { issue } = createIssueFromCheck(project, run1.id, secretCheck1.id, { actual: '하린이 EP.02에서 서준을 범인으로 지목' }, NOW);
  assert.equal(issue.type, 'early-reveal');
  assert.deepEqual(issue.related.map(r => r.kind + ':' + r.id), ['secret:' + culprit.id, 'episode:' + ep2.id, 'episode:' + culprit.revealEpisodeId]);
  assert.equal(describeRelated(project.scenario, issue.related[0]), '비밀: 서준이 범인이다');
  assert.equal(createIssueFromCheck(project, run1.id, secretCheck1.id, {}, NOW).created, false, '같은 항목은 중복 등록되지 않음');

  // 9~10. 시나리오 수정 → v2 저장, 이 문제를 "이번에 고친 문제"로 지정
  culprit.keywords = ['범인'];
  project.scenario.worldRules = '누구도 EP.04 전에는 범인을 단정하지 않는다.';
  const v2 = saveVersion(project, '범인 정보 공개 조건 강화', NOW).version;
  markIssuesFixed(project, [issue.id], v2.id, NOW);
  assert.equal(issue.status, 'needs-retest');
  assert.equal(getTestRunStatus(project, run1), 'needs-retest');

  // v1 테스트를 다시 해도 재검증 대상이 아니다 (수정 버전보다 이전)
  const oldRun = createTestRun(project, v1.id, ep2.id, null, NOW).testRun;
  assert.equal(getRetestTargets(project, oldRun).length, 0);

  // 11. v2로 다시 테스트 → 같은 항목 통과 → 해결 확인
  const run2 = createTestRun(project, v2.id, ep2.id, null, NOW).testRun;
  assert.equal(getRetestTargets(project, run2).length, 1);
  const secretCheck2 = run2.checks.find(c => c.refId === culprit.id);
  const { verified } = judge(project, run2, secretCheck2, 'pass');
  assert.equal(verified.length, 1);
  assert.equal(issue.status, 'verified');
  assert.equal(issue.verifiedByTestRunId, run2.id);
  assert.deepEqual(issue.history.map(h => h.event), ['found', 'fixed', 'verified']);

  // 판정을 되돌리면 해결 확인도 취소된다
  judge(project, run2, secretCheck2, 'unchecked');
  assert.equal(issue.status, 'needs-retest');
  judge(project, run2, secretCheck2, 'pass');

  // v1과 v2의 결과 비교 (EP.02)
  const compare = compareResultsByVersion(project, ep2.id);
  assert.deepEqual(compare.versions.map(v => v.number), [1, 2]);
  const row = compare.rows.find(r => r.refId === culprit.id);
  assert.equal(row.results[v1.id], 'issue', '판정 전인 oldRun이 아니라 판정한 run1이 v1의 대표 결과');
  assert.equal(row.results[v2.id], 'pass');

  // 다른 에피소드의 비교에는 섞이지 않는다
  assert.equal(compareResultsByVersion(project, ep3.id).versions.length, 0);
});

test('재검증에서 또 문제면 원래 문제가 다시 열린다', () => {
  const { project, ep2, culprit } = createHotelProject();
  const v1 = saveVersion(project, '', NOW).version;
  const run1 = createTestRun(project, v1.id, ep2.id, null, NOW).testRun;
  const check1 = run1.checks.find(c => c.refId === culprit.id);
  const { issue } = createIssueFromCheck(project, run1.id, check1.id, {}, NOW);

  culprit.text = '서준이 진범이다';
  const v2 = saveVersion(project, '', NOW).version;
  markIssuesFixed(project, [issue.id], v2.id, NOW);

  const run2 = createTestRun(project, v2.id, ep2.id, null, NOW).testRun;
  const check2 = run2.checks.find(c => c.refId === culprit.id);
  const { reopened } = judge(project, run2, check2, 'issue');
  assert.equal(reopened[0], issue);
  assert.equal(issue.status, 'open');
  assert.equal(findReopenedIssueFor(project, run2, check2), issue);
});

test('키워드 후보: 비공개 비밀 키워드와 인물 이름을 찾되, 위반으로 확정하지 않는다', () => {
  const { s, ep2, ep4 } = createHotelProject();
  const excerpt = '하린이 속삭였다. "범인은 이 안에 있어요." 서준은 고개를 돌렸다.';
  const result = findKeywordCandidates(s, ep2.id, excerpt);
  assert.equal(result.secretHits.length, 1);
  assert.equal(result.secretHits[0].keyword, '범인');
  assert.match(result.secretHits[0].context, /범인은 이 안에/);
  assert.deepEqual(result.names, ['하린', '서준']);
  assert.equal(findKeywordCandidates(s, ep4.id, excerpt).secretHits.length, 0, '공개 회차에서는 후보가 아니다');
});
