// 기록 형식과 검증. 근무 종류는 사용자가 만들며 앱이 정해 둔 목록은 없다.
import { isDateOnly } from './dates.js';

export const STORAGE_KEY = 'duty-diary:v1';
export const STATE_VERSION = 1;
/** styles.css의 .c0 ~ .c8 */
export const COLOR_COUNT = 9;
export const NAME_MAX = 20;
export const MARK_MAX = 3;

export function createEmptyState() {
  return { version: STATE_VERSION, service: { start: null, end: null }, duties: [], days: {} };
}

/** http로 연 화면처럼 randomUUID가 없는 곳에서도 만든다. */
export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const length = (s) => [...s].length;

/** 앞뒤 공백을 빼고 사이 공백은 하나로. 맥·아이폰에서 온 풀어쓴 한글도 같은 이름으로 본다. */
export function cleanName(value) {
  return String(value).normalize('NFC').trim().replace(/\s+/g, ' ');
}

export function defaultMark(name) {
  return [...cleanName(name).replace(/ /g, '')].slice(0, 2).join('');
}

/** 가장 적게 쓴 색 가운데 첫 번째 */
function nextColor(duties) {
  const used = Array(COLOR_COUNT).fill(0);
  for (const d of duties) used[d.color] += 1;
  return used.indexOf(Math.min(...used));
}

export function makeDuty(state, name) {
  return { id: newId(), name: cleanName(name), mark: defaultMark(name), color: nextColor(state.duties), hidden: false };
}

/** @returns {string|null} 저장할 수 없는 이유 */
export function validateDuty(state, duty) {
  if (typeof duty?.id !== 'string' || !duty.id) return '근무 번호가 없습니다.';
  if (typeof duty.name !== 'string' || !cleanName(duty.name)) return '근무 이름을 적어 주세요.';
  if (length(duty.name) > NAME_MAX) return `근무 이름은 ${NAME_MAX}자까지 적을 수 있습니다.`;
  if (typeof duty.mark !== 'string' || !duty.mark.trim() || length(duty.mark) > MARK_MAX) return `짧은 표시는 1~${MARK_MAX}자로 적어 주세요.`;
  if (!Number.isInteger(duty.color) || duty.color < 0 || duty.color >= COLOR_COUNT) return '근무 색을 골라 주세요.';
  if (typeof duty.hidden !== 'boolean') return '근무의 숨김 상태가 올바르지 않습니다.';
  const twin = state.duties.find((d) => d.id !== duty.id && cleanName(d.name) === cleanName(duty.name));
  if (twin) return `'${twin.name}' 근무가 이미 있습니다${twin.hidden ? '. 설정에서 다시 보이게 할 수 있습니다' : ''}.`;
  return null;
}

export function validateService(service) {
  const ok = (d) => d === null || isDateOnly(d);
  if (!isObject(service) || !ok(service.start) || !ok(service.end)) return '입대일이나 전역일이 올바른 날짜가 아닙니다.';
  if (service.start && service.end && service.start > service.end) return '입대일이 전역일보다 늦습니다.';
  return null;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;

/** @returns {string|null} 첫 번째 문제. 저장과 읽기가 같은 검사를 쓴다. */
export function validateState(s) {
  if (!isObject(s) || s.version !== STATE_VERSION || !Array.isArray(s.duties) || !isObject(s.days)) return '근무 일기의 기록 형식이 아닙니다.';
  const service = validateService(s.service);
  if (service) return service;
  if (!s.duties.every((d) => isObject(d) && typeof d.name === 'string')) return '근무 목록의 형식이 올바르지 않습니다.';
  const ids = new Set();
  for (const d of s.duties) {
    const error = validateDuty(s, d);
    if (error) return error;
    if (ids.has(d.id)) return '같은 번호의 근무가 둘 있습니다.';
    ids.add(d.id);
  }
  for (const [date, day] of Object.entries(s.days)) {
    if (!isDateOnly(date)) return `없는 날짜의 기록이 있습니다: ${date}`;
    if (!isObject(day) || !Array.isArray(day.duties) || typeof day.note !== 'string') return `${date} 기록의 형식이 올바르지 않습니다.`;
    if (!day.duties.length && !day.note.trim()) return `${date}에 빈 기록이 있습니다.`;
    const seen = new Set();
    for (const e of day.duties) {
      if (!isObject(e) || !ids.has(e.dutyId)) return `${date}에 목록에 없는 근무가 있습니다.`;
      if (seen.has(e.dutyId)) return `${date}에 같은 근무가 두 번 들어 있습니다.`;
      if (!isCount(e.done) || !isCount(e.planned) || e.done + e.planned < 1) return `${date} 근무 횟수가 올바르지 않습니다.`;
      seen.add(e.dutyId);
    }
  }
  return null;
}
