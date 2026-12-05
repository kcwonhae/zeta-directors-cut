// =============================================================
// dom.js — 화면 요소를 만드는 도우미와, 화면 전체에서 쓰는 표시 규칙.
//
// 보안: 사용자가 쓴 글과 제타에서 가져온 글은 항상 textContent로 넣는다. (innerHTML 사용 안 함)
// 이벤트 규칙: 버튼은 data-action, 입력칸은 data-path(각본) 또는 data-field(그 외)를 붙이고,
//              실제 처리는 sidepanel.js가 한곳에서 한다.
// =============================================================

const PROPERTY_KEYS = ['value', 'checked', 'disabled', 'open', 'selected'];

// el(태그, 속성, 자식들). class, text, dataset, style(객체)을 지원한다.
export function el(tag, props, children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') Object.assign(node.style, value);
    else if (PROPERTY_KEYS.includes(key)) node[key] = value;
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  // 다시 그린 뒤 포커스를 되돌리기 위한 고유 키 (sidepanel.js render)
  if (!node.dataset.focusKey) {
    if (node.dataset.action) node.dataset.focusKey = [node.dataset.action, node.dataset.id || '', node.dataset.value || ''].join(':');
    else if (node.dataset.path) node.dataset.focusKey = 'path:' + node.dataset.path;
    else if (node.dataset.field) node.dataset.focusKey = 'field:' + node.dataset.field + ':' + (node.dataset.id || '');
  }
  appendChildren(node, children);
  return node;
}

export function appendChildren(node, children) {
  for (const child of [].concat(children === undefined ? [] : children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
}

export function sectionTitle(text, extra) {
  return el('div', { class: 'dc-section-head' }, [el('h3', { class: 'dc-section-title', text }), extra || null]);
}

export function emptyState(title, description, action) {
  return el('div', { class: 'dc-empty' }, [
    el('p', { class: 'dc-empty-title', text: title }),
    description ? el('p', { class: 'dc-empty-text', text: description }) : null,
    action || null
  ]);
}

export function button(label, action, options) {
  const opts = options || {};
  return el('button', {
    type: 'button',
    class: 'dc-btn' + (opts.style ? ' is-' + opts.style : '') + (opts.small ? ' is-small' : ''),
    disabled: opts.disabled || null,
    title: opts.title || null,
    'aria-pressed': opts.pressed === undefined ? null : String(opts.pressed),
    dataset: Object.assign({ action }, opts.data || {})
  }, label);
}

export function linkButton(label, action, data, extraClass) {
  return el('button', { type: 'button', class: 'dc-link' + (extraClass ? ' ' + extraClass : ''), dataset: Object.assign({ action }, data || {}) }, label);
}

// ---------------------------------------------------------------
// 수정 고 색상 (revision colors)
// 영화 각본은 개정할 때마다 종이 색을 정해진 순서로 바꾼다. 버전 번호에 그 색을 붙인다.
// 순서를 바꾸거나 색을 조정하려면 이 배열만 고치면 된다.
// ---------------------------------------------------------------
export const REVISION_COLORS = [
  { name: '백', hex: '#E8E4DA' },
  { name: '청', hex: '#8FB2D9' },
  { name: '분홍', hex: '#E3A6BC' },
  { name: '노랑', hex: '#E6D27A' },
  { name: '초록', hex: '#9CCB9A' },
  { name: '황금', hex: '#D9A94A' },
  { name: '담황', hex: '#D8C3A0' },
  { name: '연어', hex: '#E59A82' },
  { name: '체리', hex: '#C9606F' }
];

export function revisionColor(versionNumber) {
  return REVISION_COLORS[(Math.max(1, versionNumber) - 1) % REVISION_COLORS.length];
}

// "v2" 표시. 그 버전의 수정 고 색이 왼쪽 띠로 붙는다.
export function versionChip(versionNumber, extraText) {
  const color = revisionColor(versionNumber);
  const chip = el('span', { class: 'dc-vchip', title: color.name + '색 수정 고' }, 'v' + versionNumber + (extraText ? ' ' + extraText : ''));
  chip.style.setProperty('--rev', color.hex);
  return chip;
}

export function formatDate(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  const pad = n => String(n).padStart(2, '0');
  return (date.getMonth() + 1) + '/' + date.getDate() + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}
