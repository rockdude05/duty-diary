// 기록 형식과 검증. 근무 종류와 차는 사용자가 적으며 앱이 정해 둔 목록은 없다.
import { isDateOnly } from './dates.js';

export const STORAGE_KEY = 'duty-diary:v1';
/** 2판: 선 근무에 계기(km)를 적는다. 3판: 쓴 차를 적는다. 예전 앱은 모르는 값을 지우므로 판을 올려 읽지 못하게 한다. */
export const STATE_VERSION = 3;
/** styles.css의 .c0 ~ .c8 */
export const COLOR_COUNT = 9;
export const NAME_MAX = 20;
export const MARK_MAX = 3;
export const KM_MAX = 99999;

export function createEmptyState() {
  return { version: STATE_VERSION, service: { start: null, end: null }, duties: [], cars: [], days: {} };
}

/** http로 연 화면처럼 randomUUID가 없는 곳에서도 만든다. */
export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 1·2판 기록을 3판으로. 늘어난 값(km, 차)은 선택이라 날짜별 기록은 그대로 둔다. */
export function upgradeState(state) {
  return state?.version === 1 || state?.version === 2 ? { cars: [], ...state, version: STATE_VERSION } : state;
}

const isKm = (n) => typeof n === 'number' && n >= 0 && n <= KM_MAX && Math.round(n * 10) / 10 === n;

/** 계기 칸의 글자를 km로. 빈칸은 null(안 적음), 잘못된 값은 NaN. 반올림하지 않는다. */
export function parseKm(text) {
  const s = text.trim();
  if (!s) return null;
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d?)?$/.test(s)) return NaN;
  const km = Number(s.replace(/,/g, ''));
  return isKm(km) ? km : NaN;
}

const length = (s) => [...s].length;

/** 앞뒤 공백을 빼고 사이 공백은 하나로. 맥·아이폰에서 온 풀어쓴 한글도 같은 이름으로 본다. */
export function cleanName(value) {
  return String(value).normalize('NFC').trim().replace(/\s+/g, ' ');
}

const oldMark = (name) => [...cleanName(name).replace(/ /g, '')].slice(0, 2).join('');

/**
 * 달력 칸에 넣는 짧은 표시. 띄어 쓴 단어의 첫 글자를 딴다: 기지버스 B → 기B, 정문 경계 야간 → 정경야.
 * 네 단어부터는 앞 두 단어와 마지막 단어만 쓴다(마지막이 보통 A·B, 주간·야간처럼 구분하는 말이다).
 * 끝의 두세 자리 숫자는 자르지 않는다: 당직 10 → 당10. 한 단어는 앞 두 글자.
 */
export function defaultMark(name) {
  const words = cleanName(name).split(' ');
  if (words.length === 1) return oldMark(name);
  const first = (word) => [...word][0];
  const last = words.at(-1);
  if (/^\d{3}$/.test(last)) return last;
  if (/^\d{2}$/.test(last)) return first(words[0]) + last;
  return (words.length > MARK_MAX ? [words[0], words[1], last] : words).map(first).join('');
}

/** 1.1까지의 규칙으로 만든 표시가 남은 근무. 일부러 적은 값일 수도 있어 저절로 바꾸지 않고 사용자가 누를 때만 바꾼다. */
export const oldMarkDuties = (state) => state.duties.filter(({ name, mark }) => mark === oldMark(name) && mark !== defaultMark(name));

export function renewMarks(state) {
  const old = new Set(oldMarkDuties(state));
  return { ...state, duties: state.duties.map((d) => (old.has(d) ? { ...d, mark: defaultMark(d.name) } : d)) };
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

export const makeCar = (name) => ({ id: newId(), name: cleanName(name), hidden: false });

// 1.5.0은 자모 사이 공백을 없앤 뒤 한글을 다시 합치지 않아 두 표기가 따로 저장될 수 있다.
const legacyCarKey = (name) => cleanName(name).replace(/ /g, '');
const carKey = (name) => legacyCarKey(name).normalize('NFC');

export function findCar(state, name) {
  const original = legacyCarKey(name);
  const exact = state.cars.find((c) => legacyCarKey(c.name) === original);
  if (exact) return exact;
  const key = carKey(name);
  const matches = state.cars.filter((c) => carKey(c.name) === key);
  return matches.length === 1 ? matches[0] : undefined;
}

/** @returns {string|null} 저장할 수 없는 이유 */
export function validateCar(state, car) {
  if (typeof car?.id !== 'string' || !car.id) return '차의 고유 번호가 없습니다.';
  if (typeof car.name !== 'string' || !cleanName(car.name)) return '차 번호를 적어 주세요.';
  if (length(car.name) > NAME_MAX) return `차 번호는 ${NAME_MAX}자까지 적을 수 있습니다.`;
  if (typeof car.hidden !== 'boolean') return '차의 숨김 상태가 올바르지 않습니다.';
  // 기존 기록·백업과 숨김 변경은 종전 규칙으로 읽고, 추가·번호 변경에는 새 규칙을 쓴다.
  const current = state.cars.find((c) => c.id === car.id);
  const keyOf = current && legacyCarKey(current.name) === legacyCarKey(car.name) ? legacyCarKey : carKey;
  const key = keyOf(car.name);
  const twin = state.cars.find((c) => c.id !== car.id && keyOf(c.name) === key);
  if (twin) return `'${twin.name}' 차가 이미 있습니다${twin.hidden ? '. 설정에서 다시 보이게 할 수 있습니다' : ''}.`;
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

function entryCarsError(e, carIds) {
  if (!Array.isArray(e.cars) || !e.cars.length || !e.done || 'km' in e) return '근무에 적은 차의 형식이 올바르지 않습니다.';
  const seen = new Set();
  for (const c of e.cars) {
    if (!isObject(c) || !carIds.has(c.carId)) return '근무에 목록에 없는 차가 있습니다.';
    if (seen.has(c.carId)) return '근무에 같은 차가 두 번 들어 있습니다.';
    if ('km' in c && !isKm(c.km)) return '근무에 적은 차의 계기가 올바르지 않습니다.';
    seen.add(c.carId);
  }
  return null;
}

/** @returns {string|null} 첫 번째 문제. 저장과 읽기가 같은 검사를 쓴다. */
export function validateState(s) {
  if (!isObject(s) || s.version !== STATE_VERSION || !Array.isArray(s.duties) || !Array.isArray(s.cars) || !isObject(s.days)) return '근무 일기의 기록 형식이 아닙니다.';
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
  if (!s.cars.every((c) => isObject(c) && typeof c.name === 'string')) return '차 목록의 형식이 올바르지 않습니다.';
  const carIds = new Set();
  for (const c of s.cars) {
    const error = validateCar(s, c);
    if (error) return error;
    if (carIds.has(c.id)) return '고유 번호가 같은 차가 둘 있습니다.';
    carIds.add(c.id);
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
      if ('km' in e && (!e.done || !isKm(e.km))) return `${date} 근무의 계기가 올바르지 않습니다.`;
      if ('cars' in e) {
        const error = entryCarsError(e, carIds);
        if (error) return `${date} ${error}`;
      }
      seen.add(e.dutyId);
    }
  }
  return null;
}
