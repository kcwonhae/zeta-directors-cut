// =============================================================
// revision.js — 테스트에서 발견한 문제의 수명 주기 (Script Debugger).
//
//   open ──(이 문제를 반영한 버전 저장)──▶ needs-retest ──(새 버전 테스트에서 같은 항목 통과)──▶ verified
//     ▲                                        │
//     └──────(새 버전 테스트에서 같은 항목이 또 문제)──┘
//
// 문제는 테스트 항목(check)에서 만들어지고, 항목의 kind·refId로 관련 설정과 연결된다.
// 같은 refId는 버전이 달라도 같은 설정을 가리키므로(ID는 버전 사이에서 유지됨)
// "v1에서 실패한 그 항목이 v2에서 통과했는가"를 자동으로 판단할 수 있다.
//
// 새 문제 유형을 추가하려면 ISSUE_TYPES와 TYPE_BY_CHECK_KIND를,
// 관련 설정 연결 규칙을 바꾸려면 findRelatedSettings()를 고친다.
// =============================================================

import { createId, findById } from './common.js';
import { getEpisodeLabel } from './scenario.js';
import { findVersion } from './versions.js';
import { findTestRun } from './screening.js';

export const ISSUE_TYPES = {
  'early-reveal': '정보 조기 공개',
  'missing-event': '사건 누락',
  'order': '순서 문제',
  'character': '인물 성격 이탈',
  'choice': '선택 미반영',
  'contradiction': '설정 모순',
  'other': '기타'
};

export const ISSUE_STATUS_LABELS = {
  'open': '문제',
  'needs-retest': '수정 후 재검증 필요',
  'verified': '해결 확인'
};

// 테스트 항목 종류 → 문제 유형 기본값
const TYPE_BY_CHECK_KIND = {
  secret: 'early-reveal',
  event: 'missing-event',
  order: 'order',
  character: 'character',
  choice: 'choice',
  branch: 'choice',
  consistency: 'contradiction'
};

export function defaultIssueType(checkKind) {
  return TYPE_BY_CHECK_KIND[checkKind] || 'other';
}

export const REVISION_ERRORS = {
  TEST_RUN_NOT_FOUND: '테스트 기록을 찾을 수 없어요.',
  CHECK_NOT_FOUND: '테스트 항목을 찾을 수 없어요.',
  ISSUE_NOT_FOUND: '문제를 찾을 수 없어요.'
};

// ---------------------------------------------------------------
// 문제 등록
// ---------------------------------------------------------------

// 테스트 항목에서 문제를 등록한다. 호출 시점: SCREENING에서 항목을 [문제]로 판정한 뒤 [문제 등록]
// 같은 테스트의 같은 항목에 이미 문제가 있으면 새로 만들지 않고 그 문제를 돌려준다.
// 반환: { ok, issue, created }
export function createIssueFromCheck(project, testRunId, checkId, fields, now) {
  const testRun = findTestRun(project, testRunId);
  if (!testRun) return { ok: false, error: 'TEST_RUN_NOT_FOUND' };
  const check = findById(testRun.checks, checkId);
  if (!check) return { ok: false, error: 'CHECK_NOT_FOUND' };

  check.result = 'issue';

  const existing = project.issues.find(issue => issue.testRunId === testRunId && issue.checkId === checkId);
  if (existing) return { ok: true, issue: existing, created: false };

  const version = findVersion(project, testRun.versionId);
  const scenario = version ? version.scenario : project.scenario;
  const input = fields || {};

  const issue = {
    id: createId('is'),
    testRunId,
    checkId,
    checkKind: check.kind,
    checkRefId: check.refId,
    versionId: testRun.versionId,
    episodeId: testRun.episodeId,
    type: input.type && ISSUE_TYPES[input.type] ? input.type : defaultIssueType(check.kind),
    expected: (input.expected || check.label).trim(),
    actual: (input.actual || '').trim(),
    related: findRelatedSettings(scenario, check.kind, check.refId, testRun.episodeId),
    fixNote: '',
    status: 'open',
    fixedInVersionId: null,
    verifiedByTestRunId: null,
    createdAt: now,
    history: [{ event: 'found', versionId: testRun.versionId, testRunId, at: now }]
  };
  project.issues.push(issue);
  return { ok: true, issue, created: true };
}

// 문제와 관련된 시나리오 설정 목록. REVISION 탭의 "수정할 위치" 링크가 된다.
// 반환 항목: { kind: 'secret'|'event'|'branch'|'episode'|'characters'|'basics', id, episodeId? }
export function findRelatedSettings(scenario, checkKind, refId, episodeId) {
  const related = [];
  const add = item => {
    if (!related.some(r => r.kind === item.kind && r.id === item.id)) related.push(item);
  };

  if (checkKind === 'secret') {
    const secret = findById(scenario.secrets, refId);
    add({ kind: 'secret', id: refId });
    add({ kind: 'episode', id: episodeId });                          // 정보가 새어 나간 회차
    if (secret && secret.revealEpisodeId) add({ kind: 'episode', id: secret.revealEpisodeId }); // 원래 공개 회차
  } else if (checkKind === 'event') {
    add({ kind: 'event', id: refId, episodeId });
    add({ kind: 'episode', id: episodeId });
  } else if (checkKind === 'branch') {
    add({ kind: 'branch', id: refId, episodeId });
    add({ kind: 'episode', id: episodeId });
  } else if (checkKind === 'character') {
    add({ kind: 'characters', id: '' });
    add({ kind: 'episode', id: episodeId });
  } else if (checkKind === 'consistency') {
    add({ kind: 'basics', id: 'worldRules' });
    add({ kind: 'episode', id: episodeId });
  } else {
    add({ kind: 'episode', id: episodeId });
  }
  return related;
}

// 관련 설정을 사람이 읽을 이름으로. (작업본 기준. 지금은 없는 설정이면 "삭제됨"으로 표시)
export function describeRelated(scenario, item) {
  if (item.kind === 'secret') {
    const secret = findById(scenario.secrets, item.id);
    return secret ? '비밀: ' + (secret.text || '(내용 없음)') : '비밀: 삭제됨';
  }
  if (item.kind === 'episode') return getEpisodeLabel(scenario, item.id);
  if (item.kind === 'event' || item.kind === 'branch') {
    const episode = findById(scenario.episodes, item.episodeId);
    const list = episode ? (item.kind === 'event' ? episode.requiredEvents : episode.branches) : [];
    const found = findById(list, item.id);
    const prefix = getEpisodeLabel(scenario, item.episodeId) + (item.kind === 'event' ? ' > 필수 사건: ' : ' > 분기: ');
    if (!found) return prefix + '삭제됨';
    return prefix + (item.kind === 'event' ? found.text : found.choice);
  }
  if (item.kind === 'characters') return '등장인물 설정';
  if (item.kind === 'basics') return '세계관 규칙';
  return '설정';
}

export function updateIssue(project, issueId, fields) {
  const issue = findById(project.issues, issueId);
  if (!issue) return { ok: false, error: 'ISSUE_NOT_FOUND' };
  if (fields.type && ISSUE_TYPES[fields.type]) issue.type = fields.type;
  if (fields.expected !== undefined) issue.expected = fields.expected;
  if (fields.actual !== undefined) issue.actual = fields.actual;
  if (fields.fixNote !== undefined) issue.fixNote = fields.fixNote;
  return { ok: true };
}

// ---------------------------------------------------------------
// 수정 반영과 재검증
// ---------------------------------------------------------------

// 새 버전을 저장할 때, 사용자가 "이번 수정으로 고친 문제"로 고른 것들을 재검증 대기로 바꾼다.
// 호출 시점: REVISION 탭의 [vN 저장] 직후 (versions.saveVersion 성공 후)
export function markIssuesFixed(project, issueIds, versionId, now) {
  for (const issueId of issueIds) {
    const issue = findById(project.issues, issueId);
    if (!issue || issue.status === 'verified') continue;
    issue.status = 'needs-retest';
    issue.fixedInVersionId = versionId;
    issue.history.push({ event: 'fixed', versionId, testRunId: null, at: now });
  }
}

// 이 테스트에서 재검증해야 할 문제들.
// 조건: 재검증 대기 중, 같은 에피소드, 이 테스트의 버전이 수정 버전과 같거나 이후
export function getRetestTargets(project, testRun) {
  const runVersion = findVersion(project, testRun.versionId);
  if (!runVersion) return [];
  return project.issues.filter(issue => {
    if (issue.status !== 'needs-retest' || issue.episodeId !== testRun.episodeId) return false;
    const fixedVersion = findVersion(project, issue.fixedInVersionId);
    return fixedVersion && runVersion.number >= fixedVersion.number;
  });
}

// 테스트 항목 판정이 바뀐 직후 호출한다. (sidepanel.js의 판정 버튼 → setCheckResult → 이 함수)
//   - 재검증 대상 문제와 같은 항목이 "통과"면 → 해결 확인
//   - 같은 항목이 "문제"면 → 다시 문제로 (재발)
//   - 이 테스트로 해결 확인됐던 문제의 항목을 "미확인"으로 되돌리면 → 재검증 대기로 되돌림
// 반환: { verified: [issue], reopened: [issue] }  (화면 알림용)
export function syncIssuesWithCheck(project, testRun, check, now) {
  const verified = [];
  const reopened = [];

  for (const issue of getRetestTargets(project, testRun)) {
    if (issue.checkRefId !== check.refId) continue;
    if (check.result === 'pass') {
      issue.status = 'verified';
      issue.verifiedByTestRunId = testRun.id;
      issue.history.push({ event: 'verified', versionId: testRun.versionId, testRunId: testRun.id, at: now });
      verified.push(issue);
    } else if (check.result === 'issue') {
      issue.status = 'open';
      issue.history.push({ event: 'reopened', versionId: testRun.versionId, testRunId: testRun.id, at: now });
      reopened.push(issue);
    }
  }

  // 판정을 되돌린 경우: 이 테스트로 해결 확인했던 문제를 재검증 대기로 되돌린다.
  if (check.result !== 'pass') {
    for (const issue of project.issues) {
      if (issue.verifiedByTestRunId === testRun.id && issue.checkRefId === check.refId) {
        issue.status = 'needs-retest';
        issue.verifiedByTestRunId = null;
        issue.history = issue.history.filter(entry => !(entry.event === 'verified' && entry.testRunId === testRun.id));
      }
    }
  }
  return { verified, reopened };
}

// 재검증 테스트에서 같은 항목이 다시 문제였다면, 새 문제를 만들지 않고 원래 문제를 다시 연다.
// (syncIssuesWithCheck가 이미 open으로 되돌렸으므로 그 문제를 찾아 준다)
export function findReopenedIssueFor(project, testRun, check) {
  return project.issues.find(issue => issue.status === 'open'
    && issue.checkRefId === check.refId
    && issue.episodeId === testRun.episodeId
    && issue.history.some(entry => entry.event === 'reopened' && entry.testRunId === testRun.id)) || null;
}

// ---------------------------------------------------------------
// 버전별 결과 비교
// ---------------------------------------------------------------

// 한 에피소드에 대해, 버전마다 대표 테스트 하나의 항목 결과를 표로 만든다.
// 대표 테스트 = 판정이 하나라도 있는 가장 최근 테스트 (없으면 가장 최근 테스트).
//   판정 전의 빈 테스트를 새로 만들었다고 이전 결과가 "미확인"으로 가려지지 않게 하기 위해서다.
// 같은 refId(같은 설정)끼리 한 줄에 모은다.
// 반환: { versions: [{ id, number, testRunId }], rows: [{ refId, label, results: { versionId: 'pass'|'issue'|'unchecked' } }] }
export function compareResultsByVersion(project, episodeId) {
  const latestRunByVersion = new Map();
  for (const run of project.testRuns) {
    if (run.episodeId !== episodeId) continue;
    const current = latestRunByVersion.get(run.versionId);
    const judged = run.checks.some(c => c.result !== 'unchecked');
    const currentJudged = current && current.checks.some(c => c.result !== 'unchecked');
    if (!current || judged || !currentJudged) latestRunByVersion.set(run.versionId, run); // 뒤에 있는 것이 최신
  }

  const versions = project.versions
    .filter(v => latestRunByVersion.has(v.id))
    .map(v => ({ id: v.id, number: v.number, testRunId: latestRunByVersion.get(v.id).id }));

  const rows = [];
  for (const version of versions) {
    const run = latestRunByVersion.get(version.id);
    for (const check of run.checks) {
      let row = rows.find(r => r.refId === check.refId);
      if (!row) {
        row = { refId: check.refId, label: check.label, results: {} };
        rows.push(row);
      }
      row.label = check.label; // 가장 최근 버전의 문구
      row.results[version.id] = check.result;
    }
  }
  return { versions, rows };
}
