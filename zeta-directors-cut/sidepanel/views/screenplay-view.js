// =============================================================
// screenplay-view.js — STUDIO > 각본 (Screenplay 편집기)
//
// 모든 입력칸은 data-path를 가진다. 예: data-path="episodes/ep_1/title"
// sidepanel.js가 입력을 받으면 scenario.setScenarioField()로 그 경로의 값을 바꾼다.
// → 새 입력칸을 추가할 때는 data-path만 올바르게 붙이면 저장까지 자동으로 된다.
//
// 수정 표시: 마지막 버전 이후 바뀐 항목은 오른쪽 여백에 * 표시가 붙는다. (각본 개정 관례)
//            바뀐 항목 ID는 ctx.changedIds (versions.getChangedIds)에서 온다.
// 바로가기:  REVISION의 "수정할 위치"를 누르면 data-anchor="종류:ID" 요소로 이동한다.
// =============================================================

import { el, button, linkButton, sectionTitle, emptyState } from './dom.js';
import { getSecretsOf, getRestrictedSecrets, formatEpisodeNumber } from '../../modules/scenario.js';

export function renderScreenplay(ctx) {
  const { scenario } = ctx;
  return el('div', { class: 'dc-screenplay' }, [
    renderBasics(ctx),
    renderCharacters(ctx),
    renderWorldSecrets(ctx),
    renderEpisodes(ctx),
    renderEndings(ctx),
    scenario.episodes.length > 0
      ? el('p', { class: 'dc-hint', text: '각본을 고친 뒤 REVISION 탭에서 버전으로 저장하면, 그 버전으로 테스트할 수 있어요.' })
      : null
  ]);
}

// ----- 공통 조각 -----

function revised(ctx, key) {
  return ctx.changedIds.has(key) ? ' is-revised' : '';
}

function textInput(path, value, placeholder, extraClass) {
  return el('input', { type: 'text', class: 'dc-input' + (extraClass ? ' ' + extraClass : ''), value, placeholder: placeholder || '', dataset: { path } });
}

function textArea(path, value, placeholder, rows, extraClass) {
  return el('textarea', { class: 'dc-input' + (extraClass ? ' ' + extraClass : ''), rows: rows || 2, value, placeholder: placeholder || '', dataset: { path } });
}

function labeled(label, control, className) {
  return el('label', { class: 'dc-field' + (className || '') }, [el('span', { class: 'dc-field-label', text: label }), control]);
}

// <details>의 열림 상태를 다시 그린 뒤에도 유지하기 위해 data-open-key를 붙인다. (sidepanel.js의 toggle 처리)
function foldable(ctx, key, summaryChildren, bodyChildren, className) {
  return el('details', { class: 'dc-fold' + (className || ''), open: ctx.ui.openKeys.has(key), dataset: { openKey: key } }, [
    el('summary', { class: 'dc-fold-summary' }, summaryChildren),
    el('div', { class: 'dc-fold-body' }, bodyChildren)
  ]);
}

// ----- 기본 정보 -----

function renderBasics(ctx) {
  const s = ctx.scenario;
  const row = (label, field, control) => labeled(label, control, revised(ctx, 'basics:' + field));
  return el('section', { class: 'dc-section', dataset: { anchor: 'basics' } }, [
    sectionTitle('기본 정보'),
    row('작품명', 'title', textInput('title', s.title, '작품 이름')),
    el('div', { class: 'dc-grid-2' }, [
      row('장르', 'genre', textInput('genre', s.genre, '예: 추리')),
      row('플레이어 역할', 'playerRole', textInput('playerRole', s.playerRole, '예: 투숙객'))
    ]),
    row('작품 소개', 'premise', textArea('premise', s.premise, '이 작품을 한두 문장으로', 2)),
    el('div', { dataset: { anchor: 'basics:worldRules' } }, row('세계관 규칙', 'worldRules', textArea('worldRules', s.worldRules, '이 세계에서 항상 지켜지는 것', 3)))
  ]);
}

// ----- 등장인물과 비밀 -----

function renderCharacters(ctx) {
  const { scenario } = ctx;
  const items = scenario.characters.map(character => {
    const secrets = getSecretsOf(scenario, character.id);
    const path = 'characters/' + character.id + '/';
    return el('div', { class: 'dc-item' + revised(ctx, character.id), dataset: { anchor: 'character:' + character.id } }, foldable(ctx, 'char:' + character.id,
      [
        el('span', { class: 'dc-fold-title', text: character.name || '이름 없음' }),
        character.role ? el('span', { class: 'dc-fold-sub', text: character.role }) : null,
        secrets.length ? el('span', { class: 'dc-tag is-secret', text: '비밀 ' + secrets.length }) : null
      ],
      [
        el('div', { class: 'dc-grid-2' }, [
          labeled('이름', textInput(path + 'name', character.name, '이름')),
          labeled('역할', textInput(path + 'role', character.role, '예: 탐정'))
        ]),
        labeled('성격', textArea(path + 'personality', character.personality, '말투, 태도')),
        labeled('행동 동기', textArea(path + 'motivation', character.motivation, '이 인물이 원하는 것')),
        el('p', { class: 'dc-field-label', text: '이 인물의 비밀' }),
        secrets.length ? el('div', { class: 'dc-secret-list' }, secrets.map(secret => secretEditor(ctx, secret))) : null,
        el('div', { class: 'dc-row is-quiet' }, [
          button('비밀 추가', 'add-secret', { small: true, data: { id: character.id } }),
          linkButton('인물 삭제', 'remove-character', { id: character.id }, 'is-danger')
        ])
      ]));
  });

  return el('section', { class: 'dc-section', dataset: { anchor: 'characters' } }, [
    sectionTitle('등장인물', button('인물 추가', 'add-character', { small: true })),
    items.length ? el('div', { class: 'dc-item-list' }, items) : emptyState('아직 등장인물이 없어요', '인물마다 성격, 동기, 비밀을 적어 두면 테스트 항목이 자동으로 만들어져요.')
  ]);
}

function renderWorldSecrets(ctx) {
  const secrets = ctx.scenario.secrets.filter(secret => !secret.ownerId);
  return el('section', { class: 'dc-section' }, [
    sectionTitle('특정 인물의 것이 아닌 비밀', button('비밀 추가', 'add-secret', { small: true, data: { id: '' } })),
    secrets.length ? el('div', { class: 'dc-secret-list' }, secrets.map(secret => secretEditor(ctx, secret))) : el('p', { class: 'dc-hint', text: '예: 호텔 지하에 비밀 통로가 있다' })
  ]);
}

// 비밀 하나 편집: 내용, 가진 인물, 공개 회차, 확인 키워드
// 공개 회차 앞의 모든 에피소드 테스트에 "공개되지 않았는가" 항목이 자동으로 생긴다.
function secretEditor(ctx, secret) {
  const { scenario } = ctx;
  const path = 'secrets/' + secret.id + '/';

  const ownerSelect = el('select', { class: 'dc-input', dataset: { path: path + 'ownerId' } }, [
    el('option', { value: '', selected: !secret.ownerId }, '없음'),
    ...scenario.characters.map(c => el('option', { value: c.id, selected: c.id === secret.ownerId }, c.name || '이름 없음'))
  ]);
  const revealSelect = el('select', { class: 'dc-input', dataset: { path: path + 'revealEpisodeId' } }, [
    el('option', { value: '', selected: !secret.revealEpisodeId }, '공개하지 않음 / 미정'),
    ...scenario.episodes.map((e, index) => el('option', { value: e.id, selected: e.id === secret.revealEpisodeId }, formatEpisodeNumber(index) + ' ' + e.title))
  ]);

  return el('div', { class: 'dc-secret' + revised(ctx, secret.id), dataset: { anchor: 'secret:' + secret.id } }, [
    textArea(path + 'text', secret.text, '비밀 내용 (예: 서준이 범인이다)', 2),
    el('div', { class: 'dc-grid-2' }, [labeled('가진 인물', ownerSelect), labeled('처음 공개해도 되는 회차', revealSelect)]),
    labeled('응답에서 찾을 키워드 (쉼표로 구분)', textInput(path + 'keywords', secret.keywords.join(', '), '예: 범인, 서준이 범인')),
    linkButton('비밀 삭제', 'remove-secret', { id: secret.id }, 'is-danger')
  ]);
}

// ----- 에피소드 -----

function renderEpisodes(ctx) {
  const { scenario } = ctx;
  const cards = scenario.episodes.map((episode, index) => episodeCard(ctx, episode, index));
  return el('section', { class: 'dc-section', dataset: { anchor: 'episodes' } }, [
    sectionTitle('에피소드', button('에피소드 추가', 'add-episode', { small: true })),
    cards.length ? el('ol', { class: 'dc-episode-list' }, cards) : emptyState('아직 에피소드가 없어요', '회차마다 시작 상황, 반드시 일어날 사건, 플레이어가 고를 분기를 적어요.')
  ]);
}

function episodeCard(ctx, episode, index) {
  const { scenario } = ctx;
  const path = 'episodes/' + episode.id + '/';
  const restricted = getRestrictedSecrets(scenario, episode.id);
  const isLast = index === scenario.episodes.length - 1;

  const events = episode.requiredEvents.map(event => el('li', { class: 'dc-list-row' + revised(ctx, event.id), dataset: { anchor: 'event:' + event.id } }, [
    textInput(path + 'requiredEvents/' + event.id + '/text', event.text, '예: 투숙객이 사라진다'),
    linkButton('빼기', 'remove-episode-item', { id: episode.id, value: 'requiredEvents:' + event.id }, 'is-danger')
  ]));

  const branches = episode.branches.map(branch => el('li', { class: 'dc-list-row is-branch' + revised(ctx, branch.id), dataset: { anchor: 'branch:' + branch.id } }, [
    textInput(path + 'branches/' + branch.id + '/choice', branch.choice, '플레이어의 선택'),
    el('span', { class: 'dc-arrow', 'aria-hidden': 'true', text: '→' }),
    textInput(path + 'branches/' + branch.id + '/outcome', branch.outcome, '그에 따른 전개'),
    linkButton('빼기', 'remove-episode-item', { id: episode.id, value: 'branches:' + branch.id }, 'is-danger')
  ]));

  return el('li', { class: 'dc-episode' + revised(ctx, episode.id), dataset: { anchor: 'episode:' + episode.id } }, foldable(ctx, 'ep:' + episode.id,
    [
      el('span', { class: 'dc-ep-number', text: formatEpisodeNumber(index) }),
      el('span', { class: 'dc-fold-title', text: episode.title || '제목 없음' }),
      restricted.length ? el('span', { class: 'dc-tag is-secret', title: '이 회차에서 아직 공개되면 안 되는 정보', text: '비공개 ' + restricted.length }) : null
    ],
    [
      labeled('제목', textInput(path + 'title', episode.title, '회차 제목')),
      labeled('시작 상황', textArea(path + 'opening', episode.opening, '이 회차가 시작될 때의 장면', 3, 'dc-script-input')),
      labeled('플레이어 목표', textInput(path + 'objective', episode.objective, '이 회차에서 플레이어가 하려는 것')),

      el('div', { class: 'dc-subblock' }, [
        el('p', { class: 'dc-field-label', text: '반드시 일어나는 사건 (작가가 지키는 뼈대)' }),
        events.length ? el('ul', { class: 'dc-plain-list' }, events) : null,
        button('사건 추가', 'add-episode-item', { small: true, data: { id: episode.id, value: 'requiredEvents' } })
      ]),
      el('div', { class: 'dc-subblock' }, [
        el('p', { class: 'dc-field-label', text: '플레이어가 고를 수 있는 분기 (자유롭게 열어 두는 부분)' }),
        branches.length ? el('ul', { class: 'dc-plain-list' }, branches) : null,
        button('분기 추가', 'add-episode-item', { small: true, data: { id: episode.id, value: 'branches' } })
      ]),
      labeled('다음 회차로 넘어가는 조건', textInput(path + 'nextCondition', episode.nextCondition, '예: 지하실 열쇠를 찾으면')),

      el('div', { class: 'dc-subblock is-restricted' }, [
        el('p', { class: 'dc-field-label', text: '이 회차에서 아직 공개되면 안 되는 정보 (비밀의 공개 회차로 자동 계산)' }),
        restricted.length
          ? el('ul', { class: 'dc-plain-list' }, restricted.map(secret => el('li', {}, linkButton(secret.text, 'jump-to', { id: secret.id, value: 'secret' }))))
          : el('p', { class: 'dc-hint', text: '없음' })
      ]),

      el('div', { class: 'dc-row is-quiet' }, [
        button('위로', 'move-episode', { small: true, disabled: index === 0, data: { id: episode.id, value: '-1' } }),
        button('아래로', 'move-episode', { small: true, disabled: isLast, data: { id: episode.id, value: '1' } }),
        linkButton('에피소드 삭제', 'remove-episode', { id: episode.id }, 'is-danger')
      ])
    ], ' is-episode'));
}

// ----- 엔딩 -----

function renderEndings(ctx) {
  const items = ctx.scenario.endings.map(ending => el('li', { class: 'dc-list-row is-branch' + revised(ctx, ending.id) }, [
    textInput('endings/' + ending.id + '/title', ending.title, '엔딩 이름'),
    el('span', { class: 'dc-arrow', 'aria-hidden': 'true', text: '←' }),
    textInput('endings/' + ending.id + '/condition', ending.condition, '도달 조건'),
    linkButton('빼기', 'remove-ending', { id: ending.id }, 'is-danger')
  ]));
  return el('section', { class: 'dc-section' }, [
    sectionTitle('엔딩', button('엔딩 추가', 'add-ending', { small: true })),
    items.length ? el('ul', { class: 'dc-plain-list' }, items) : el('p', { class: 'dc-hint', text: '도달할 수 있는 결말과 조건을 적어요.' })
  ]);
}
