// =============================================================
// shell.js — 모든 탭 위의 상단 바(작품 선택, 버전 상태, 제타 탭 상태)와 탭 버튼.
//
// 탭을 추가하려면 TABS에 항목을 넣고 sidepanel.js의 renderMain()에 연결한다.
// =============================================================

import { el, button, linkButton, versionChip } from './dom.js';

export const TABS = [
  { id: 'studio', label: 'STUDIO', hint: '아이디어와 각본' },
  { id: 'screening', label: 'SCREENING', hint: '테스트 플레이' },
  { id: 'revision', label: 'REVISION', hint: '문제와 버전' }
];

export function renderHeader(ctx) {
  const { project, index } = ctx;

  const picker = el('select', { class: 'dc-project-select', 'aria-label': '작품 선택', dataset: { field: 'project-select' } },
    index.map(item => el('option', { value: item.id, selected: item.id === project.id }, item.title || '제목 없는 작품')));

  return [
    el('div', { class: 'dc-header-row' }, [picker, button('새 작품', 'new-project', { small: true })]),
    el('div', { class: 'dc-header-status' }, [renderVersionStatus(ctx), renderZetaStatus(ctx.zetaTab)])
  ];
}

// "v1 이후 3곳 수정됨" — 작업본이 마지막 버전과 얼마나 다른지
function renderVersionStatus(ctx) {
  if (!ctx.latestVersion) {
    return el('span', { class: 'dc-status-text' }, '아직 저장한 버전 없음');
  }
  const changeCount = ctx.changes.length;
  return el('button', {
    type: 'button',
    class: 'dc-status-text dc-status-link',
    title: '변경 사항 보기',
    dataset: { action: 'switch-tab', value: 'revision' }
  }, [
    versionChip(ctx.latestVersion.number),
    changeCount > 0 ? ' 이후 ' + changeCount + '곳 수정됨' : '과 같음'
  ]);
}

function renderZetaStatus(zetaTab) {
  if (!zetaTab.isZeta) {
    // 제타 계정이 없어도 흐름을 체험할 수 있도록 데모 페이지를 연다.
    return el('span', { class: 'dc-zeta-status' }, ['제타 탭 아님', linkButton('데모 열기', 'open-demo')]);
  }
  const text = zetaTab.plotId ? '제타 플롯 ' + zetaTab.plotId.slice(0, 8) : '제타 탭';
  return el('span', { class: 'dc-zeta-status is-on', title: zetaTab.url, text });
}

export function renderTabs(ctx) {
  const badges = {
    studio: null,
    screening: ctx.project.testRuns.length || null,
    revision: ctx.openIssueCount || null
  };
  return TABS.map(tab => el('button', {
    type: 'button',
    role: 'tab',
    class: 'dc-tab',
    title: tab.hint,
    'aria-selected': String(ctx.ui.tab === tab.id),
    dataset: { action: 'switch-tab', value: tab.id }
  }, [tab.label, badges[tab.id] ? el('span', { class: 'dc-tab-badge', text: String(badges[tab.id]) }) : null]));
}

// 작품이 하나도 없을 때의 첫 화면
export function renderFirstRun() {
  return el('div', { class: 'dc-first' }, [
    el('p', { class: 'dc-first-kicker', text: "ZETA: DIRECTOR'S CUT" }),
    el('h1', { class: 'dc-first-title', text: '오늘의 독자가 내일의 작가가 되는 곳' }),
    el('p', { class: 'dc-first-text', text: '플레이하다 떠오른 장면을 작품으로 키우고, 직접 테스트하고, 버전마다 고쳐 나가요.' }),
    el('label', { class: 'dc-field' }, [
      el('span', { class: 'dc-field-label', text: '첫 작품 이름' }),
      el('input', { type: 'text', class: 'dc-input', maxlength: 40, placeholder: '예: 폭설 속의 호텔', dataset: { field: 'first-title' } })
    ]),
    button('작품 만들기', 'create-first-project', { style: 'primary' }),
    el('p', { class: 'dc-hint', text: '모든 기록은 이 브라우저에만 저장돼요.' }),
    el('p', { class: 'dc-hint' }, ['제타 계정이 없다면 ', linkButton('데모 페이지', 'open-demo'), '에서 먼저 체험해 보세요.'])
  ]);
}
