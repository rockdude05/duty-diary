// 1년 보기: 열두 달을 한 화면에. 날짜 칸이 작아 달 하나가 버튼 하나다.
import { h, button, formatDate, weekdayName } from './dom.js';
import { monthGrid } from '../domain/dates.js';
import { dayOf } from '../domain/records.js';

export function yearSection({ month, state, today, onMonth, onOpenMonth }) {
  const year = Number(month.slice(0, 4));
  const shift = (delta, label, sign) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, 'data-shift': delta, onClick: () => onMonth(`${year + delta}${month.slice(4)}`) }, sign);
  return h('section', { 'aria-label': `${year}년 달력` },
    h('div', { class: 'cal-head' }, shift(-1, '이전 해', '‹'), h('h2', { class: 'cal-head__title', 'aria-live': 'polite' }, `${year}년`), shift(1, '다음 해', '›'),
      year !== Number(today.slice(0, 4)) ? button('오늘', () => onMonth(today.slice(0, 7)), { class: 'btn btn--ghost btn--small cal-head__today' }) : null),
    h('div', { class: 'year-grid' }, Array.from({ length: 12 }, (_, i) => monthCard(`${year}-${String(i + 1).padStart(2, '0')}`, { state, today, onOpenMonth }))));
}

function monthCard(month, { state, today, onOpenMonth }) {
  const cells = monthGrid(month);
  const colors = new Map(state.duties.map((d) => [d.id, d.color]));
  const names = new Map(state.duties.map((d) => [d.id, d.name]));
  let done = 0;
  let planned = 0;
  const spoken = [];
  for (const { date, inMonth } of cells) {
    if (!inMonth) continue;
    for (const e of dayOf(state, date).duties) {
      done += e.done;
      planned += e.planned;
      spoken.push(`${formatDate(date)} ${names.get(e.dutyId)}${e.done ? ` ${e.done}회` : ''}${e.planned ? ` 예정 ${e.planned}회` : ''}`);
    }
  }
  const sum = [done ? `${done}회` : null, planned ? `예정 ${planned}` : null].filter(Boolean).join(' · ');
  return h('button', { type: 'button', class: `ymonth${month === today.slice(0, 7) ? ' is-current' : ''}`, 'data-month': month,
    'aria-label': [`${Number(month.slice(5))}월`, sum || '기록 없음', ...spoken, '한 달 보기로 열기'].join(', '), onClick: () => onOpenMonth(month) },
    h('span', { class: 'ymonth__title' }, `${Number(month.slice(5))}월`),
    h('span', { class: 'ymonth__grid' },
      [0, 1, 2, 3, 4, 5, 6].map((i) => h('span', { class: 'ymonth__wd' }, weekdayName(i))),
      cells.map(({ date, inMonth }) => {
        if (!inMonth) return h('span', null);
        const { duties } = dayOf(state, date);
        const first = duties.find((e) => e.done) ?? duties[0];
        return h('span', { class: ['ymonth__day', first ? `c${colors.get(first.dutyId)} ${first.done ? 'is-done' : 'is-planned'}` : '', date === today ? 'is-today' : '', duties.length > 1 ? 'is-many' : ''].filter(Boolean).join(' '), 'data-day': date }, String(Number(date.slice(8))));
      })),
    h('span', { class: 'ymonth__sum' }, sum));
}
