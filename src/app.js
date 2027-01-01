// 컨트롤러. 모든 변경은 commit()을 지난다: 최신 기록을 다시 읽고, 그 위에 적용하고, 저장에 성공한 뒤에만 화면을 바꾼다.
import { seoulToday, compareDates } from './domain/dates.js';
import { createEmptyState, validateDuty, validateCar, validateService, renewMarks, STORAGE_KEY } from './domain/model.js';
import { dayOf, setDay, fillDays, pendingEntries, resolvePlanned, resolveAll, nextPlanned, upsertDuty, moveDuty, removeDuty, upsertCar, removeCar, addKm, entryKm, computeTotals } from './domain/records.js';
import { loadState, saveState, serializeBackup, parseBackup } from './storage.js';
import { isIPad, isRoomy } from './device.js';
import { APP_VERSION } from './version.js';
import { h, fill, button, dutyMark } from './ui/dom.js';
import { renderCalendar, fitDays } from './ui/calendar.js';
import { renderDayEditor, renderDutyPick, renderConfirm } from './ui/editor.js';
import { renderStats } from './ui/stats.js';
import { renderSettings, renderDutyForm, renderCarForm, renderServiceForm, renderRestoreConfirm, filePick, offlineNote } from './ui/settings.js';

const $ = (id) => document.getElementById(id);
const main = $('main');
const sheet = $('sheet');
const tabs = $('tabs');

// localStorage에 접근하는 것 자체가 막힐 수 있어 부를 때마다 꺼낸다
const storage = {
  getItem: (k) => window.localStorage.getItem(k),
  setItem: (k, v) => window.localStorage.setItem(k, v),
};
const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const ipad = isIPad(window.navigator);

let state = null;
/** 마지막으로 읽거나 쓴 저장 원문 */
let lastRaw = null;
let today = seoulToday();
let selected = today;
let month = today.slice(0, 7);
let mode = 'month';
let view = 'calendar';
/** 여러 날 채우기: { duty, isNew, dates: Map<날짜, 고를 때 예정이었는지> } */
let filling = null;
/** 넓은 배치(iPad 등). updateLayout()만 바꾼다. */
let roomy = false;
let sheetHandle = null;
let offline = 'pending';
let persistAsked = false;

/* ---------- 저장 ---------- */

/** 저장소가 마지막으로 본 것과 다르면 다시 읽는다. 읽을 수 없으면 이유를 돌려준다. 적던 내용이 있으면 닫을 때까지 복구 화면으로 넘어가지 않는다. */
function sync() {
  const r = loadState(storage);
  if (r.kind === 'unavailable') return r.error;
  if (r.kind === 'corrupt' || r.kind === 'future') {
    if (!sheet.open && !filling) renderRecovery(r);
    return r.error;
  }
  if (!state || r.raw !== lastRaw) { state = r.state; lastRaw = r.raw; }
  return null;
}

/** @param {(s: any) => any} build 최신 상태를 받아 새 상태를 만든다. 저장하면 안 되면 Error를 던진다. @returns {string|null} 오류 */
function commit(build, message) {
  const failed = sync();
  if (failed) return failed;
  let next;
  try { next = build(state); } catch (e) { render(); return e.message; }
  return write(next, lastRaw, message);
}

function write(next, expectedRaw, message) {
  const r = saveState(storage, next, expectedRaw);
  if (!r.ok) return r.error;
  state = next;
  lastRaw = r.raw;
  if (!persistAsked) { persistAsked = true; navigator.storage?.persist?.().catch(() => {}); }
  render();
  if (message) toast(message);
  return null;
}

/** 화면에 보이던 이름. 목록 순서나 색이 바뀐 것은 같은 것으로 본다. */
const namesOf = (list, ids) => ids.map((id) => list.find((x) => x.id === id)?.name);
const planOf = ({ date, duty, planned }) => [date, duty.id, duty.name, planned];

/** 편집을 시작할 때의 내용과 지금 저장된 내용이 다르면 멈춘다. */
function mustMatch(before, now, what) {
  if (JSON.stringify(before) !== JSON.stringify(now)) throw new Error(`다른 창에서 ${what} 바뀌어 저장하지 않았습니다. 닫고 다시 열어 확인해 주세요. 적던 글은 닫기 전에 복사해 두세요.`);
}

window.addEventListener('storage', (e) => {
  if (e.key !== null && e.key !== STORAGE_KEY) return;
  if (sync()) return;
  render();
  toast('다른 창에서 바뀐 기록을 불러왔습니다.');
});

function toast(message, error = false) {
  const el = h('p', { class: `toast${error ? ' toast--error' : ''}`, role: error ? 'alert' : null }, message);
  fill($('toast'), el);
  setTimeout(() => el.remove(), error ? 7000 : 3200);
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name, class: 'sr-only' });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

/* ---------- 시트 ---------- */

function openSheet(renderFn) {
  sheetHandle = renderFn(sheet) ?? null;
  // 내용을 먼저 그린 뒤 연다. iOS Safari는 거꾸로 하면 흰 화면만 보일 때가 있다(출타 장부에서 확인).
  if (!sheet.open) sheet.showModal();
  sheet.querySelector('.sheet__body').scrollTop = 0;
  sheet.querySelector('#sheet-title').focus({ preventScroll: true });
}

function closeSheet() {
  sheetHandle = null;
  if (sheet.open) sheet.close();
  sheet.replaceChildren();
}

/** 사용자가 닫을 때: 저장하지 않은 내용이 있으면 묻는다 */
function dismiss() {
  if (sheetHandle?.isDirty() && !window.confirm('저장하지 않은 내용을 버리고 닫을까요?')) return;
  closeSheet();
  if (state) sync(); // 적는 동안 미뤄 둔 복구 화면이 있으면 연다
}
sheet.addEventListener('cancel', (e) => { e.preventDefault(); dismiss(); });

/** 저장에 성공하면 시트를 닫는다. 실패하면 오류를 돌려줘 시트에 보여 준다. */
function commitAndClose(build, message) {
  const error = commit(build, message);
  if (!error) closeSheet();
  return error;
}

// 키보드가 올라오면 시트를 실제 보이는 화면에 맞춘다(iOS)
function fitSheet() {
  const vv = window.visualViewport;
  document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
  document.documentElement.style.setProperty('--vvt', `${Math.max(0, Math.round(vv.offsetTop))}px`);
}
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    fitSheet();
    const el = document.activeElement;
    if (el?.closest('.sheet__body') && el.matches('input, textarea')) el.scrollIntoView({ block: 'nearest' });
  });
  window.visualViewport.addEventListener('scroll', fitSheet);
  fitSheet();
}

/* ---------- 동작 ---------- */

function editDay(date) {
  refreshToday();
  const before = dayOf(state, date);
  const { cars, duties } = state;
  openSheet((root) => renderDayEditor(root, { state, date, today, onClose: dismiss,
    onSave: (day, added, addedCars, selectedCarIds) => commitAndClose((s) => {
      mustMatch(before, dayOf(s, date), '이 날의 기록이');
      const dutyIds = [...before.duties, ...day.duties].map((e) => e.dutyId);
      mustMatch(namesOf(duties, dutyIds), namesOf(s.duties, dutyIds), '이 날 근무의 이름이');
      const carIds = [...selectedCarIds];
      mustMatch(namesOf(cars, carIds), namesOf(s.cars, carIds), '고른 차가');
      const next = { ...s, duties: [...s.duties, ...added], cars: [...s.cars] };
      for (const car of addedCars) {
        const error = validateCar(next, car);
        if (error) throw new Error(`다른 창에서 차 목록이 바뀌어 저장하지 않았습니다. ${error}`);
        next.cars.push(car);
      }
      return setDay(next, date, day, today);
    }, '저장했습니다.') }));
}

function openConfirm() {
  refreshToday();
  const items = pendingEntries(state, today);
  if (!items.length) { closeSheet(); toast('예정 근무를 모두 확인했습니다.'); return; }
  const apply = (build) => {
    const error = commit(build);
    if (error) { closeSheet(); sync(); render(); toast(error, true); } else openConfirm();
  };
  openSheet((root) => renderConfirm(root, { items, onClose: dismiss,
    onResolve: (date, id, worked) => apply((s) => {
      const find = (list) => list.filter((p) => p.date === date && p.duty.id === id).map(planOf);
      mustMatch(find(items), find(pendingEntries(s, today)), '이 예정이');
      return resolvePlanned(s, date, id, worked, today);
    }),
    onAll: () => apply((s) => { mustMatch(items.map(planOf), pendingEntries(s, today).map(planOf), '예정 근무가'); return resolveAll(s, today); }) }));
}

function startFill() {
  openSheet((root) => renderDutyPick(root, { state, onClose: dismiss, onPick: (duty, isNew) => {
    filling = { duty, isNew, dates: new Map() };
    mode = 'month';
    closeSheet();
    render();
    $('app-scroll').scrollTo(0, 0);
  } }));
}

function stopFill() {
  filling = null;
  sync();
  render();
}

/** 채우기는 최신 기록 위에 더하기만 하므로 다른 창이 바꾼 내용과 부딪치지 않는다. */
function saveFill() {
  const { duty, isNew, dates } = filling;
  let result;
  const error = commit((s) => {
    result = fillDays(s, duty, dates, today, { isNew });
    return result.state;
  });
  if (error) { toast(error, true); return; }
  stopFill();
  toast(`${duty.name}: ${result.added}일에 넣었습니다.${result.skipped ? ` 이미 있던 ${result.skipped}일은 그대로 두었습니다.` : ''}`);
}

function editDuty(duty) {
  const current = (s) => s.duties.find((d) => d.id === duty.id);
  openSheet((root) => renderDutyForm(root, { state, duty, onClose: dismiss,
    onSave: (next) => commitAndClose((s) => {
      if (duty) mustMatch(duty, current(s), '이 근무가');
      const error = validateDuty(s, next);
      if (error) throw new Error(error);
      return upsertDuty(s, next);
    }, '저장했습니다.'),
    onDelete: () => commitAndClose((s) => { mustMatch(duty, current(s), '이 근무가'); return removeDuty(s, duty.id); }, `${duty.name} 근무를 지웠습니다.`) }));
}

function editCar(car) {
  openSheet((root) => renderCarForm(root, { state, car, onClose: dismiss,
    onSave: (next) => commitAndClose((s) => {
      if (car) mustMatch(car, s.cars.find((c) => c.id === car.id), '이 차가');
      const error = validateCar(s, next);
      if (error) throw new Error(error);
      return upsertCar(s, next);
    }, '저장했습니다.'),
    onDelete: () => commitAndClose((s) => { mustMatch(car, s.cars.find((c) => c.id === car.id), '이 차가'); return removeCar(s, car.id); }, `${car.name} 차를 지웠습니다.`) }));
}

function moveInList(id, delta) {
  const error = commit((s) => moveDuty(s, id, delta));
  if (error) { toast(error, true); return; }
  const name = state.duties.find((d) => d.id === id)?.name;
  const buttons = [...main.querySelectorAll('[data-manage]')].find((li) => li.dataset.manage === name)?.querySelectorAll('.icon-btn') ?? [];
  const wanted = buttons[delta < 0 ? 0 : 1];
  (wanted?.disabled ? buttons[delta < 0 ? 1 : 0] : wanted)?.focus();
}

function editService() {
  const before = state.service;
  openSheet((root) => renderServiceForm(root, { service: before, onClose: dismiss,
    onSave: (service) => {
      const error = validateService(service);
      return error ?? commitAndClose((s) => { mustMatch(before, s.service, '복무 기간이'); return { ...s, service }; }, '저장했습니다.');
    } }));
}

/** 다른 창이 방금 저장한 내용까지 담는다. 저장된 기록이 없어졌거나 읽을 수 없으면 화면에 있던 기록을 내보낸다. */
function backup() {
  const r = loadState(storage);
  download(`근무일기-백업-${today}.json`, serializeBackup(r.kind === 'ok' ? r.state : state));
}

function summary(s) {
  const days = Object.values(s.days);
  const sum = (key) => days.reduce((n, d) => n + d.duties.reduce((m, e) => m + e[key], 0), 0);
  return { done: sum('done'), planned: sum('planned'), km: days.flatMap((d) => d.duties).reduce((n, e) => addKm(n, entryKm(e)), null), notes: days.filter((d) => d.note).length, duties: s.duties.length, cars: s.cars.length, driven: days.some((d) => d.duties.some((e) => e.cars)) };
}

let lastImport = 0;

/** file이 null이면 파일을 고르기 시작했다는 뜻이다. 앞서 고른 파일은 늦게 읽혀도 쓰지 않는다. recovery: 읽지 못한 기록의 원문 */
async function importFile(file, recovery = null) {
  lastImport += 1;
  if (!file) return;
  const turn = lastImport;
  const text = await file.text().catch(() => null);
  if (turn !== lastImport) return;
  if (text === null) { toast('파일을 읽지 못했습니다. 다시 골라 주세요.', true); return; }
  if (sheet.open || filling) { toast('적고 있는 화면을 닫은 뒤 백업 파일을 다시 골라 주세요.', true); return; }
  const parsed = parseBackup(text);
  if (!parsed.ok) { toast(parsed.error, true); return; }
  if (recovery === null) { const failed = sync(); if (failed) { toast(failed, true); return; } }
  const base = recovery ?? lastRaw;
  openSheet((root) => renderRestoreConfirm(root, {
    current: recovery === null ? summary(state) : null, incoming: summary(parsed.state), exportedAt: parsed.exportedAt, onClose: dismiss,
    onBackup: () => (recovery === null ? backup() : downloadRaw(recovery)),
    // 확인 화면을 연 뒤 다른 창이 기록을 바꿨으면 saveState가 거부한다
    onRestore: () => {
      const error = write(parsed.state, base, '백업에서 복원했습니다.');
      if (!error) closeSheet();
      return error;
    },
  }));
}

/* ---------- 화면 ---------- */

const scrollTop = () => $('app-scroll').scrollTo(0, 0);
const refocus = (selector) => main.querySelector(selector)?.focus({ preventScroll: true });

function setView(next) {
  view = next;
  render();
  scrollTop();
  main.focus({ preventScroll: true });
}

function showMonth(next) {
  if (next < '0001-01' || next > '9999-12') return;
  const shift = document.activeElement?.dataset?.shift;
  month = next;
  if (!selected.startsWith(month)) selected = month === today.slice(0, 7) ? today : `${month}-01`;
  render();
  if (shift) refocus(`[data-shift="${shift}"]`);
}

function pickDate(date) {
  refreshToday(); // 자정 직후 누른 날짜를 어제 기준으로 판단하지 않는다
  if (filling) {
    if (!filling.dates.delete(date)) filling.dates.set(date, date > today);
  } else {
    selected = date;
    month = date.slice(0, 7);
  }
  render();
  refocus(`[data-date="${date}"]`);
}

function renderFillBar() {
  const bar = $('fillbar');
  bar.hidden = !filling;
  tabs.hidden = Boolean(filling);
  if (!filling) { bar.replaceChildren(); return; }
  const { duty, dates } = filling;
  fill(bar,
    h('p', { class: 'fillbar__text', 'aria-live': 'polite' }, dutyMark(duty), h('span', null, dates.size ? `${dates.size}일 골랐습니다` : `${duty.name} 넣을 날짜를 누르세요`)),
    button('취소', () => { if (!dates.size || window.confirm('고른 날짜를 버릴까요?')) stopFill(); }, { small: true }),
    button('저장', saveFill, { small: true, kind: 'primary', disabled: !dates.size, 'data-testid': 'save-fill' }));
}

function render() {
  if (!state) return;
  const totals = computeTotals(state, today);
  const { end } = state.service;
  $('topbar-note').textContent = end && today <= end ? (end === today ? '전역 D-DAY' : `전역 D-${compareDates(end, today)}`) : '작근단 수송대대';
  for (const t of tabs.children) {
    if (t.dataset.view === view) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  }
  main.dataset.view = view;
  main.classList.toggle('view--wide', view === 'calendar' && mode === 'year');
  renderFillBar();
  if (view === 'calendar') {
    renderCalendar(main, { state, today, month, selected, mode, totals, standalone, ipad, roomy, picked: filling?.dates ?? null,
      next: nextPlanned(state, today), unconfirmed: pendingEntries(state, today).reduce((n, p) => n + p.planned, 0),
      firstRun: !state.duties.length && !Object.keys(state.days).length && !state.service.start && !end,
      onDate: pickDate, onMonth: showMonth, onEdit: editDay, onConfirm: openConfirm, onFill: startFill,
      onMode: (m) => { mode = m; render(); refocus(`[data-mode="${m}"]`); },
      onOpenMonth: (m) => { mode = 'month'; showMonth(m); scrollTop(); refocus('[data-mode="month"]'); } });
    fitDays(main);
  } else if (view === 'stats') {
    renderStats(main, { totals, roomy, onConfirm: openConfirm, onService: editService, hasService: Boolean(state.service.start && end) });
  } else {
    renderSettings(main, { state, version: APP_VERSION, offline, standalone, ipad, onDuty: editDuty, onCar: editCar, onMove: moveInList,
      onRenewMarks: () => { const error = commit(renewMarks, '달력 표시를 바꿨습니다.'); if (error) toast(error, true); }, onService: editService, onExport: backup, onImport: (f) => importFile(f) });
  }
}

/** 창 크기에 맞는 배치로 바꾼다. 넓으면 화면 전환 단추를 머리말로 올려 달력이 높이를 다 쓰게 한다. */
function updateLayout() {
  const { clientWidth, clientHeight } = document.documentElement;
  const next = isRoomy(ipad, clientWidth, clientHeight);
  if (next === roomy) return;
  roomy = next;
  // 좁은 배치에서는 일기 카드의 초점과 연간 보기의 상세 칸이 사라진다.
  const open = [...main.querySelectorAll('details')].map((d) => d.open);
  const focused = document.activeElement;
  const returnToCalendar = !roomy && focused?.matches(mode === 'year' ? '.day-detail *' : '.day-card');
  const focusRoot = focused?.closest('#fillbar') ?? main;
  const focusables = () => [...focusRoot.querySelectorAll('button, summary')];
  const at = focusables().indexOf(focused);
  document.documentElement.classList.toggle('roomy', roomy);
  if (roomy) $('topbar-note').before(tabs);
  else sheet.before(tabs);
  render();
  main.querySelectorAll('details').forEach((d, i) => { d.open = open[i] ?? d.open; });
  if (returnToCalendar) {
    main.querySelector(mode === 'year' ? `[data-month="${month}"]` : `[data-date="${selected}"]`)?.focus();
    return;
  }
  (at < 0 ? focused : focusables()[at])?.focus({ preventScroll: true });
}
window.addEventListener('resize', updateLayout);
new ResizeObserver(() => fitDays(main)).observe(main);

const downloadRaw = (raw) => download(`근무일기-원문-${today}.txt`, raw);

/** 저장된 기록을 읽을 수 없을 때. 자동으로 지우거나 덮어쓰지 않는다. */
function renderRecovery({ kind, raw, error }) {
  state = null;
  filling = null;
  delete main.dataset.view;
  main.classList.remove('view--wide');
  renderFillBar();
  tabs.hidden = true;
  closeSheet();
  const restart = button('비우고 새로 시작', () => { const failed = write(createEmptyState(), raw, '새로 시작했습니다.'); if (failed) toast(failed, true); }, { kind: 'danger', disabled: true });
  fill(main,
    h('h1', { class: 'view-title' }, '기록을 열 수 없습니다'),
    h('p', { class: 'form-error', role: 'alert' }, error),
    h('p', null, '저장된 기록은 지우지 않고 그대로 두었습니다. 먼저 원문을 받아 두세요.'),
    h('div', { class: 'btn-row' }, button('기록 원문 받기', () => downloadRaw(raw), { kind: 'primary' }),
      kind === 'corrupt' ? filePick('백업에서 복원', (f) => importFile(f, raw)) : null),
    kind === 'corrupt' ? [
      h('label', { class: 'check' }, h('input', { type: 'checkbox', onChange: (e) => { restart.disabled = !e.target.checked; } }), h('span', null, '원문을 받아 두었고, 이 기기의 기록을 비우는 데 동의합니다.')),
      restart] : null);
}

function refreshToday() {
  if (document.visibilityState !== 'visible' || !state) return;
  const now = seoulToday();
  if (now === today) return;
  if (selected === today && !sheet.open && !filling) { selected = now; month = now.slice(0, 7); }
  today = now;
  render();
}
document.addEventListener('visibilitychange', refreshToday);
window.addEventListener('focus', refreshToday);
setInterval(refreshToday, 60_000);

tabs.addEventListener('click', (e) => {
  const next = e.target.closest('[data-view]')?.dataset.view;
  if (next) setView(next);
});

/* ---------- 오프라인과 업데이트 ---------- */

function setOffline(kind) {
  offline = kind;
  main.querySelector('[data-testid="offline"]')?.replaceWith(offlineNote(kind));
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) { setOffline('unsupported'); return; }
  const sw = navigator.serviceWorker;
  let applying = false;
  const offer = (worker) => {
    fill($('update-banner'), h('span', null, '새 버전이 있습니다.'), button('새로고침해 적용', () => {
      if (sheetHandle?.isDirty() || filling?.dates.size) { toast('적고 있는 내용을 먼저 저장해 주세요.', true); return; }
      applying = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
    }, { small: true, 'data-testid': 'apply-update' }));
    $('update-banner').hidden = false;
  };
  sw.addEventListener('controllerchange', () => { if (applying) location.reload(); });
  sw.ready.then(() => setOffline('ready'));
  sw.register('./sw.js').then((reg) => {
    if (reg.waiting && sw.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) offer(w); });
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => setOffline('failed'));
}

function boot() {
  const r = loadState(storage);
  if (r.kind === 'ok' || r.kind === 'empty') {
    state = r.state;
    lastRaw = r.raw;
    render();
  } else if (r.kind === 'unavailable') {
    tabs.hidden = true;
    fill(main, h('h1', { class: 'view-title' }, '기록을 저장할 수 없습니다'), h('p', { class: 'form-error', role: 'alert' }, r.error), button('다시 시도', () => location.reload(), { kind: 'primary' }));
  } else renderRecovery(r);
  registerServiceWorker();
}

updateLayout();
boot();
