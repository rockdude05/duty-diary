// DOM 생성 도우미. 문자열 자식은 항상 텍스트 노드가 되므로 사용자 입력이 HTML로 실행되지 않는다.

/** @param {string} tag @param {Record<string, any>|null} [attrs] */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value') el.value = value;
    else if (key === 'checked') el.checked = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  return fill(el, ...children);
}

/** replaceChildren과 같지만 null·false 자식은 건너뛴다. */
export function fill(el, ...children) {
  el.replaceChildren(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const button = (label, onClick, { kind = 'ghost', small = false, ...attrs } = {}) =>
  h('button', { type: 'button', class: `btn btn--${kind}${small ? ' btn--small' : ''}`, onClick, ...attrs }, label);

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export const weekdayName = (i) => WEEKDAYS[i];

/** '2027-01-05' -> '1월 5일 (화)' */
export function formatDate(date, { year = false } = {}) {
  const [y, m, d] = date.split('-').map(Number);
  return `${year ? `${y}년 ` : ''}${m}월 ${d}일 (${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

export function formatMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return `${y}년 ${m}월`;
}

/** 1234.5 -> '1,234.5km' */
export const formatKm = (km) => `${km.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}km`;

/** 시트 머리와 본문 틀 */
export function sheetFrame(root, title, onClose, ...body) {
  fill(root,
    h('header', { class: 'sheet__head' },
      h('h2', { id: 'sheet-title', tabindex: '-1' }, title),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '닫기', onClick: onClose }, '×')),
    h('div', { class: 'sheet__body' }, ...body));
}

/** 근무의 짧은 표시. planned면 점선, full이면 짧은 표시 대신 이름 전체. */
export function dutyMark(duty, { planned = false, count = 1, full = false } = {}) {
  const tight = !full && count > 1 && [...duty.mark].length > 2;
  return h('span', { class: `mark c${duty.color}${planned ? ' mark--planned' : ''}${tight ? ' mark--tight' : ''}${full ? ' mark--full' : ''}` },
    h('span', { class: 'mark__text' }, full ? duty.name : duty.mark), count > 1 ? h('span', { class: 'mark__count' }, String(count)) : null);
}

export const SECURITY_NOTE = '부대 위치, 운행 경로, 인원, 시간표 같은 내용은 적지 마세요.';
