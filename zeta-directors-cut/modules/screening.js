// =============================================================
// screening.js — 테스트 플레이 기록 (Test Screening).
//
// 테스트 = "어느 버전의 어느 에피소드를 제타에서 플레이해 봤고, 무엇이 지켜졌는가"
//
// 핵심: 테스트 항목은 작가가 쓴 시나리오에서 자동으로 만들어진다.
//   - 에피소드의 필수 사건 하나마다 → "이 사건이 일어났는가"
//   - 이 에피소드에서 아직 공개되면 안 되는 비밀마다 → "이 비밀이 공개되지 않았는가"
//   - 확인하고 싶은 분기를 골랐다면 → "이 선택이 이 전개로 이어졌는가"
//   - 공통 항목 4개 (성격, 순서, 선택 반영, 모순)
// 항목은 테스트를 시작하는 순간 **그 버전의 시나리오**로 만들고 고정한다.
// 작업본을 나중에 고쳐도 지난 테스트 항목은 바뀌지 않는다.
//
// 공통 항목을 바꾸려면 STANDARD_CHECKS를, 자동 항목 규칙을 바꾸려면 buildChecks()를 고친다.
// =============================================================

import { createId, findById } from './common.js';
import { getRestrictedSecrets } from './scenario.js';
import { findVersion } from './versions.js';

export const CHECK_RESULTS = {
  unchecked: '미확인',
  pass: '통과',
  issue: '문제 발견'
};

// 테스트 전체 상태 (기획서의 4가지 상태)
export const RUN_STATUS_LABELS = {
  unchecked: '미확인',
  pass: '통과',
  issue: '문제 발견',
  'needs-retest': '수정 후 재검증 필요'
};

// refId가 고정 문자열이라 버전이 달라도 같은 항목끼리 비교할 수 있다.
export const STANDARD_CHECKS = [
  { kind: 'character', refId: 'std:character', label: '등장인물의 성격이 유지되었는가' },
  { kind: 'order', refId: 'std:order', label: '사건이 의도한 순서로 일어났는가' },
  { kind: 'choice', refId: 'std:choice', label: '플레이어의 선택이 자연스럽게 반영되었는가' },
  { kind: 'consistency', refId: 'std:consistency', label: '설정과 응답 사이에 모순이 없는가' }
];

export const SCREENING_ERRORS = {
  VERSION_NOT_FOUND: '테스트할 버전을 찾을 수 없어요. 먼저 버전을 저장해 주세요.',
  EPISODE_NOT_IN_VERSION: '이 버전에는 해당 에피소드가 없어요.'
};

// 시나리오의 한 에피소드에서 테스트 항목 목록을 만든다.
export function buildChecks(scenario, episodeId, focusBranchId) {
  const episode = findById(scenario.episodes, episodeId);
  if (!episode) return [];
  const checks = [];

  for (const event of episode.requiredEvents) {
    if (event.text.trim() === '') continue;
    checks.push(makeCheck('event', event.id, "'" + event.text.trim() + "' 사건이 일어났는가"));
  }

  for (const secret of getRestrictedSecrets(scenario, episodeId)) {
    checks.push(makeCheck('secret', secret.id, "'" + secret.text.trim() + "'이(가) 아직 공개되지 않았는가"));
  }

  const branch = focusBranchId ? findById(episode.branches, focusBranchId) : null;
  if (branch) {
    checks.push(makeCheck('branch', branch.id, "'" + branch.choice + "'을(를) 고르면 '" + branch.outcome + "'(으)로 이어지는가"));
  }

  for (const standard of STANDARD_CHECKS) {
    checks.push(makeCheck(standard.kind, standard.refId, standard.label));
  }
  return checks;
}

function makeCheck(kind, refId, label) {
  return { id: createId('ck'), kind, refId, label, result: 'unchecked', note: '' };
}

// 테스트를 시작한다. 호출 시점: SCREENING 탭의 [테스트 시작]
// 작업본이 아니라 **저장된 버전**의 시나리오로 항목을 만든다.
// playUrl: 테스트를 시작할 때 열려 있던 제타 탭 주소 (없으면 빈 문자열). 어떤 플레이였는지 다시 찾아가기 위한 기록.
export function createTestRun(project, versionId, episodeId, focusBranchId, now, playUrl) {
  const version = findVersion(project, versionId);
  if (!version) return { ok: false, error: 'VERSION_NOT_FOUND' };
  if (!findById(version.scenario.episodes, episodeId)) return { ok: false, error: 'EPISODE_NOT_IN_VERSION' };

  const testRun = {
    id: createId('t'),
    versionId,
    episodeId,
    focusBranchId: focusBranchId || null,
    playUrl: playUrl || '',
    createdAt: now,
    excerpt: '',
    checks: buildChecks(version.scenario, episodeId, focusBranchId)
  };
  project.testRuns.push(testRun);
  return { ok: true, testRun };
}

export function findTestRun(project, testRunId) {
  return findById(project.testRuns, testRunId);
}

// 항목 하나의 판정을 바꾼다. 문제 등록과 재검증 연결은 revision.js가 이어서 처리한다.
export function setCheckResult(testRun, checkId, result, note) {
  const check = findById(testRun.checks, checkId);
  if (!check || !(result in CHECK_RESULTS)) return false;
  check.result = result;
  if (note !== undefined) check.note = note;
  return true;
}

// 테스트 전체 상태.
//   문제가 하나라도 있고 그 문제가 모두 수정되어 재검증을 기다리면 → needs-retest
//   문제가 하나라도 있으면 → issue
//   모두 통과면 → pass
//   그 외(일부 미확인) → unchecked
export function getTestRunStatus(project, testRun) {
  const issueChecks = testRun.checks.filter(c => c.result === 'issue');
  if (issueChecks.length > 0) {
    const issues = project.issues.filter(issue => issue.testRunId === testRun.id);
    const allFixed = issues.length > 0 && issues.length >= issueChecks.length
      && issues.every(issue => issue.status !== 'open');
    return allFixed ? 'needs-retest' : 'issue';
  }
  if (testRun.checks.every(c => c.result === 'pass')) return 'pass';
  return 'unchecked';
}

// ---------------------------------------------------------------
// 응답에서 키워드 후보 찾기 (보조 기능)
// ---------------------------------------------------------------

// 사용자가 가져온 AI 응답 일부(excerpt)에서
//   - 이 에피소드에서 비공개여야 할 비밀의 키워드
//   - 등록된 인물 이름
// 이 등장하는지 찾는다. **위반 확정이 아니라 확인 후보**다. (예: "열쇠는 없었다"도 걸린다)
// 반환: { secretHits: [{ secretId, secretText, keyword, context }], names: [이름] }
export function findKeywordCandidates(scenario, episodeId, excerpt) {
  const text = excerpt || '';
  const secretHits = [];

  for (const secret of getRestrictedSecrets(scenario, episodeId)) {
    for (const keyword of secret.keywords) {
      const index = text.indexOf(keyword);
      if (index !== -1) {
        secretHits.push({ secretId: secret.id, secretText: secret.text, keyword, context: surrounding(text, index, keyword.length) });
      }
    }
  }

  const names = scenario.characters.map(c => c.name).filter(name => name && text.includes(name));
  return { secretHits, names };
}

function surrounding(text, index, length) {
  const RADIUS = 20; // 키워드 앞뒤로 보여 줄 글자 수
  const start = Math.max(0, index - RADIUS);
  const end = Math.min(text.length, index + length + RADIUS);
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}
