// 하루 편집, 여러 날 채우기의 근무 고르기, 예정 확인
import { h, fill, button, dutyMark, formatDate, formatKm, sheetFrame, SECURITY_NOTE } from './dom.js';
import { dayOf, addKm } from '../domain/records.js';
import { makeDuty, validateDuty, makeCar, findCar, validateCar, parseKm, KM_MAX } from '../domain/model.js';

/** 새 근무 이름 칸. add()는 비어 있으면 null, 넣을 수 없으면 오류를 보여 주고 false. */
function newDutyField(getState, onAdd, label) {
  // 이름과 번호 칸에는 maxlength를 두지 않는다. 붙여넣은 글자의 끝이 말없이 잘린 채 통과하지 않도록 길이는 검증에서 거른다.
  const input = h('input', { type: 'text', id: 'new-duty', autocomplete: 'off', placeholder: '예: 부르는 이름 그대로',
    onInput: () => fill(error),
    onKeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } } });
  const error = h('p', { class: 'form-error', role: 'alert' });
  function add() {
    fill(error);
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
  const addedCars = [];
  const live = () => ({ ...state, duties: [...state.duties, ...added], cars: [...state.cars, ...addedCars] });
  /** 근무마다 고른 차의 고유 번호 */
  const picked = new Map(day.duties.map((e) => [e.dutyId, new Set(e.cars?.map((c) => c.carId))]));
  // 뺀 차의 거리도 다른 차나 근무 합계에 남을 수 있어 충돌 검사에 쓸 번호는 계속 보관한다.
  const selectedCarIds = new Set([...picked.values()].flatMap((ids) => [...ids]));
  const carsOf = (dutyId) => live().cars.filter((c) => picked.get(dutyId)?.has(c.id));
  /** 계기 칸에 적힌 글자 그대로. 횟수를 바꿔 다시 그려도 남는다. 열쇠: 차를 안 골랐으면 근무, 골랐으면 근무와 차 */
  const kmKey = (...ids) => JSON.stringify(ids.filter(Boolean));
  const kmText = new Map(day.duties.flatMap((e) => [[kmKey(e.dutyId), e.km], ...(e.cars ?? []).map((c) => [kmKey(e.dutyId, c.carId), c.km])])
    .filter(([, km]) => km !== undefined).map(([key, km]) => [key, String(km)]));
  const textOf = (...key) => (kmText.get(kmKey(...key)) ?? '').trim();
  /** 적다 만 차 번호: 근무 → 글자. 있으면 번호 칸이 열려 있다. */
  const carText = new Map();
  /** 이 날에 있는 근무인지. 0회로 뺀 근무도 entries에 남겨, 되돌리면 순서와 적어 둔 차·계기가 그대로 돌아온다. */
  const has = (id) => { const e = entries.get(id); return Boolean(e && e.done + e.planned > 0); };
  /** 저장할 때 넣을, 적다 만 차 번호. 선 근무가 아니면 칸이 보이지 않으므로 뺀다. */
  const openCarText = () => [...carText].filter(([id, text]) => text.trim() && entries.get(id)?.done);
  const draft = () => [...entries.values()].filter((e) => has(e.dutyId)).map(({ dutyId, done, planned }) => {
    const cars = done ? carsOf(dutyId) : [];
    return { dutyId, done, planned, ...(cars.length ? { cars: cars.map((c) => ({ carId: c.id, km: textOf(dutyId, c.id) })) } : { km: done ? textOf(dutyId) : '' }) };
  });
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
  };
  /** 다시 그린 뒤 누르던 단추로 초점을 돌려준다. 단추가 없어졌거나 누를 수 없으면 제목으로. */
  const act = (key, fn) => { fn(); fill(error); draw(); (root.querySelector(`[data-key="${CSS.escape(key)}"]:not(:disabled)`) ?? heading).focus({ preventScroll: true }); };

  /** 적어 둔 거리를 옮긴다. 옮긴 자리는 비워 두 번 더해지지 않게 한다. */
  const moveKm = (from, to) => {
    const text = kmText.get(from);
    if (text?.trim()) kmText.set(to, text);
    kmText.delete(from);
  };
  /** 차를 고르거나 뺀다. 첫 차는 근무에 적어 둔 거리를 받고, 마지막 차를 빼면 근무로 돌려준다. 남은 차의 칸이 모두 비어 있으면 그중 첫 차로 옮기고, 무엇이든 적혀 있으면(잘못 적은 값 포함) 뺀 차의 거리는 버린다. */
  const toggleCar = (dutyId, carId) => {
    const set = picked.get(dutyId) ?? new Set();
    picked.set(dutyId, set);
    if (set.delete(carId)) {
      const rest = carsOf(dutyId);
      const removed = kmKey(dutyId, carId);
      // 다른 차에 거리가 있으면 뺀 차의 계기는 다시 고를 때도 합산하지 않는다.
      if (rest.some((c) => textOf(dutyId, c.id))) kmText.delete(removed);
      else moveKm(removed, kmKey(dutyId, rest[0]?.id));
    } else {
      if (!set.size) moveKm(kmKey(dutyId), kmKey(dutyId, carId));
      set.add(carId);
      selectedCarIds.add(carId);
    }
  };
  /** 번호 칸에 적은 차를 고른다. 있는 번호면 그 차를 쓴다. @returns {string|null} 넣을 수 없는 이유 */
  const addCar = (dutyId) => {
    const text = carText.get(dutyId) ?? '';
    let car = text.trim() ? findCar(live(), text) : null;
    if (!car) {
      car = makeCar(text);
      const problem = validateCar(live(), car);
      if (problem) return problem;
      addedCars.push(car);
    }
    if (!picked.get(dutyId)?.has(car.id)) toggleCar(dutyId, car.id);
    carText.delete(dutyId);
    act(`${dutyId}/car/${car.id}`, () => {});
    return null;
  };

  const newDuty = newDutyField(live, (duty) => { added.push(duty); act(`${duty.id}+`, () => change(duty.id, field, 1)); }, '새 근무 이름');

  function row(duty, e) {
    const step = (sign, delta, label) => h('button', { type: 'button', class: 'step', 'aria-label': `${duty.name} ${label}`, 'data-key': `${duty.id}${sign}`, disabled: delta < 0 && e[field] === 0, onClick: () => act(`${duty.id}${sign}`, () => change(duty.id, field, delta)) }, delta < 0 ? '−' : '+');
    const waiting = !future && e.planned > 0;
    return h('li', { class: 'entry', 'data-duty': duty.name },
      h('div', { class: 'entry__main' }, dutyMark(duty, { planned: e.done === 0 }), h('span', { class: 'entry__name' }, duty.name),
        h('span', { class: 'stepper' }, step('-', -1, '한 번 빼기'), h('output', { 'aria-live': 'polite' }, `${e[field]}회`), step('+', 1, '한 번 더하기'))),
      e.done > 0 ? driving(duty, e.done) : null,
      waiting ? h('div', { class: 'entry__plan' }, h('span', null, `예정 ${e.planned}회`),
        button('안 섰음', () => act(`${duty.id}no`, () => change(duty.id, 'planned', -1)), { small: true, 'data-key': `${duty.id}no` }),
        button('섰음', () => act(`${duty.id}yes`, () => { change(duty.id, 'done', 1); change(duty.id, 'planned', -1); }), { small: true, kind: 'primary', 'data-key': `${duty.id}yes` })) : null,
      future && e.done > 0 ? h('p', { class: 'small muted' }, `선 근무 ${e.done}회로 적혀 있습니다.`) : null);
  }

  /** 선 근무의 차와 계기. 차를 고르면 계기 칸이 차마다 나온다. */
  function driving(duty, done) {
    const cars = carsOf(duty.id);
    const sum = h('strong');
    const drawSum = () => {
      const kms = cars.map((c) => parseKm(textOf(duty.id, c.id)));
      const km = kms.filter((n) => n !== null).reduce(addKm, null);
      fill(sum, kms.some(Number.isNaN) ? '계기를 확인해 주세요' : km === null ? '—' : formatKm(km));
    };
    drawSum();
    return [carPicker(duty), cars.length ? cars.map((c) => kmField(duty, cars.length > 1 ? 1 : done, c, drawSum)) : kmField(duty, done),
      cars.length > 1 ? h('p', { class: 'entry__sum', 'data-testid': 'car-sum' }, h('span', null, '합계'), sum) : null];
  }

  function carPicker(duty) {
    const key = `${duty.id}/car`;
    const open = carText.has(duty.id);
    const chips = live().cars.filter((c) => !c.hidden || picked.get(duty.id)?.has(c.id)).map((c) => {
      const on = Boolean(picked.get(duty.id)?.has(c.id));
      return h('button', { type: 'button', class: 'car', 'aria-pressed': String(on), 'data-car': c.name, 'data-key': `${key}/${c.id}`, onClick: () => act(`${key}/${c.id}`, () => toggleCar(duty.id, c.id)) },
        on ? h('span', { 'aria-hidden': 'true' }, '✓ ') : null, c.name);
    });
    return h('div', { class: 'entry__cars', role: 'group', 'aria-label': `${duty.name} 차` }, h('span', { class: 'entry__label' }, '차'), chips,
      open ? null : h('button', { type: 'button', class: 'car car--add', 'aria-label': `${duty.name} 차 추가`, onClick: () => act(`${key}-new`, () => carText.set(duty.id, '')) }, '+ 차 추가'),
      open ? carField(duty, `${key}-new`) : null);
  }

  function carField(duty, key) {
    const problem = h('p', { class: 'form-error', role: 'alert' });
    const add = () => { const reason = addCar(duty.id); if (reason) { fill(problem, reason); input.focus(); } };
    const input = h('input', { type: 'text', autocomplete: 'off', placeholder: '차 번호', 'aria-label': `${duty.name} 차 번호`, 'data-key': key, value: carText.get(duty.id),
      onInput: () => { carText.set(duty.id, input.value); fill(problem); },
      onKeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } } });
    return h('div', { class: 'entry__newcar' }, h('div', { class: 'input-row' }, input, button('추가', add, { 'aria-label': `${duty.name} 차 번호 추가` })), problem);
  }

  function kmField(duty, done, car = null, onChange = null) {
    const key = kmKey(duty.id, car?.id);
    // 붙여넣은 숫자의 끝이 잘리지 않도록 전체 입력을 저장할 때 parseKm으로 검증한다.
    const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': `${duty.name} ${car ? `${car.name} ` : ''}계기 (km)`, 'data-km': key, value: kmText.get(key) ?? '',
      onInput: () => { kmText.set(key, input.value); fill(error); onChange?.(); } });
    return h('label', { class: 'entry__km' }, h('span', null, `${car ? `${car.name} ` : ''}계기${done > 1 ? ` (${done}회 합계)` : ''}`), input, h('span', null, 'km'));
  }

  function draw() {
    const all = live().duties;
    const rest = all.filter((d) => !has(d.id) && !d.hidden);
    fill(chosen, all.some((d) => has(d.id)) ? all.filter((d) => has(d.id)).map((d) => row(d, entries.get(d.id)))
      : h('li', { class: 'muted small' }, all.length ? '아래에서 근무를 고르세요.' : '아래에 근무 이름을 적으세요.'));
    fill(choices, rest.map((d) => h('button', { type: 'button', class: 'choice', 'data-choice': d.name, onClick: () => act(`${d.id}+`, () => change(d.id, field, 1)) }, dutyMark(d), h('span', null, d.name))));
  }

  const save = () => {
    if (newDuty.add() === false) return; // 적다 만 이름도 넣는다. 넣을 수 없으면 이유를 보여 주고 멈춘다.
    for (const [dutyId] of openCarText()) { // 적다 만 차 번호도 마찬가지다
      const problem = addCar(dutyId);
      if (!problem) continue;
      const input = root.querySelector(`[data-key="${CSS.escape(`${dutyId}/car-new`)}"]`);
      fill(input.closest('.entry__newcar').querySelector('.form-error'), problem);
      input.focus();
      return;
    }
    const used = added.filter((d) => has(d.id));
    const duties = draft().map((e) => (e.cars ? { ...e, cars: e.cars.map((c) => ({ ...c, km: parseKm(c.km) })) } : { ...e, km: parseKm(e.km) }));
    const usedCars = addedCars.filter((c) => duties.some((e) => e.cars?.some((x) => x.carId === c.id)));
    const wrong = duties.flatMap((e) => e.cars?.map((c) => ({ dutyId: e.dutyId, ...c })) ?? [e]).find((x) => Number.isNaN(x.km));
    if (wrong) {
      const name = [live().duties.find((d) => d.id === wrong.dutyId), live().cars.find((c) => c.id === wrong.carId)].filter(Boolean).map((x) => x.name).join(' ');
      fill(error, `${name} 계기는 0~${KM_MAX.toLocaleString('ko-KR')} 사이 숫자로, 소수는 첫째 자리까지 적어 주세요.`);
      root.querySelector(`[data-km="${CSS.escape(kmKey(wrong.dutyId, wrong.carId))}"]`).focus();
      return;
    }
    fill(error, onSave({ duties, note: note.value }, used, usedCars, selectedCarIds) ?? null);
  };

  draw();
  sheetFrame(root, formatDate(date, { year: true }), onClose,
    h('div', { class: 'editor' }, h('div', null, heading, chosen, choices, newDuty.el,
    h('p', { class: 'small muted' }, future ? '예정은 횟수에 들어가지 않습니다. 근무한 뒤 "섰음"을 누르면 셉니다.' : '차를 고르면 계기를 차마다 적습니다. 계기에는 그 근무 때 달린 거리를 적고, 운전하지 않았으면 비워 두세요. 밤을 넘긴 근무는 시작한 날에 한 번만 적으세요.')),
    h('div', { class: 'editor__note' }, h('div', { class: 'field' }, h('label', { for: 'day-note' }, '일기'), note, h('p', { class: 'small muted' }, SECURITY_NOTE)),
      error,
      h('div', { class: 'sheet__actions' }, button('저장', save, { kind: 'primary', 'data-testid': 'save-day' }), button('닫기', onClose)))));
  return { isDirty: () => JSON.stringify(draft()) !== before || note.value !== day.note || !newDuty.isEmpty() || openCarText().length > 0 };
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
    h('p', null, '예정으로 적어 둔 근무입니다. 실제로 섰는지 골라 주세요. "안 섰음"을 누르면 예정이 지워집니다. 차와 계기는 확인한 뒤 달력에서 그 날짜를 고쳐 적으세요.'),
    h('ul', { class: 'entries' }, items.map(({ date, duty, planned }) => h('li', { class: 'entry', 'data-confirm': `${date} ${duty.name}` },
      h('div', { class: 'entry__main' }, dutyMark(duty, { planned: true }),
        h('span', { class: 'entry__name' }, duty.name, h('small', null, `${formatDate(date)}${planned > 1 ? ` · ${planned}회 남음` : ''}`))),
      h('div', { class: 'entry__plan' },
        button('안 섰음', () => onResolve(date, duty.id, false), { small: true, 'aria-label': `${formatDate(date)} ${duty.name} 안 섰음` }),
        button('섰음', () => onResolve(date, duty.id, true), { small: true, kind: 'primary', 'aria-label': `${formatDate(date)} ${duty.name} 섰음` }))))),
    h('div', { class: 'sheet__actions' }, button('모두 섰음', onAll, { kind: 'primary', 'data-testid': 'confirm-all' }), button('닫기', onClose)));
}
