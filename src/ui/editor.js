// 하루 편집, 여러 날 채우기의 근무 고르기, 예정 확인
import { h, fill, button, dutyMark, formatDate, sheetFrame, SECURITY_NOTE } from './dom.js';
import { dayOf } from '../domain/records.js';
import { makeDuty, validateDuty, parseKm, NAME_MAX, KM_MAX } from '../domain/model.js';

/** 새 근무 이름 칸. add()는 비어 있으면 null, 넣을 수 없으면 오류를 보여 주고 false. */
function newDutyField(getState, onAdd, label) {
  const input = h('input', { type: 'text', id: 'new-duty', maxlength: NAME_MAX * 2, autocomplete: 'off', placeholder: '예: 부르는 이름 그대로',
    onKeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } } });
  const error = h('p', { class: 'form-error', role: 'alert' });
  function add() {
    if (!input.value.trim()) return null;
    const duty = makeDuty(getState(), input.value);
    const problem = validateDuty(getState(), duty);
    fill(error, problem);
    if (problem) { input.focus(); return false; }
    input.value = '';
    onAdd(duty);
    return duty;
  }
  const el = h('div', { class: 'field' }, h('label', { for: 'new-duty' }, label),
    h('div', { class: 'input-row' }, input, button('추가', () => { if (add() === null) input.focus(); }, { 'data-testid': 'add-duty' })), error);
  return { el, add, isEmpty: () => !input.value.trim() };
}

export function renderDayEditor(root, { state, date, today, onSave, onClose }) {
  const day = dayOf(state, date);
  const future = date > today;
  const field = future ? 'planned' : 'done';
  const added = [];
  const entries = new Map(day.duties.map((e) => [e.dutyId, { ...e }]));
  const live = () => ({ ...state, duties: [...state.duties, ...added] });
  /** 계기 칸에 적힌 글자 그대로. 횟수를 바꿔 다시 그려도 남는다. */
  const kmText = new Map(day.duties.filter((e) => e.km !== undefined).map((e) => [e.dutyId, String(e.km)]));
  const draft = () => [...entries.values()].filter((e) => e.done + e.planned > 0)
    .map(({ dutyId, done, planned }) => ({ dutyId, done, planned, km: done ? (kmText.get(dutyId) ?? '').trim() : '' }));
  const before = JSON.stringify(draft());

  const chosen = h('ul', { class: 'entries' });
  const choices = h('div', { class: 'choices' });
  const note = h('textarea', { id: 'day-note', rows: 4, value: day.note });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const heading = h('h3', { class: 'sub-title', tabindex: '-1' }, future ? '이 날 설 근무' : '이 날 근무');

  const change = (id, key, delta) => {
    const e = entries.get(id) ?? { dutyId: id, done: 0, planned: 0 };
    e[key] = Math.max(0, e[key] + delta);
    entries.set(id, e);
    if (e.done + e.planned === 0) entries.delete(id);
  };
  /** 다시 그린 뒤 누르던 단추로 초점을 돌려준다. 단추가 없어졌으면 제목으로. */
  const act = (key, fn) => { fn(); draw(); (root.querySelector(`[data-key="${CSS.escape(key)}"]`) ?? heading).focus({ preventScroll: true }); };

  const newDuty = newDutyField(live, (duty) => { added.push(duty); act(`${duty.id}+`, () => change(duty.id, field, 1)); }, '새 근무 이름');

  function row(duty, e) {
    const step = (sign, delta, label) => h('button', { type: 'button', class: 'step', 'aria-label': `${duty.name} ${label}`, 'data-key': `${duty.id}${sign}`, disabled: delta < 0 && e[field] === 0, onClick: () => act(`${duty.id}${sign}`, () => change(duty.id, field, delta)) }, delta < 0 ? '−' : '+');
    const waiting = !future && e.planned > 0;
    return h('li', { class: 'entry', 'data-duty': duty.name },
      h('div', { class: 'entry__main' }, dutyMark(duty, { planned: e.done === 0 }), h('span', { class: 'entry__name' }, duty.name),
        h('span', { class: 'stepper' }, step('-', -1, '한 번 빼기'), h('output', { 'aria-live': 'polite' }, `${e[field]}회`), step('+', 1, '한 번 더하기'))),
      e.done > 0 ? kmField(duty, e.done) : null,
      waiting ? h('div', { class: 'entry__plan' }, h('span', null, `예정 ${e.planned}회`),
        button('안 섰음', () => act(`${duty.id}no`, () => change(duty.id, 'planned', -1)), { small: true, 'data-key': `${duty.id}no` }),
        button('섰음', () => act(`${duty.id}yes`, () => { change(duty.id, 'done', 1); change(duty.id, 'planned', -1); }), { small: true, kind: 'primary', 'data-key': `${duty.id}yes` })) : null,
      future && e.done > 0 ? h('p', { class: 'small muted' }, `선 근무 ${e.done}회로 적혀 있습니다.`) : null);
  }

  function kmField(duty, done) {
    // 붙여넣은 숫자의 끝이 잘리지 않도록 전체 입력을 저장할 때 parseKm으로 검증한다.
    const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': `${duty.name} 계기 (km)`, 'data-km': duty.id, value: kmText.get(duty.id) ?? '',
      onInput: () => { kmText.set(duty.id, input.value); fill(error); } });
    return h('label', { class: 'entry__km' }, h('span', null, done > 1 ? `계기 (${done}회 합계)` : '계기'), input, h('span', null, 'km'));
  }

  function draw() {
    const all = live().duties;
    const rest = all.filter((d) => !entries.has(d.id) && !d.hidden);
    fill(chosen, entries.size ? all.filter((d) => entries.has(d.id)).map((d) => row(d, entries.get(d.id)))
      : h('li', { class: 'muted small' }, all.length ? '아래에서 근무를 고르세요.' : '아래에 근무 이름을 적으세요.'));
    fill(choices, rest.map((d) => h('button', { type: 'button', class: 'choice', 'data-choice': d.name, onClick: () => act(`${d.id}+`, () => change(d.id, field, 1)) }, dutyMark(d), h('span', null, d.name))));
  }

  const save = () => {
    if (newDuty.add() === false) return; // 적다 만 이름도 넣는다. 넣을 수 없으면 이유를 보여 주고 멈춘다.
    const used = added.filter((d) => entries.has(d.id));
    const duties = draft().map((e) => ({ ...e, km: parseKm(e.km) }));
    const wrong = duties.find((e) => Number.isNaN(e.km));
    if (wrong) {
      fill(error, `${live().duties.find((d) => d.id === wrong.dutyId).name} 계기는 0~${KM_MAX.toLocaleString('ko-KR')} 사이 숫자로, 소수는 첫째 자리까지 적어 주세요.`);
      root.querySelector(`[data-km="${CSS.escape(wrong.dutyId)}"]`).focus();
      return;
    }
    fill(error, onSave({ duties, note: note.value }, used) ?? null);
  };

  draw();
  sheetFrame(root, formatDate(date, { year: true }), onClose,
    h('div', { class: 'editor' }, h('div', null, heading, chosen, choices, newDuty.el,
    h('p', { class: 'small muted' }, future ? '예정은 횟수에 들어가지 않습니다. 근무한 뒤 "섰음"을 누르면 셉니다.' : '계기에는 그 근무 때 달린 거리를 적습니다. 운전하지 않았으면 비워 두세요. 밤을 넘긴 근무는 시작한 날에 한 번만 적으세요.')),
    h('div', { class: 'editor__note' }, h('div', { class: 'field' }, h('label', { for: 'day-note' }, '일기'), note, h('p', { class: 'small muted' }, SECURITY_NOTE)),
      error,
      h('div', { class: 'sheet__actions' }, button('저장', save, { kind: 'primary', 'data-testid': 'save-day' }), button('닫기', onClose)))));
  return { isDirty: () => JSON.stringify(draft()) !== before || note.value !== day.note || !newDuty.isEmpty() };
}

export function renderDutyPick(root, { state, onPick, onClose }) {
  const visible = state.duties.filter((d) => !d.hidden);
  const field = newDutyField(() => state, (duty) => onPick(duty, true), visible.length ? '또는 새 근무 이름' : '근무 이름');
  sheetFrame(root, '여러 날 채우기', onClose,
    h('p', null, '넣을 근무를 하나 고른 뒤 달력에서 날짜를 누르세요.'),
    h('div', { class: 'choices' }, visible.map((d) => h('button', { type: 'button', class: 'choice', 'data-choice': d.name, onClick: () => onPick(d, false) }, dutyMark(d), h('span', null, d.name)))),
    field.el);
}

/** 예정 확인. 누를 때마다 바로 저장한다. */
export function renderConfirm(root, { items, onResolve, onAll, onClose }) {
  sheetFrame(root, '근무 확인', onClose,
    h('p', null, '예정으로 적어 둔 근무입니다. 실제로 섰는지 골라 주세요. "안 섰음"을 누르면 예정이 지워집니다. 계기는 확인한 뒤 달력에서 그 날짜를 고쳐 적으세요.'),
    h('ul', { class: 'entries' }, items.map(({ date, duty, planned }) => h('li', { class: 'entry', 'data-confirm': `${date} ${duty.name}` },
      h('div', { class: 'entry__main' }, dutyMark(duty, { planned: true }),
        h('span', { class: 'entry__name' }, duty.name, h('small', null, `${formatDate(date)}${planned > 1 ? ` · ${planned}회 남음` : ''}`))),
      h('div', { class: 'entry__plan' },
        button('안 섰음', () => onResolve(date, duty.id, false), { small: true, 'aria-label': `${formatDate(date)} ${duty.name} 안 섰음` }),
        button('섰음', () => onResolve(date, duty.id, true), { small: true, kind: 'primary', 'aria-label': `${formatDate(date)} ${duty.name} 섰음` }))))),
    h('div', { class: 'sheet__actions' }, button('모두 섰음', onAll, { kind: 'primary', 'data-testid': 'confirm-all' }), button('닫기', onClose)));
}
