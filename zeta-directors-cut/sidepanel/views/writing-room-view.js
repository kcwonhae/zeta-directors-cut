// =============================================================
// writing-room-view.js — STUDIO > AI와 쓰기 (Writing Room, 기본 모드)
//
//   1 방향 정하기       작가가 장르·분위기·갈등 등을 정한다
//   2 요청문 복사       ai-bridge.buildCreativeRequest()
//   3 결과 붙여넣기     ai-bridge.parseAiResult() → 고르기 → applyProposal()
//
// 이 화면은 AI를 직접 부르지 않는다. 화면 문구에서도 "자동 생성"이라고 표현하지 않는다.
// =============================================================

import { el, button, sectionTitle } from './dom.js';
import { REQUEST_FOCUSES, PARSE_ERRORS } from '../../modules/ai-bridge.js';

export function renderWritingRoom(ctx) {
  const { scenario, project, ui } = ctx;

  const notice = el('p', { class: 'dc-notice', text: '이 패널은 AI를 직접 부르지 않아요. 요청문을 복사해 ChatGPT나 Claude 같은 AI에 붙여넣고, 받은 JSON을 3단계에 붙여넣어 원하는 것만 골라 반영하세요.' });

  const direction = el('section', { class: 'dc-section' }, [
    stepTitle(1, '방향 정하기'),
    el('div', { class: 'dc-grid-2' }, [
      field('장르', input('genre', scenario.genre, '예: 추리')),
      field('분위기', briefInput('mood', project.brief.mood, '예: 고립감, 서늘함'))
    ]),
    field('핵심 아이디어', textarea('premise', scenario.premise, '이 작품을 한두 문장으로')),
    field('플레이어의 역할', input('playerRole', scenario.playerRole, '예: 우연히 묵게 된 투숙객')),
    field('주요 갈등', briefInput('conflict', project.brief.conflict, '예: 누가 거짓말을 하는가')),
    field('결말 방식', briefInput('endingStyle', project.brief.endingStyle, '예: 선택에 따라 진범 체포 또는 탈출'))
  ]);

  const request = el('section', { class: 'dc-section' }, [
    stepTitle(2, '무엇을 도와 달라고 할까요'),
    el('div', { class: 'dc-chip-row' }, REQUEST_FOCUSES.map(focus => el('button', {
      type: 'button',
      class: 'dc-chip',
      'aria-pressed': String(ui.requestFocus === focus.id),
      dataset: { action: 'pick-request-focus', value: focus.id }
    }, focus.label))),
    el('div', { class: 'dc-row' }, [
      button('요청문 복사', 'copy-ai-request', { style: 'primary' }),
      el('span', { class: 'dc-hint', text: '내 메모와 각본만 들어가고, 참고 장면은 들어가지 않아요.' })
    ]),
    el('details', { class: 'dc-preview' }, [
      el('summary', { text: '요청문 미리보기' }),
      el('pre', { class: 'dc-script', text: ctx.aiRequestText })
    ])
  ]);

  const result = el('section', { class: 'dc-section' }, [
    stepTitle(3, 'AI 결과 붙여넣기'),
    el('textarea', {
      class: 'dc-input dc-mono',
      rows: 6,
      placeholder: 'AI가 답한 JSON을 그대로 붙여넣으세요. 앞뒤 설명이 섞여 있어도 괜찮아요.',
      'aria-label': 'AI 결과',
      value: ui.aiResultText,
      dataset: { field: 'ai-result' }
    }),
    button('결과 확인', 'parse-ai-result'),
    renderParseOutcome(ctx)
  ]);

  return el('div', {}, [notice, direction, request, result]);
}

function stepTitle(number, text) {
  return sectionTitle(number + '  ' + text);
}

function field(label, control) {
  return el('label', { class: 'dc-field' }, [el('span', { class: 'dc-field-label', text: label }), control]);
}

function input(path, value, placeholder) {
  return el('input', { type: 'text', class: 'dc-input', value, placeholder, dataset: { path } });
}

function textarea(path, value, placeholder) {
  return el('textarea', { class: 'dc-input', rows: 2, value, placeholder, dataset: { path } });
}

function briefInput(key, value, placeholder) {
  return el('input', { type: 'text', class: 'dc-input', value, placeholder, dataset: { field: 'brief', id: key } });
}

// ---------------------------------------------------------------
// 결과 검토: 제안을 체크박스로 고른다. 기본은 아무것도 고르지 않은 상태.
// ---------------------------------------------------------------

function renderParseOutcome(ctx) {
  const outcome = ctx.ui.aiParse;
  if (!outcome) return null;

  if (!outcome.ok) {
    return el('p', { class: 'dc-error', role: 'alert' }, [
      PARSE_ERRORS[outcome.error] || '결과를 읽지 못했어요.',
      outcome.detail ? el('span', { class: 'dc-error-detail', text: ' (' + outcome.detail + ')' }) : null
    ]);
  }

  const p = outcome.proposal;
  const selected = ctx.ui.aiSelected;
  const groups = [];

  const single = (pid, label, text) => proposalItem(pid, selected.has(pid), label, text);
  if (p.premise) groups.push(group('작품 소개', [single('premise', '작품 소개에 덧붙이기', p.premise)]));
  if (p.worldRules) groups.push(group('세계관', [single('worldRules', '세계관 규칙에 덧붙이기', p.worldRules)]));
  if (p.characters.length) groups.push(group('등장인물', p.characters.map(c => proposalItem(c.pid, selected.has(c.pid), c.name + (c.role ? ' (' + c.role + ')' : ''), [c.personality, c.motivation].filter(Boolean).join(' / ')))));
  if (p.secrets.length) groups.push(group('비밀', p.secrets.map(s => proposalItem(s.pid, selected.has(s.pid), s.text, [s.owner ? '인물: ' + s.owner : '', s.revealEpisode ? s.revealEpisode + '화에 공개' : '공개 회차 미정'].filter(Boolean).join(', ')))));
  if (p.episodes.length) groups.push(group('에피소드', p.episodes.map(e => proposalItem(e.pid, selected.has(e.pid), e.title, [e.opening, e.requiredEvents.length ? '필수 사건 ' + e.requiredEvents.length + '개' : '', e.branches.length ? '분기 ' + e.branches.length + '개' : ''].filter(Boolean).join(' / ')))));
  if (p.endings.length) groups.push(group('엔딩', p.endings.map(e => proposalItem(e.pid, selected.has(e.pid), e.title, e.condition))));

  const conflicts = p.conflicts.length > 0
    ? el('div', { class: 'dc-conflicts' }, [
      el('p', { class: 'dc-field-label', text: 'AI가 짚은 설정 충돌 가능성 (작품에 반영되지 않는 메모)' }),
      el('ul', {}, p.conflicts.map(text => el('li', { text })))
    ])
    : null;

  const warnings = outcome.warnings.length > 0
    ? el('details', { class: 'dc-warnings' }, [el('summary', { text: '건너뛴 항목 ' + outcome.warnings.length + '개' }), el('ul', {}, outcome.warnings.map(w => el('li', { text: w })))])
    : null;

  return el('div', { class: 'dc-proposal' }, [
    el('div', { class: 'dc-row is-between' }, [
      el('p', { class: 'dc-hint', text: '반영할 항목만 고르세요. 기존 내용은 바뀌지 않고, 고른 것만 추가돼요.' }),
      el('span', { class: 'dc-row is-quiet' }, [button('모두 선택', 'select-all-proposal', { small: true }), button('해제', 'clear-proposal', { small: true })])
    ]),
    ...groups,
    conflicts,
    warnings,
    button('고른 ' + selected.size + '개 반영', 'apply-proposal', { style: 'primary', disabled: selected.size === 0 })
  ]);
}

function group(title, items) {
  return el('fieldset', { class: 'dc-proposal-group' }, [el('legend', { text: title }), ...items]);
}

function proposalItem(pid, checked, label, detail) {
  return el('label', { class: 'dc-proposal-item' }, [
    el('input', { type: 'checkbox', checked, dataset: { field: 'proposal-pick', id: pid } }),
    el('span', {}, [el('strong', { text: label }), detail ? el('span', { class: 'dc-proposal-detail', text: detail }) : null])
  ]);
}
