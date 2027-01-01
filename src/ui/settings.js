import { h, fill, button, dutyMark, formatDate, formatKm, sheetFrame } from './dom.js';
import { COLOR_COUNT, NAME_MAX, MARK_MAX, cleanName, defaultMark, oldMarkDuties, makeDuty, makeCar } from '../domain/model.js';
import { hasRecords, hasCarRecords } from '../domain/records.js';

const COLOR_NAMES = ['모래', '청록', '보라', '회색', '산호', '파랑', '초록', '분홍', '흰색'];

const OFFLINE = {
  ready: '인터넷이 없어도 열 수 있습니다.',
  pending: '인터넷 없이 열 수 있게 준비하고 있습니다.',
  failed: '인터넷 없이 여는 준비를 하지 못했습니다. 인터넷에 연결된 상태에서 다시 열어 주세요.',
  unsupported: '이 주소나 브라우저에서는 인터넷 없이 열 수 없습니다.',
};
export const offlineNote = (kind) => h('p', { class: 'small', 'data-testid': 'offline', 'data-kind': kind }, OFFLINE[kind]);

export function renderSettings(root, { state, version, offline, standalone, ipad, onDuty, onCar, onMove, onRenewMarks, onService, onExport, onImport }) {
  const { start, end } = state.service;
  const old = oldMarkDuties(state);
  fill(root,
    h('h1', { class: 'view-title' }, '설정'),
    h('section', null,
      h('h2', { class: 'section-title' }, '근무 종류'),
      state.duties.length ? h('ul', { class: 'manage' }, state.duties.map((d, i) => h('li', { class: d.hidden ? 'is-hidden' : null, 'data-manage': d.name },
        dutyMark(d), h('span', { class: 'manage__name' }, d.name, d.hidden ? h('small', null, '숨김') : null),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${d.name} 위로`, disabled: i === 0, onClick: () => onMove(d.id, -1) }, '↑'),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${d.name} 아래로`, disabled: i === state.duties.length - 1, onClick: () => onMove(d.id, 1) }, '↓'),
        button('고치기', () => onDuty(d), { small: true, 'aria-label': `${d.name} 고치기` })))) : h('p', { class: 'empty' }, '아직 없습니다. 부르는 이름 그대로 추가하세요.'),
      old.length ? h('div', { class: 'renew', 'data-testid': 'renew' },
        h('p', { class: 'small' }, `달력 표시를 단어 첫 글자로 바꿀 수 있습니다: ${old.map((d) => `${d.name}(${d.mark} → ${defaultMark(d.name)})`).join(', ')}`),
        button('첫 글자로 바꾸기', onRenewMarks, { small: true, 'data-testid': 'renew-marks' })) : null,
      button('근무 추가', () => onDuty(null), { 'data-testid': 'new-duty-form' })),
    h('section', null,
      h('h2', { class: 'section-title' }, '차'),
      state.cars.length ? h('ul', { class: 'manage' }, state.cars.map((c) => h('li', { 'data-car-manage': c.name },
        h('span', { class: 'manage__name' }, c.name, c.hidden ? h('small', null, '숨김') : null),
        button('고치기', () => onCar(c), { small: true, 'aria-label': `${c.name} 고치기` })))) : h('p', { class: 'small' }, '선 근무를 적을 때 차 번호를 적으면 여기에 모입니다.'),
      button('차 추가', () => onCar(null), { 'data-testid': 'new-car-form' })),
    h('section', null,
      h('h2', { class: 'section-title' }, '복무 기간'),
      h('p', null, start || end ? `입대 ${start ? formatDate(start, { year: true }) : '안 적음'} · 전역 ${end ? formatDate(end, { year: true }) : '안 적음'}` : '입대일과 전역일을 넣으면 달력의 다이얼 눈금이 복무가 지난 만큼 켜지고, 전역한 뒤 복무 결산을 볼 수 있습니다.'),
      button(start || end ? '고치기' : '입대일·전역일 넣기', onService, { 'data-testid': 'service' })),
    h('section', null,
      h('h2', { class: 'section-title' }, '백업'),
      h('p', { class: 'small' }, `기록은 이 기기의 이 앱에만 있습니다. ${ipad ? '아이폰의 기록과 저절로 맞춰지지 않습니다. 기기를' : '휴대폰을'} 바꾸거나 브라우저 데이터를 지우면 사라지니 가끔 백업 파일을 받아 두세요.`),
      h('div', { class: 'btn-row' }, button('백업 파일 받기', onExport, { kind: 'primary', 'data-testid': 'export' }), filePick('백업에서 복원', onImport)),
      h('details', { class: 'transfer' },
        h('summary', null, standalone ? 'Safari에 적은 기록 가져오기' : '홈 화면 앱으로 기록 옮기기'),
        h('p', null, `${ipad ? '아이패드' : '아이폰'}에서는 Safari와 홈 화면 앱의 기록이 따로 저장되고 서로 맞춰지지 않습니다. 한 곳에서만 쓰세요.`),
        h('ol', { class: 'rules' },
          h('li', null, '기록이 있는 Safari에서 근무 일기를 열고 설정의 "백업 파일 받기"를 눌러 파일 앱에 저장합니다.'),
          h('li', null, '홈 화면의 근무 일기 아이콘으로 앱을 열고 설정의 "백업에서 복원"에서 그 파일을 고릅니다.'),
          h('li', null, '총횟수가 같은지 확인한 뒤 홈 화면 앱만 씁니다.')))),
    h('section', null,
      h('h2', { class: 'section-title' }, '앱 정보'),
      standalone ? null : h('p', { class: 'small' }, ipad ? '홈 화면에 추가: Safari의 공유 단추에서 "홈 화면에 추가"를 누르세요.' : '홈 화면에 추가: 아이폰은 Safari의 공유 단추에서 "홈 화면에 추가", 안드로이드는 Chrome 메뉴에서 "앱 설치"를 누르세요.'),
      offlineNote(offline),
      h('p', { class: 'small muted' }, `근무 일기 ${version}`)));
}

export function filePick(label, onFile) {
  const input = h('input', { type: 'file', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true', accept: 'application/json,.json', 'data-testid': 'import-file',
    onChange: () => { const [file] = input.files; input.value = ''; if (file) onFile(file); } });
  return [button(label, () => input.click()), input];
}

export function renderDutyForm(root, { state, duty, onSave, onDelete, onClose }) {
  const base = duty ?? makeDuty(state, '');
  const name = h('input', { type: 'text', id: 'duty-name', maxlength: NAME_MAX * 2, autocomplete: 'off', value: base.name });
  const mark = h('input', { type: 'text', id: 'duty-mark', maxlength: MARK_MAX * 2, autocomplete: 'off', value: base.mark });
  // 지금 규칙과 같은 표시만 이름을 따라간다. 예전 규칙의 표시나 직접 고친 표시는 저절로 바꾸지 않는다.
  let follow = !duty || base.mark === defaultMark(base.name);
  const hidden = h('input', { type: 'checkbox', checked: base.hidden });
  const error = h('p', { class: 'form-error', role: 'alert' });
  let color = base.color;
  const sample = h('span', { class: 'sample' });
  const twinNote = h('p', { class: 'small muted', role: 'status', 'data-testid': 'mark-twin' });
  const value = () => ({ ...base, name: cleanName(name.value), mark: cleanName(mark.value), color, hidden: hidden.checked });
  const draw = () => {
    fill(sample, '달력 표시', dutyMark({ ...value(), mark: mark.value || '?' }));
    const twin = state.duties.find((d) => d.id !== base.id && d.mark === cleanName(mark.value));
    fill(twinNote, twin ? `'${twin.name}' 근무도 '${twin.mark}'로 표시됩니다. 헷갈리면 다른 글자로 바꿔 주세요.` : null);
  };
  name.addEventListener('input', () => { fill(error); if (follow) mark.value = defaultMark(name.value); draw(); });
  mark.addEventListener('input', () => { follow = false; draw(); });
  draw();
  const before = JSON.stringify(value());
  const locked = duty && hasRecords(state, duty.id);
  sheetFrame(root, duty ? '근무 고치기' : '근무 추가', onClose,
    h('div', { class: 'field' }, h('label', { for: 'duty-name' }, '근무 이름'), name),
    h('div', { class: 'field' }, h('label', { for: 'duty-mark' }, `짧은 표시 (1~${MARK_MAX}자)`), mark, sample, twinNote),
    h('fieldset', { class: 'colors' }, h('legend', null, '색'),
      Array.from({ length: COLOR_COUNT }, (_, i) => h('label', { class: `color c${i}` },
        h('input', { type: 'radio', name: 'color', 'aria-label': COLOR_NAMES[i], checked: i === color, onChange: () => { color = i; draw(); } }), h('span', null)))),
    duty ? h('label', { class: 'check' }, hidden, h('span', null, '새로 적을 때 숨기기', h('small', null, '지난 기록과 횟수는 그대로 남습니다.'))) : null,
    error,
    h('div', { class: 'sheet__actions' }, button('저장', () => fill(error, onSave(value()) ?? null), { kind: 'primary', 'data-testid': 'save-duty' }), button('닫기', onClose)),
    duty ? h('div', { class: 'sheet__extra' }, locked
      ? h('p', { class: 'small muted' }, '기록이 있는 근무는 지울 수 없습니다. 쓰지 않으려면 숨기세요.')
      : button('이 근무 지우기', () => fill(error, onDelete() ?? null), { kind: 'danger' })) : null);
  return { isDirty: () => JSON.stringify(value()) !== before };
}

export function renderCarForm(root, { state, car, onSave, onDelete, onClose }) {
  const base = car ?? makeCar('');
  const name = h('input', { type: 'text', id: 'car-name', maxlength: NAME_MAX * 2, autocomplete: 'off', value: base.name, onInput: () => fill(error) });
  const hidden = h('input', { type: 'checkbox', checked: base.hidden });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const value = () => ({ ...base, name: cleanName(name.value), hidden: hidden.checked });
  const before = JSON.stringify(value());
  sheetFrame(root, car ? '차 고치기' : '차 추가', onClose,
    h('div', { class: 'field' }, h('label', { for: 'car-name' }, '차 번호'), name, car ? h('p', { class: 'small muted' }, '번호를 고치면 지난 기록에도 새 번호로 나옵니다. 다른 차라면 새로 추가하세요.') : null),
    car ? h('label', { class: 'check' }, hidden, h('span', null, '새로 적을 때 숨기기', h('small', null, '지난 기록과 거리는 그대로 남습니다.'))) : null,
    error,
    h('div', { class: 'sheet__actions' }, button('저장', () => fill(error, onSave(value()) ?? null), { kind: 'primary', 'data-testid': 'save-car' }), button('닫기', onClose)),
    car ? h('div', { class: 'sheet__extra' }, hasCarRecords(state, car.id)
      ? h('p', { class: 'small muted' }, '기록이 있는 차는 지울 수 없습니다. 쓰지 않으려면 숨기세요.')
      : button('이 차 지우기', () => fill(error, onDelete() ?? null), { kind: 'danger' })) : null);
  return { isDirty: () => JSON.stringify(value()) !== before };
}

export function renderServiceForm(root, { service, onSave, onClose }) {
  const start = h('input', { type: 'date', id: 'svc-start', value: service.start ?? '' });
  const end = h('input', { type: 'date', id: 'svc-end', value: service.end ?? '' });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const value = () => ({ start: start.value || null, end: end.value || null });
  sheetFrame(root, '복무 기간', onClose,
    h('div', { class: 'field' }, h('label', { for: 'svc-start' }, '입대일'), start),
    h('div', { class: 'field' }, h('label', { for: 'svc-end' }, '전역일'), end),
    h('p', { class: 'small muted' }, '전역일이 지나면 이 기간에 선 근무만 세어 결산합니다. 전역일이 바뀌면 여기서 고치세요.'),
    error,
    h('div', { class: 'sheet__actions' }, button('저장', () => fill(error, onSave(value()) ?? null), { kind: 'primary', 'data-testid': 'save-service' }), button('닫기', onClose)));
  return { isDirty: () => JSON.stringify(value()) !== JSON.stringify(service) };
}

/** current가 null이면 지금 기록을 읽을 수 없는 상태(복구 화면) */
export function renderRestoreConfirm(root, { current, incoming, exportedAt, onBackup, onRestore, onClose }) {
  const error = h('p', { class: 'form-error', role: 'alert' });
  const line = (label, get) => h('tr', null, h('th', { scope: 'row' }, label), h('td', null, current ? get(current) : '읽을 수 없음'), h('td', null, get(incoming)));
  sheetFrame(root, '백업에서 복원', onClose,
    h('p', null, '지금 기록을 지우고 백업 파일의 내용으로 바꿉니다. 두 기록은 합쳐지지 않습니다.'),
    exportedAt ? h('p', { class: 'small muted' }, `백업한 때: ${new Date(exportedAt).toLocaleString('ko-KR')}`) : null,
    h('table', { class: 'compare' }, h('thead', null, h('tr', null, h('td', null), h('th', { scope: 'col' }, '지금'), h('th', { scope: 'col' }, '백업'))),
      h('tbody', null, line('선 근무', (s) => `${s.done}회`), line('예정', (s) => `${s.planned}회`), line('총 계기', (s) => (s.km === null ? '—' : formatKm(s.km))), line('일기', (s) => `${s.notes}일`), line('근무 종류', (s) => `${s.duties}개`), line('차', (s) => `${s.cars}대`))),
    current && current.km !== null && incoming.km === null ? h('p', { class: 'notice' }, '이 백업에는 계기가 없습니다. 복원하면 지금 적은 계기가 사라집니다.') : null,
    (current?.cars && !incoming.cars) || (current?.driven && !incoming.driven) ? h('p', { class: 'notice' }, '이 백업에는 근무에 쓴 차가 없습니다. 복원하면 지금 적은 차가 사라집니다.') : null,
    h('div', { class: 'btn-row' }, button(current ? '지금 기록 먼저 백업' : '지금 기록 원문 받기', onBackup)),
    error,
    h('div', { class: 'sheet__actions' }, button('백업으로 바꾸기', () => fill(error, onRestore() ?? null), { kind: 'danger', 'data-testid': 'restore' }), button('닫기', onClose)));
}
