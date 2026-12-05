// =============================================================
// studio-view.js — STUDIO 탭. 네 구역으로 나뉜다.
//   아이디어   — 장면을 보고 떠오른 생각 기록 (+ 선택한 장면을 참고로 가져오기)
//   AI와 쓰기  — writing-room-view.js
//   각본       — screenplay-view.js
//   내보내기   — 제타 제작 화면용 복사, 작품 파일 내보내기·가져오기, 삭제
// =============================================================

import { el, button, linkButton, sectionTitle, emptyState, formatDate } from './dom.js';
import { renderWritingRoom } from './writing-room-view.js';
import { renderScreenplay } from './screenplay-view.js';
import { buildZetaPasteSections } from '../../modules/zeta-export.js';

export const STUDIO_SECTIONS = [
  { id: 'ideas', label: '아이디어' },
  { id: 'writing', label: 'AI와 쓰기' },
  { id: 'screenplay', label: '각본' },
  { id: 'export', label: '내보내기' }
];

export function renderStudio(ctx) {
  const nav = el('nav', { class: 'dc-subnav', 'aria-label': 'STUDIO 구역' }, STUDIO_SECTIONS.map(section => el('button', {
    type: 'button',
    class: 'dc-subnav-btn',
    'aria-pressed': String(ctx.ui.studioSection === section.id),
    dataset: { action: 'studio-section', value: section.id }
  }, section.label)));

  let body;
  if (ctx.ui.studioSection === 'writing') body = renderWritingRoom(ctx);
  else if (ctx.ui.studioSection === 'screenplay') body = renderScreenplay(ctx);
  else if (ctx.ui.studioSection === 'export') body = renderExport(ctx);
  else body = renderIdeas(ctx);

  return el('div', { class: 'dc-studio' }, [nav, body]);
}

// ---------------------------------------------------------------
// 아이디어
// ---------------------------------------------------------------

function renderIdeas(ctx) {
  const { project, ui } = ctx;
  const draft = ui.ideaDraft;

  const reference = ui.capturedScene
    ? el('figure', { class: 'dc-reference' }, [
      el('blockquote', { text: ui.capturedScene.text }),
      el('figcaption', {}, [
        '참고 장면' + (ui.capturedScene.truncated ? ' (앞부분만)' : '') + ' — 다른 사람의 글일 수 있어요. 내 작품 설정에는 자동으로 들어가지 않아요. ',
        linkButton('빼기', 'clear-captured-scene')
      ])
    ])
    : null;

  const capture = el('section', { class: 'dc-section dc-capture' }, [
    sectionTitle('장면에서 떠오른 아이디어'),
    el('div', { class: 'dc-row' }, [
      button('선택한 장면 가져오기', 'capture-scene', { small: true }),
      el('span', { class: 'dc-hint', text: '제타에서 문장을 드래그해 선택한 뒤 누르세요.' })
    ]),
    ui.captureError ? el('p', { class: 'dc-error', role: 'alert', text: ui.captureError }) : null,
    reference,
    el('div', { class: 'dc-grid-2' }, [
      field('제목', el('input', { type: 'text', class: 'dc-input', maxlength: 60, placeholder: '예: 모두가 거짓말을 하는 호텔', value: draft.title, dataset: { field: 'idea-title' } })),
      field('장르', el('input', { type: 'text', class: 'dc-input', maxlength: 20, placeholder: '예: 추리', value: draft.genre, dataset: { field: 'idea-genre' } }))
    ]),
    field('내 아이디어', el('textarea', { class: 'dc-input', rows: 3, placeholder: '이 장면을 보고 떠오른 나만의 이야기', value: draft.note, dataset: { field: 'idea-note' } })),
    el('div', { class: 'dc-row' }, [
      button('이 작품에 저장', 'save-idea', { style: 'primary' }),
      button('새 작품으로 시작', 'idea-to-new-project')
    ])
  ]);

  const list = project.ideas.length > 0
    ? el('ul', { class: 'dc-idea-list' }, project.ideas.map(idea => el('li', { class: 'dc-idea' }, [
      el('p', { class: 'dc-idea-title' }, [idea.title, idea.genre ? el('span', { class: 'dc-tag', text: idea.genre }) : null]),
      idea.note ? el('p', { class: 'dc-idea-note', text: idea.note }) : null,
      idea.reference ? el('details', { class: 'dc-idea-ref' }, [
        el('summary', { text: '참고 장면 보기' }),
        el('blockquote', { text: idea.reference.text }),
        el('p', { class: 'dc-hint', text: '출처: ' + (idea.reference.pageTitle || '알 수 없는 페이지') + ' (' + formatDate(idea.reference.capturedAt) + ')' })
      ]) : null,
      el('div', { class: 'dc-row is-quiet' }, [
        linkButton('수정', 'edit-idea', { id: idea.id }),
        linkButton('삭제', 'delete-idea', { id: idea.id }, 'is-danger')
      ])
    ])))
    : emptyState('아직 기록한 아이디어가 없어요', '플레이하다 마음에 든 장면이 있으면 선택해서 가져오고, 떠오른 생각을 적어 두세요.');

  return el('div', {}, [capture, el('section', { class: 'dc-section' }, [sectionTitle('이 작품의 아이디어'), list])]);
}

function field(label, input) {
  return el('label', { class: 'dc-field' }, [el('span', { class: 'dc-field-label', text: label }), input]);
}

// ---------------------------------------------------------------
// 내보내기
// ---------------------------------------------------------------

function renderExport(ctx) {
  const sections = buildZetaPasteSections(ctx.scenario);

  const paste = el('section', { class: 'dc-section' }, [
    sectionTitle('제타 제작 화면에 붙여넣기'),
    el('p', { class: 'dc-hint', text: '제타에 직접 입력하지 않아요. 항목별로 복사해 제작 화면에 붙여넣으세요. 항목 이름은 이용자 제작 가이드를 참고한 것이라 실제 화면과 다를 수 있어요.' }),
    sections.length > 0
      ? el('ul', { class: 'dc-paste-list' }, sections.map(section => el('li', { class: 'dc-paste' }, [
        el('div', { class: 'dc-row is-between' }, [
          el('span', { class: 'dc-paste-label', text: section.label }),
          button('복사', 'copy-paste-section', { small: true, data: { id: section.id } })
        ]),
        el('pre', { class: 'dc-script', text: section.text })
      ])))
      : emptyState('붙여넣을 내용이 없어요', '각본에 작품 소개, 인물, 에피소드를 채우면 여기에 나타나요.')
  ]);

  const file = el('section', { class: 'dc-section' }, [
    sectionTitle('작품 파일'),
    el('p', { class: 'dc-hint', text: '작품 전체(시나리오, 버전, 테스트, 문제)를 JSON 파일로 저장하거나 불러와요.' }),
    el('label', { class: 'dc-check' }, [
      el('input', { type: 'checkbox', checked: ctx.ui.exportIncludeReferences, dataset: { field: 'export-include-references' } }),
      el('span', { text: '참고 장면도 포함 (다른 사람의 글일 수 있어 기본은 제외)' })
    ]),
    el('div', { class: 'dc-row' }, [
      button('JSON 내보내기', 'export-project'),
      button('JSON 가져오기', 'import-project'),
      el('input', { type: 'file', accept: 'application/json,.json', class: 'dc-hidden', id: 'dc-import-file', dataset: { field: 'import-file' } })
    ])
  ]);

  const danger = el('section', { class: 'dc-section' }, [
    sectionTitle('작품 삭제'),
    button('이 작품 삭제', 'delete-project', { style: 'danger', small: true })
  ]);

  return el('div', {}, [paste, file, danger]);
}
