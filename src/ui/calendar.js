import { h, fill, button, dutyMark, formatDate, formatMonth, formatKm, weekdayName, SECURITY_NOTE } from './dom.js';
import { monthGrid, weekday, shiftMonth, compareDates, serviceProgress } from '../domain/dates.js';
import { dayOf } from '../domain/records.js';
import { yearSection } from './year.js';

const MARKS_MAX = 2;

/** 하루 기록을 화면에 그릴 조각으로: 선 근무와 예정은 따로 */
function pieces(state, date) {
  const byId = new Map(state.duties.map((d) => [d.id, d]));
  return dayOf(state, date).duties.flatMap((e) => [
    e.done ? { duty: byId.get(e.dutyId), count: e.done, planned: false, km: e.km } : null,
    e.planned ? { duty: byId.get(e.dutyId), count: e.planned, planned: true } : null]).filter(Boolean);
}

export const pieceText = (p, date, today) => `${p.duty.name} ${p.planned ? (date > today ? '예정 ' : '예정(확인 전) ') : ''}${p.count}회${p.km === undefined ? '' : ` · ${formatKm(p.km)}`}`;

function dayButton({ date, inMonth }, { state, today, selected, picked, onDate }) {
  const list = pieces(state, date);
  const note = dayOf(state, date).note;
  const wd = weekday(date);
  const chosen = picked?.has(date);
  const cls = ['day', inMonth ? '' : 'is-out', wd === 0 ? 'is-sun' : wd === 6 ? 'is-sat' : '', date === today ? 'is-today' : '',
    !picked && date === selected ? 'is-selected' : '', chosen ? 'is-picked' : ''].filter(Boolean).join(' ');
  const label = [formatDate(date), date === today ? '오늘' : null, ...list.map((p) => pieceText(p, date, today)), note ? '일기 있음' : null].filter(Boolean).join(', ');
  return h('button', { type: 'button', class: cls, 'data-date': date, 'aria-label': label,
    'aria-pressed': picked ? String(Boolean(chosen)) : date === selected ? 'true' : 'false', onClick: () => onDate(date) },
    h('span', { class: 'day__num' }, String(Number(date.slice(8)))),
    note ? h('span', { class: 'day__note' }) : null,
    h('span', { class: 'day__marks' },
      list.slice(0, MARKS_MAX).map((p) => dutyMark(p.duty, p)),
      list.length > MARKS_MAX ? h('span', { class: 'day__more' }, `+${list.length - MARKS_MAX}`) : null));
}

function monthSection(props) {
  const { month, today, onMonth } = props;
  const cells = monthGrid(month);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const nav = (delta, label, sign) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, 'data-shift': delta, onClick: () => onMonth(shiftMonth(month, delta)) }, sign);
  return [
    h('div', { class: 'cal-head' },
      nav(-1, '이전 달', '‹'),
      h('h2', { class: 'cal-head__title', 'aria-live': 'polite' }, formatMonth(month)),
      nav(1, '다음 달', '›'),
      month !== today.slice(0, 7) ? button('오늘', () => onMonth(today.slice(0, 7)), { small: true, class: 'btn btn--ghost btn--small cal-head__today' }) : null),
    h('div', { class: 'cal' },
      h('div', { class: 'cal__row cal__row--head', 'aria-hidden': 'true' },
        [0, 1, 2, 3, 4, 5, 6].map((i) => h('span', { class: `cal__wd${i === 0 ? ' is-sun' : i === 6 ? ' is-sat' : ''}` }, weekdayName(i)))),
      weeks.map((w) => h('div', { class: 'cal__row' }, w.map((c) => dayButton(c, props)))))];
}

const DIAL_TICKS = 40;
/** 0.29 * 100 = 28.999…처럼 정수에 못 미친 값을 바로잡아 내린다 */
const floor = (n) => Math.floor(n + 1e-9);

/** 총횟수 다이얼. 복무 기간을 알면 둘레의 눈금이 지난 만큼 켜진다. 전역 전에는 마지막 눈금을 켜지 않는다. */
function dial({ state, totals, today }) {
  const progress = serviceProgress(state.service, today);
  const el = h('strong', { class: `dial${progress === null ? '' : ' dial--scale'}${totals.total > 999 ? ' is-long' : ''}`, 'data-testid': 'card-total' }, String(totals.total), h('small', null, '회'));
  if (progress !== null) el.style.setProperty('--served', String(floor(progress * DIAL_TICKS) / DIAL_TICKS));
  return [el, progress === null ? null : h('span', { class: 'sr-only', 'data-testid': 'served' }, `복무 ${floor(progress * 100)}% 지남`)];
}

function dutyCard({ state, totals, next, today, onDate }) {
  const main = next
    ? h('button', { type: 'button', class: 'pass__main', onClick: () => onDate(next.date) },
      h('span', { class: 'pass__label' }, '다음 근무'),
      h('strong', { class: 'pass__title' }, next.duties.map((d) => d.name).join(' · ')),
      h('span', { class: 'pass__when' }, formatDate(next.date)),
      h('span', { class: 'pass__dday' }, `D-${compareDates(next.date, today)}`))
    : h('div', { class: 'pass__main' },
      h('span', { class: 'pass__label' }, '다음 근무'),
      h('strong', { class: 'pass__title pass__title--empty' }, '적어 둔 예정이 없습니다'),
      h('span', { class: 'pass__hint' }, '앞으로 설 날짜를 눌러 미리 적을 수 있습니다.'));
  return h('section', { class: 'pass', 'aria-label': '근무 요약' }, main,
    h('div', { class: 'pass__stub' },
      h('span', { class: 'pass__label', 'data-testid': 'card-km' }, `${totals.settled ? '복무 결산' : '지금까지'}${totals.km === null ? '' : ` ${formatKm(totals.km)}`}`),
      dial({ state, totals, today })));
}

function dayDetail({ state, today, selected, onEdit }) {
  const list = pieces(state, selected);
  const { note } = dayOf(state, selected);
  const empty = !list.length && !note;
  return h('section', { class: 'day-detail', 'aria-labelledby': 'day-title' },
    h('h2', { id: 'day-title', class: 'section-title' }, formatDate(selected)),
    empty ? h('p', { class: 'muted' }, selected > today ? '적어 둔 예정이 없습니다.' : '적은 근무가 없습니다.') : h('div', { class: 'day-card' },
      list.length ? h('ul', { class: 'day-card__list' }, list.map((p) => h('li', null, dutyMark(p.duty, { planned: p.planned }), h('span', null, pieceText(p, selected, today))))) : null,
      note ? h('p', { class: 'day-card__note' }, note) : null),
    button(empty ? (selected > today ? '예정 적기' : '근무 적기') : '고치기', () => onEdit(selected), { kind: empty ? 'primary' : 'ghost', 'data-testid': 'edit-day', class: `btn btn--${empty ? 'primary' : 'ghost'} btn--block` }));
}

function welcome(standalone) {
  return h('section', { class: 'welcome', 'data-testid': 'welcome' },
    h('h2', { class: 'section-title' }, '처음이신가요?'),
    h('ol', { class: 'rules' },
      standalone ? null : h('li', null, '먼저 이 앱을 홈 화면에 추가하고 그 아이콘으로만 여세요. 아이폰은 Safari와 홈 화면 앱의 기록이 따로 저장됩니다.'),
      h('li', null, '날짜를 누르고 근무 이름을 직접 적으세요. 한 번 적은 이름은 다음부터 누르기만 하면 됩니다.'),
      h('li', null, '앞으로 설 근무는 점선 예정으로 남습니다. 근무한 뒤 "섰음"을 눌러야 횟수에 들어갑니다.')),
    h('p', { class: 'small' }, `기록은 이 기기에만 저장됩니다. ${SECURITY_NOTE}`));
}

export function renderCalendar(root, props) {
  const { state, mode, picked, unconfirmed, firstRun, standalone, onMode, onConfirm, onFill } = props;
  if (picked) {
    fill(root, h('section', { 'aria-label': '여러 날 채우기' }, monthSection(props)));
    return;
  }
  const modeButton = (key, label) => h('button', { type: 'button', class: 'switch__opt', 'aria-pressed': String(mode === key), 'data-mode': key, onClick: () => onMode(key) }, label);
  fill(root,
    h('h1', { class: 'sr-only' }, '달력'),
    firstRun ? welcome(standalone) : dutyCard(props),
    unconfirmed ? h('button', { type: 'button', class: 'pending', 'data-testid': 'pending', onClick: onConfirm },
      h('span', null, h('strong', null, `확인할 근무 ${unconfirmed}회`), h('small', null, '실제로 섰는지 확인하면 횟수에 들어갑니다.')), h('span', { 'aria-hidden': 'true' }, '›')) : null,
    h('div', { class: 'cal-tools' },
      h('div', { class: 'switch', role: 'group', 'aria-label': '달력 보기 방식' }, modeButton('month', '한 달'), modeButton('year', '1년')),
      button('여러 날 채우기', onFill, { small: true, 'data-testid': 'fill' })),
    mode === 'year' ? yearSection(props) : h('section', { 'aria-label': '한 달 달력' }, monthSection(props),
      h('p', { class: 'legend' },
        h('span', null, h('i', { class: 'swatch' }), '선 근무'), h('span', null, h('i', { class: 'swatch swatch--planned' }), '예정'), h('span', null, h('i', { class: 'swatch swatch--note' }), '일기')),
      dayDetail(props)));
}
