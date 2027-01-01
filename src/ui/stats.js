import { h, fill, button, dutyMark, formatDate, formatMonth, formatKm } from './dom.js';

export function renderStats(root, { totals, roomy, onConfirm, onService, hasService }) {
  const { rows, cars, noCarKm, total, km, workdays, upcoming, unconfirmed, outside, settled, period } = totals;
  fill(root,
    h('h1', { class: 'view-title' }, settled ? '복무 결산' : '내 근무'),
    settled ? h('p', { class: 'muted' }, `${formatDate(period.start, { year: true })}부터 ${formatDate(period.end, { year: true })}까지`) : null,
    h('div', { class: 'stats-side' }, h('section', { class: 'totals', 'aria-label': '합계' },
      h('div', { class: 'totals__main' }, h('span', null, '모든 근무'), h('strong', { class: `dial dial--large${total > 999 ? ' is-long' : ''}`, 'data-testid': 'total' }, String(total), h('small', null, '회'))),
      h('div', { class: 'totals__item' }, h('span', null, '근무한 날'), h('strong', { 'data-testid': 'workdays' }, `${workdays}일`)),
      h('div', { class: 'totals__item' }, h('span', null, '앞으로 예정'), h('strong', { 'data-testid': 'upcoming' }, `${upcoming}회`)),
      h('div', { class: 'totals__item totals__km', 'data-testid': 'total-km' }, h('span', null, '총 계기'), h('strong', null, km === null ? '—' : formatKm(km)),
        h('small', null, km === null ? '달력에서 선 근무를 고칠 때 달린 거리를 적으면 여기에 더합니다.' : '계기를 적은 근무만 더했습니다.'))),
    unconfirmed ? h('p', { class: 'notice' }, `확인 안 한 근무 ${unconfirmed}회는 빠져 있습니다. `, button('확인하기', onConfirm, { small: true })) : null,
    outside ? h('p', { class: 'small muted', 'data-testid': 'outside' }, `복무 기간 밖에 적은 근무 ${outside}회는 세지 않았습니다.`) : null),
    h('div', { class: 'stats-main' }, h('section', null,
      h('h2', { class: 'section-title' }, '근무별 횟수'),
      rows.length ? h('ul', { class: 'stat-list' }, rows.map((r, i) => statRow(r, roomy && i === 0))) : h('p', { class: 'empty' }, '아직 적은 근무가 없습니다. 달력에서 날짜를 눌러 적어 보세요.')),
    cars.length ? h('section', null,
      h('h2', { class: 'section-title' }, '차별 기록'),
      h('ul', { class: 'stat-list' }, cars.map(carRow)),
      noCarKm === null ? null : h('p', { class: 'small muted', 'data-testid': 'no-car-km' }, `차를 안 적은 근무에서 달린 거리는 ${formatKm(noCarKm)}입니다.`)) : null,
    hasService ? null : h('section', null,
      h('p', { class: 'small muted' }, '입대일과 전역일을 넣으면 전역한 뒤 이 화면이 복무 결산으로 바뀝니다.'),
      button('입대일·전역일 넣기', onService, { small: true }))));
}

/** 근무 횟수는 어느 차로 몇 회인지 알 수 없어 탄 날 수만 적는다 */
const carRow = ({ car, days, km }) => h('li', { class: 'stat', 'data-car-stat': car.name }, h('div', { class: 'stat__head' },
  h('span', { class: 'stat__name' }, car.name, car.hidden ? h('small', null, '숨김') : null),
  h('strong', { class: 'stat__count' }, `${days}일`, km === null ? null : h('small', null, formatKm(km)))));

/** open: 자리가 남는 넓은 배치에서는 가장 많이 선 근무를 펼쳐 둔다 */
function statRow({ duty, done, km, months, dates }, open) {
  const head = [dutyMark(duty), h('span', { class: 'stat__name' }, duty.name, duty.hidden ? h('small', null, '숨김') : null), h('strong', { class: 'stat__count' }, `${done}회`, km === null ? null : h('small', null, formatKm(km)))];
  if (!done) return h('li', { class: 'stat', 'data-stat': duty.name }, h('div', { class: 'stat__head' }, head));
  return h('li', { class: 'stat', 'data-stat': duty.name }, h('details', { open },
    h('summary', { class: 'stat__head' }, head),
    h('dl', { class: 'stat__months' }, months.map(({ month, count, km: monthKm }) => h('div', null,
      h('dt', null, formatMonth(month), h('b', null, `${count}회${monthKm === null ? '' : ` · ${formatKm(monthKm)}`}`)),
      h('dd', null, dates.filter((d) => d.date.startsWith(month)).map((d) => h('span', null, `${formatDate(d.date).replace(/^\d+월 /, '')}${d.count > 1 ? ` ${d.count}회` : ''}${d.km === undefined ? '' : ` ${formatKm(d.km)}`}`))))))));
}
