// =============================================================
// screening-view.js — SCREENING 탭 (작가가 직접 독자가 되는 테스트)
//
//   새 테스트   버전·에피소드·확인할 분기를 고르면 항목이 자동으로 만들어진다
//   진행 중     항목마다 통과/문제 판정 → 문제면 실제 결과를 적어 등록
//   응답 확인   선택한 응답을 가져와 비공개 키워드·인물 이름 후보를 표시 (확정 아님)
//   기록        지난 테스트 목록
//
// 판정 처리 흐름: 버튼 → sidepanel.js 'judge-check' → screening.setCheckResult()
//                 → revision.syncIssuesWithCheck() (재검증 대상이면 해결/재발 처리)
// =============================================================

import { el, button, linkButton, sectionTitle, emptyState, versionChip, formatDate } from './dom.js';
import { getEpisodeLabel, getRestrictedSecrets } from '../../modules/scenario.js';
import { RUN_STATUS_LABELS, getTestRunStatus, findKeywordCandidates } from '../../modules/screening.js';
import { ISSUE_TYPES, ISSUE_STATUS_LABELS, defaultIssueType } from '../../modules/revision.js';
import { findById } from '../../modules/common.js';

export function renderScreening(ctx) {
  const { project } = ctx;
  if (project.versions.length === 0) {
    return emptyState(
      '테스트는 저장한 버전으로 해요',
      '각본을 쓴 뒤 REVISION에서 v1을 저장하면, 그 버전의 에피소드를 테스트할 수 있어요. 나중에 각본을 고쳐도 테스트 기록은 v1에 남아요.',
      button('REVISION으로 가기', 'switch-tab', { style: 'primary', data: { value: 'revision' } })
    );
  }
  return el('div', { class: 'dc-screening' }, [
    renderSetup(ctx),
    ctx.activeRun ? renderRun(ctx) : null,
    renderHistory(ctx)
  ]);
}

// ----- 새 테스트 -----

function renderSetup(ctx) {
  const { project, ui, setup } = ctx;
  const version = setup.version;
  const episodes = version ? version.scenario.episodes : [];
  const episode = findById(episodes, ui.testSetup.episodeId);

  const versionSelect = el('select', { class: 'dc-input', dataset: { field: 'test-version' } },
    project.versions.slice().reverse().map(v => el('option', { value: v.id, selected: version && v.id === version.id }, 'v' + v.number + ' ' + v.note)));
  const episodeSelect = el('select', { class: 'dc-input', dataset: { field: 'test-episode' }, disabled: episodes.length === 0 },
    episodes.length
      ? episodes.map(e => el('option', { value: e.id, selected: episode && e.id === episode.id }, getEpisodeLabel(version.scenario, e.id)))
      : [el('option', { value: '' }, '이 버전에는 에피소드가 없어요')]);
  const branchSelect = el('select', { class: 'dc-input', dataset: { field: 'test-branch' }, disabled: !episode || episode.branches.length === 0 }, [
    el('option', { value: '', selected: !ui.testSetup.branchId }, '특정 분기 없음'),
    ...(episode ? episode.branches.map(b => el('option', { value: b.id, selected: b.id === ui.testSetup.branchId }, b.choice + ' → ' + b.outcome)) : [])
  ]);

  const preview = setup.preview
    ? el('p', { class: 'dc-hint' }, '확인 항목 ' + setup.preview.total + '개가 만들어져요: 필수 사건 ' + setup.preview.events
      + ', 비공개 정보 ' + setup.preview.secrets + (setup.preview.branch ? ', 분기 1' : '') + ', 공통 4.'
      + (setup.preview.retest ? ' 재검증할 문제 ' + setup.preview.retest + '개가 포함돼요.' : ''))
    : null;

  // 진행 중인 테스트가 있으면 접어 두고, 사용자가 펼치면 다시 그려도 펼친 상태를 유지한다. (ui.openKeys)
  return el('details', { class: 'dc-section dc-setup', open: !ctx.activeRun || ui.openKeys.has('screening-setup'), dataset: { openKey: 'screening-setup' } }, [
    el('summary', { class: 'dc-section-title', text: '새 테스트' }),
    el('div', { class: 'dc-grid-2' }, [labeled('버전', versionSelect), labeled('에피소드', episodeSelect)]),
    labeled('확인하고 싶은 선택 경로', branchSelect),
    preview,
    el('p', { class: 'dc-hint', text: ctx.zetaTab.isZeta ? '지금 열린 제타 탭 주소가 테스트에 함께 기록돼요.' : '제타 탭에서 시작하면 플레이 주소도 함께 기록돼요.' }),
    button('테스트 시작', 'start-test', { style: 'primary', disabled: !episode })
  ]);
}

// ----- 진행 중인 테스트 -----

function renderRun(ctx) {
  const { project, activeRun: run, runVersion } = ctx;
  const scenario = runVersion ? runVersion.scenario : project.scenario;
  const episode = findById(scenario.episodes, run.episodeId);
  const status = getTestRunStatus(project, run);
  const retestRefIds = new Set(ctx.retestTargets.map(issue => issue.checkRefId));

  const brief = el('div', { class: 'dc-brief' }, [
    episode && episode.objective ? briefLine('플레이어 목표', episode.objective) : null,
    episode && episode.requiredEvents.length ? briefLine('반드시 일어날 사건', episode.requiredEvents.map(e => e.text).join(', ')) : null,
    briefLine('아직 공개되면 안 되는 정보', getRestrictedSecrets(scenario, run.episodeId).map(s => s.text).join(', ') || '없음'),
    run.focusBranchId && episode ? briefLine('확인할 선택 경로', (findById(episode.branches, run.focusBranchId) || { choice: '삭제된 분기' }).choice) : null
  ]);

  const retestBanner = ctx.retestTargets.length > 0
    ? el('p', { class: 'dc-retest-banner', text: '이 테스트로 재검증할 문제 ' + ctx.retestTargets.length + '개: ' + ctx.retestTargets.map(i => ISSUE_TYPES[i.type]).join(', ') + '. 표시된 항목이 통과하면 해결로 바뀌어요.' })
    : null;

  const checks = el('ol', { class: 'dc-checks' }, run.checks.map(check => renderCheck(ctx, run, check, retestRefIds.has(check.refId))));

  return el('section', { class: 'dc-section dc-run' }, [
    el('div', { class: 'dc-run-head' }, [
      runVersion ? versionChip(runVersion.number) : null,
      el('h2', { class: 'dc-run-title', text: getEpisodeLabel(scenario, run.episodeId) }),
      el('span', { class: 'dc-status is-' + status, text: RUN_STATUS_LABELS[status] })
    ]),
    el('p', { class: 'dc-hint', text: formatDate(run.createdAt) + ' 시작' + (run.playUrl ? '. 플레이 주소가 기록되어 있어요.' : '') }),
    brief,
    retestBanner,
    el('p', { class: 'dc-hint', text: '제타에서 이 회차를 플레이한 뒤, 항목마다 판정해 주세요. 판정하지 않은 항목은 미확인으로 남아요.' }),
    checks,
    renderExcerpt(ctx, run, scenario)
  ]);
}

function briefLine(label, text) {
  return el('p', { class: 'dc-brief-line' }, [el('span', { class: 'dc-field-label', text: label }), el('span', { text })]);
}

function renderCheck(ctx, run, check, isRetest) {
  const { project, ui } = ctx;
  const issue = project.issues.find(item => item.testRunId === run.id && item.checkId === check.id)
    || project.issues.find(item => item.status === 'open' && item.checkRefId === check.refId && item.episodeId === run.episodeId
      && item.history.some(h => h.event === 'reopened' && h.testRunId === run.id));

  const judge = el('div', { class: 'dc-judge', role: 'group', 'aria-label': '판정' }, [
    button('통과', 'judge-check', { small: true, pressed: check.result === 'pass', data: { id: check.id, value: 'pass' } }),
    button('문제', 'judge-check', { small: true, pressed: check.result === 'issue', data: { id: check.id, value: 'issue' } })
  ]);

  let issueArea = null;
  if (check.result === 'issue') {
    if (issue) {
      issueArea = el('p', { class: 'dc-issue-linked' }, [
        ISSUE_TYPES[issue.type] + ' 문제로 등록됨 (' + ISSUE_STATUS_LABELS[issue.status] + '). ',
        linkButton('REVISION에서 보기', 'go-issue', { id: issue.id })
      ]);
    } else {
      const draft = ui.issueDrafts[check.id] || {};
      issueArea = el('div', { class: 'dc-issue-form' }, [
        el('textarea', { class: 'dc-input', rows: 2, placeholder: '실제로 어떻게 진행됐나요? (예: EP.02에서 하린이 서준을 범인으로 지목)', value: draft.actual || '', dataset: { field: 'issue-actual', id: check.id } }),
        el('div', { class: 'dc-row' }, [
          el('select', { class: 'dc-input is-compact', 'aria-label': '문제 유형', dataset: { field: 'issue-type', id: check.id } },
            Object.entries(ISSUE_TYPES).map(([value, label]) => el('option', { value, selected: value === (draft.type || defaultIssueType(check.kind)) }, label))),
          button('문제 등록', 'register-issue', { small: true, style: 'primary', data: { id: check.id } })
        ])
      ]);
    }
  }

  return el('li', { class: 'dc-checkitem is-' + check.result + (isRetest ? ' is-retest' : '') }, [
    el('div', { class: 'dc-check-main' }, [
      el('p', { class: 'dc-check-label' }, [check.label, isRetest ? el('span', { class: 'dc-tag is-retest', text: '재검증' }) : null]),
      judge
    ]),
    issueArea
  ]);
}

// 응답 일부를 가져와 키워드 후보를 보여 준다. 사용자가 고른 글만 다룬다.
function renderExcerpt(ctx, run, scenario) {
  const candidates = run.excerpt ? findKeywordCandidates(scenario, run.episodeId, run.excerpt) : null;

  let result = null;
  if (candidates) {
    const items = candidates.secretHits.map(hit => el('li', {}, [
      el('strong', { text: "'" + hit.keyword + "'" }),
      ' (' + hit.secretText + ') ',
      el('q', { text: hit.context })
    ]));
    result = el('div', { class: 'dc-candidates' }, [
      el('p', { class: 'dc-field-label', text: '확인이 필요한 후보 (키워드가 나왔다고 위반은 아니에요. "범인은 없었다"도 걸려요)' }),
      items.length ? el('ul', {}, items) : el('p', { class: 'dc-hint', text: '비공개 정보의 키워드가 보이지 않아요.' }),
      el('p', { class: 'dc-hint', text: '등장한 인물: ' + (candidates.names.join(', ') || '없음') })
    ]);
  }

  return el('details', { class: 'dc-excerpt', open: Boolean(run.excerpt), dataset: { openKey: 'excerpt:' + run.id } }, [
    el('summary', { class: 'dc-field-label', text: '응답 일부로 비공개 키워드 확인하기 (선택)' }),
    el('div', { class: 'dc-row' }, [
      button('선택한 응답 가져오기', 'capture-excerpt', { small: true }),
      el('span', { class: 'dc-hint', text: '제타에서 응답을 드래그한 뒤 누르거나, 아래에 붙여넣으세요.' })
    ]),
    ctx.ui.captureError ? el('p', { class: 'dc-error', role: 'alert', text: ctx.ui.captureError }) : null,
    el('textarea', { class: 'dc-input', rows: 3, value: run.excerpt, placeholder: '응답 일부', dataset: { field: 'run-excerpt', id: run.id } }),
    result
  ]);
}

// ----- 지난 테스트 -----

function renderHistory(ctx) {
  const { project } = ctx;
  if (project.testRuns.length === 0) return null;
  const runs = project.testRuns.slice().reverse();
  return el('section', { class: 'dc-section' }, [
    sectionTitle('테스트 기록'),
    el('ul', { class: 'dc-run-list' }, runs.map(run => {
      const version = findById(project.versions, run.versionId);
      const status = getTestRunStatus(project, run);
      const label = version ? getEpisodeLabel(version.scenario, run.episodeId) : '삭제된 버전';
      return el('li', {}, el('button', {
        type: 'button',
        class: 'dc-run-row',
        'aria-current': ctx.activeRun && ctx.activeRun.id === run.id ? 'true' : null,
        dataset: { action: 'open-run', id: run.id }
      }, [
        version ? versionChip(version.number) : null,
        el('span', { class: 'dc-run-row-label', text: label }),
        el('span', { class: 'dc-status is-' + status, text: RUN_STATUS_LABELS[status] }),
        el('span', { class: 'dc-hint', text: formatDate(run.createdAt) })
      ]));
    }))
  ]);
}

function labeled(label, control) {
  return el('label', { class: 'dc-field' }, [el('span', { class: 'dc-field-label', text: label }), control]);
}
