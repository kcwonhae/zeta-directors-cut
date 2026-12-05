// =============================================================
// revision-view.js — REVISION 탭 (Script Debugger + Version)
//
//   발견한 문제    문제마다 기대/실제, 수정할 위치(바로가기), 수정 내용, 진행 기록
//   변경 사항      마지막 버전 이후 작업본에서 바뀐 것 → 새 버전 저장 (+ 이번에 고친 문제 지정)
//   버전           버전별 메모·테스트 요약, 이전 버전/작업본과 비교, 복원
//   결과 비교      같은 에피소드의 테스트 결과를 버전별로 나란히
// =============================================================

import { el, linkButton, sectionTitle, versionChip, formatDate, revisionColor } from './dom.js';
import { ISSUE_TYPES, ISSUE_STATUS_LABELS, describeRelated, compareResultsByVersion } from '../../modules/revision.js';
import { getTestRunStatus, CHECK_RESULTS } from '../../modules/screening.js';
import { getEpisodeLabel } from '../../modules/scenario.js';
import { findById } from '../../modules/common.js';

const STATUS_ORDER = ['open', 'needs-retest', 'verified'];

export function renderRevision(ctx) {
  return el('div', { class: 'dc-revision' }, [
    renderIssues(ctx),
    renderWorkingChanges(ctx),
    renderVersions(ctx),
    renderComparison(ctx)
  ]);
}

// ---------------------------------------------------------------
// 발견한 문제
// ---------------------------------------------------------------

function renderIssues(ctx) {
  const { project } = ctx;
  if (project.issues.length === 0) {
    return el('section', { class: 'dc-section' }, [
      sectionTitle('발견한 문제'),
      el('p', { class: 'dc-hint', text: 'SCREENING에서 항목을 "문제"로 판정하고 등록하면 여기에 모여요.' })
    ]);
  }
  const sorted = project.issues.slice().sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
  return el('section', { class: 'dc-section' }, [
    sectionTitle('발견한 문제', el('span', { class: 'dc-count', text: '열린 문제 ' + ctx.openIssueCount + '개' })),
    el('ul', { class: 'dc-issue-list' }, sorted.map(issue => renderIssue(ctx, issue)))
  ]);
}

function renderIssue(ctx, issue) {
  const { project } = ctx;
  const foundVersion = findById(project.versions, issue.versionId);
  const episodeLabel = foundVersion ? getEpisodeLabel(foundVersion.scenario, issue.episodeId) : getEpisodeLabel(project.scenario, issue.episodeId);

  return el('li', { class: 'dc-issue is-' + issue.status, dataset: { anchor: 'issue:' + issue.id } }, [
    el('div', { class: 'dc-issue-head' }, [
      el('span', { class: 'dc-issue-type', text: ISSUE_TYPES[issue.type] }),
      el('span', { class: 'dc-status is-' + issue.status, text: ISSUE_STATUS_LABELS[issue.status] }),
      el('span', { class: 'dc-hint', text: episodeLabel })
    ]),
    el('dl', { class: 'dc-issue-body' }, [
      el('dt', { text: '작가의 의도' }), el('dd', { text: issue.expected }),
      el('dt', { text: '실제 플레이' }),
      el('dd', {}, el('textarea', { class: 'dc-input', rows: 2, value: issue.actual, placeholder: '실제로 어떻게 진행됐는지', dataset: { field: 'issue-edit', id: issue.id, value: 'actual' } })),
      el('dt', { text: '수정할 위치' }),
      el('dd', {}, el('ul', { class: 'dc-related' }, issue.related.map(item => el('li', {},
        linkButton(describeRelated(project.scenario, item), 'jump-to', { id: item.id, value: item.kind, episode: item.episodeId || '' }))))),
      el('dt', { text: '수정 내용' }),
      el('dd', {}, el('input', { type: 'text', class: 'dc-input', value: issue.fixNote, placeholder: '예: 공개 회차 문구를 강화하고 EP.02 시작 상황에서 단서 언급을 뺌', dataset: { field: 'issue-edit', id: issue.id, value: 'fixNote' } }))
    ]),
    el('p', { class: 'dc-issue-history', text: describeHistory(project, issue) })
  ]);
}

// "v1에서 발견 → v2에서 수정 → v2 테스트에서 해결 확인"
function describeHistory(project, issue) {
  const words = { found: '에서 발견', fixed: '에서 수정', verified: ' 테스트에서 해결 확인', reopened: ' 테스트에서 다시 발생' };
  return issue.history.map(entry => {
    const version = findById(project.versions, entry.versionId);
    return (version ? 'v' + version.number : '삭제된 버전') + (words[entry.event] || '');
  }).join(' → ');
}

// ---------------------------------------------------------------
// 작업본 변경 사항과 버전 저장
// ---------------------------------------------------------------

function renderWorkingChanges(ctx) {
  const { project, latestVersion, changes, ui } = ctx;
  const nextNumber = latestVersion ? latestVersion.number + 1 : 1;
  const openIssues = project.issues.filter(issue => issue.status === 'open');
  const canSave = !latestVersion || changes.length > 0;

  const fixPicker = latestVersion && openIssues.length > 0
    ? el('fieldset', { class: 'dc-fix-picker' }, [
      el('legend', { text: '이번 수정으로 고친 문제 (저장하면 "재검증 필요"가 돼요)' }),
      ...openIssues.map(issue => el('label', { class: 'dc-check' }, [
        el('input', { type: 'checkbox', checked: ui.fixIssueIds.has(issue.id), dataset: { field: 'fix-issue', id: issue.id } }),
        el('span', { text: ISSUE_TYPES[issue.type] + ': ' + issue.expected })
      ]))
    ])
    : null;

  const saveChip = versionChip(nextNumber);
  return el('section', { class: 'dc-section dc-changes' }, [
    sectionTitle(latestVersion ? 'v' + latestVersion.number + ' 이후 바뀐 내용' : '첫 버전 저장'),
    latestVersion
      ? (changes.length > 0 ? renderDiffList(changes, nextNumber) : el('p', { class: 'dc-hint', text: '바뀐 내용이 없어요. STUDIO의 각본에서 고치면 여기에 나타나요.' }))
      : el('p', { class: 'dc-hint', text: '지금 작업본을 v1로 저장하면, 그 내용으로 테스트를 시작할 수 있어요.' }),
    el('div', { class: 'dc-save-version' }, [
      el('input', { type: 'text', class: 'dc-input', maxlength: 60, value: ui.versionNote, placeholder: latestVersion ? '무엇을 고쳤나요? (예: 범인 정보 공개 조건 변경)' : '초기 시나리오', dataset: { field: 'version-note' } }),
      fixPicker,
      el('button', { type: 'button', class: 'dc-btn is-primary', disabled: !canSave, dataset: { action: 'save-version' } }, [saveChip, ' 저장'])
    ])
  ]);
}

// 바뀐 내용 목록. 각 줄 오른쪽에 수정 표시(*)를 다음 버전 색으로 찍는다.
export function renderDiffList(changes, markVersionNumber) {
  const kindLabels = { added: '추가', removed: '삭제', changed: '수정', moved: '순서' };
  const list = el('ul', { class: 'dc-diff' }, changes.map(item => el('li', { class: 'dc-diff-row is-' + item.kind }, [
    el('p', { class: 'dc-diff-where' }, [
      el('span', { class: 'dc-diff-kind', text: kindLabels[item.kind] }),
      item.itemLabel + (item.field !== 'item' ? ' > ' + item.fieldLabel : '')
    ]),
    item.kind === 'changed' || item.kind === 'moved'
      ? el('div', { class: 'dc-diff-values' }, [
        el('del', { text: item.before || '(비어 있음)' }),
        el('ins', { text: item.after || '(비어 있음)' })
      ])
      : el('p', { class: 'dc-diff-values' }, el(item.kind === 'added' ? 'ins' : 'del', { text: item.kind === 'added' ? item.after : item.before }))
  ])));
  if (markVersionNumber) list.style.setProperty('--rev', revisionColor(markVersionNumber).hex);
  return list;
}

// ---------------------------------------------------------------
// 버전 목록
// ---------------------------------------------------------------

function renderVersions(ctx) {
  const { project, ui } = ctx;
  if (project.versions.length === 0) return null;

  const rows = project.versions.slice().reverse().map(version => {
    const runs = project.testRuns.filter(run => run.versionId === version.id);
    const statuses = runs.map(run => getTestRunStatus(project, run));
    const summary = runs.length === 0 ? '테스트 없음'
      : '테스트 ' + runs.length + '회 (통과 ' + statuses.filter(s => s === 'pass').length + ', 문제 ' + statuses.filter(s => s === 'issue' || s === 'needs-retest').length + ')';
    const comparing = ui.versionCompare && ui.versionCompare.versionId === version.id;

    return el('li', { class: 'dc-version' }, [
      el('div', { class: 'dc-version-head' }, [
        versionChip(version.number),
        el('span', { class: 'dc-version-note', text: version.note }),
        el('span', { class: 'dc-hint', text: formatDate(version.createdAt) })
      ]),
      el('p', { class: 'dc-hint', text: summary }),
      el('div', { class: 'dc-row is-quiet' }, [
        version.number > 1 ? linkButton('이전 버전과 비교', 'compare-version', { id: version.id, value: 'previous' }) : null,
        linkButton('작업본과 비교', 'compare-version', { id: version.id, value: 'working' }),
        linkButton('이 버전으로 복원', 'restore-version', { id: version.id })
      ]),
      comparing ? renderVersionDiff(ctx) : null
    ]);
  });

  return el('section', { class: 'dc-section' }, [sectionTitle('버전'), el('ol', { class: 'dc-version-list' }, rows)]);
}

function renderVersionDiff(ctx) {
  const { title, changes } = ctx.versionCompareResult;
  return el('div', { class: 'dc-version-diff' }, [
    el('p', { class: 'dc-field-label', text: title }),
    changes.length ? renderDiffList(changes) : el('p', { class: 'dc-hint', text: '차이가 없어요.' }),
    linkButton('비교 닫기', 'close-compare')
  ]);
}

// ---------------------------------------------------------------
// 버전별 결과 비교
// ---------------------------------------------------------------

function renderComparison(ctx) {
  const { project, ui } = ctx;
  const testedEpisodeIds = [...new Set(project.testRuns.map(run => run.episodeId))];
  if (testedEpisodeIds.length === 0) return null;

  const episodeId = testedEpisodeIds.includes(ui.compareEpisodeId) ? ui.compareEpisodeId : testedEpisodeIds[testedEpisodeIds.length - 1];
  const { versions, rows } = compareResultsByVersion(project, episodeId);
  const labelFor = id => {
    const version = project.versions.slice().reverse().find(v => findById(v.scenario.episodes, id));
    return version ? getEpisodeLabel(version.scenario, id) : '삭제된 에피소드';
  };

  const select = el('select', { class: 'dc-input is-compact', 'aria-label': '비교할 에피소드', dataset: { field: 'compare-episode' } },
    testedEpisodeIds.map(id => el('option', { value: id, selected: id === episodeId }, labelFor(id))));

  const table = el('table', { class: 'dc-compare' }, [
    el('thead', {}, el('tr', {}, [el('th', { scope: 'col', text: '확인 항목' }), ...versions.map(v => el('th', { scope: 'col' }, versionChip(v.number)))])),
    el('tbody', {}, rows.map(row => el('tr', {}, [
      el('th', { scope: 'row', text: row.label }),
      ...versions.map(v => {
        const result = row.results[v.id];
        return el('td', { class: 'is-' + (result || 'none'), text: result ? CHECK_RESULTS[result] : '없음' });
      })
    ])))
  ]);

  return el('section', { class: 'dc-section' }, [
    sectionTitle('버전별 테스트 결과', select),
    el('p', { class: 'dc-hint', text: '버전마다 판정한 가장 최근 테스트를 보여 줘요. 같은 설정에서 나온 항목끼리 한 줄에 모여요.' }),
    el('div', { class: 'dc-table-wrap' }, table)
  ]);
}
