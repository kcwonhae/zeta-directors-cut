// =============================================================
// dialog.js — 확인 창과 입력 창. 브라우저 기본 <dialog>를 사용한다.
//
// openDialog()는 Promise를 돌려준다. 사용자가 고른 버튼의 value와 입력값을 받는다.
//   const result = await openDialog({ title, body, actions });
//   result.action  → 누른 버튼의 value (Esc나 바깥 닫기면 'cancel')
//   result.fields  → { 입력칸 name: 값 } / 체크박스는 체크된 value 배열
// =============================================================

import { el } from './dom.js';

export function openDialog(options) {
  return new Promise(resolve => {
    const form = el('form', { method: 'dialog', class: 'dc-dialog-form' });
    const dialog = el('dialog', { class: 'dc-dialog', 'aria-label': options.title }, form);

    form.append(el('h2', { class: 'dc-dialog-title', text: options.title }));
    if (options.description) form.append(el('p', { class: 'dc-dialog-text', text: options.description }));
    if (options.body) form.append(el('div', { class: 'dc-dialog-body' }, options.body));

    const buttons = options.actions.map(action => el('button', {
      type: 'submit',
      value: action.value,
      class: 'dc-btn ' + (action.style ? 'is-' + action.style : ''),
      // 필수 입력칸 검사는 저장 성격의 버튼에만 적용한다.
      formnovalidate: action.skipValidation ? true : null
    }, action.label));
    form.append(el('div', { class: 'dc-dialog-actions' }, buttons));

    dialog.addEventListener('close', () => {
      const fields = collectFields(form);
      dialog.remove();
      resolve({ action: dialog.returnValue || 'cancel', fields: fields });
    });

    document.body.append(dialog);
    dialog.showModal();
    const firstInput = form.querySelector('input:not([type="checkbox"]), textarea');
    if (firstInput) firstInput.focus();
  });
}

function collectFields(form) {
  const fields = {};
  for (const input of form.querySelectorAll('input, textarea, select')) {
    if (!input.name) continue;
    if (input.type === 'checkbox') {
      if (!fields[input.name]) fields[input.name] = [];
      if (input.checked) fields[input.name].push(input.value);
    } else {
      fields[input.name] = input.value;
    }
  }
  return fields;
}

// 간단한 "정말 할까요?" 확인 창.
export async function confirmDialog(title, description, confirmLabel, style) {
  const result = await openDialog({
    title: title,
    description: description,
    actions: [
      { label: '취소', value: 'cancel', skipValidation: true },
      { label: confirmLabel, value: 'confirm', style: style || 'primary' }
    ]
  });
  return result.action === 'confirm';
}

// 체크박스 묶음. 인물 선택(공유 대상, 목격자 정정 등)에 쓴다.
// items: [{ value, label, checked, tint }]
export function checkboxGroup(name, items) {
  return el('div', { class: 'dc-check-group' }, items.map(item => {
    const box = el('input', { type: 'checkbox', name: name, value: item.value, checked: item.checked });
    return el('label', { class: 'dc-check' }, [box, el('span', { text: item.label })]);
  }));
}

export function textField(label, name, value, options) {
  const opts = options || {};
  const input = opts.multiline
    ? el('textarea', { name: name, rows: 3, value: value || '', placeholder: opts.placeholder || '' })
    : el('input', { type: 'text', name: name, value: value || '', placeholder: opts.placeholder || '', required: opts.required || null, maxlength: opts.maxLength || null });
  return el('label', { class: 'dc-field' }, [el('span', { class: 'dc-field-label', text: label }), input]);
}
