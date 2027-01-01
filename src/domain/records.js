// 날짜별 기록을 바꾸고 세는 순수 함수. 받은 상태는 바꾸지 않고 새 상태를 돌려준다.
// done = 실제로 선 횟수, planned = 아직 확인하지 않은 예정. 총횟수는 done만 센다.
// km = 그날 그 근무에서 달린 거리의 합(계기). 선 근무에만 있고, 안 적었으면 값이 없다(0km와 다르다).
// cars = 그 근무에 쓴 차와 차마다 달린 거리. 차를 적으면 거리는 여기에만 있고 km는 없다. 거리는 entryKm으로 읽는다.

const EMPTY = Object.freeze({ duties: [], note: '' });

export function dayOf(state, date) {
  return state.days[date] ?? EMPTY;
}

const kmOf = (km) => (typeof km === 'number' ? { km } : {});
const distance = (km, cars) => (cars?.length ? { cars: cars.map((c) => ({ carId: c.carId, ...kmOf(c.km) })) } : kmOf(km));

function withDay(state, date, day) {
  const duties = day.duties.filter((e) => e.done + e.planned > 0)
    .map(({ dutyId, done, planned, km, cars }) => ({ dutyId, done, planned, ...(done > 0 ? distance(km, cars) : {}) }));
  const note = day.note.trim() ? day.note : '';
  const days = { ...state.days };
  if (duties.length || note) days[date] = { duties, note };
  else delete days[date];
  return { ...state, days };
}

/** 하루를 통째로 바꾼다. 오늘 뒤의 날짜에는 선 횟수를 늘릴 수 없다. */
export function setDay(state, date, day, today) {
  if (date > today) {
    const before = new Map(dayOf(state, date).duties.map((e) => [e.dutyId, e.done]));
    if (day.duties.some((e) => e.done > (before.get(e.dutyId) ?? 0))) throw new RangeError('오늘 뒤의 날짜에는 예정만 적을 수 있습니다.');
  }
  return withDay(state, date, day);
}

/**
 * 고른 날짜 가운데 그 근무가 없는 날에만 1회 넣는다.
 * @param {Map<string, boolean>} picks 날짜 → 고를 때 예정(오늘 뒤)이었는지. 자정이 지나 저장해도 예정은 예정으로 들어간다.
 * @param {{isNew?: boolean}} [opts] isNew: 아직 저장하지 않은 새 근무
 */
export function fillDays(state, duty, picks, today, { isNew = false } = {}) {
  const known = state.duties.find((d) => d.id === duty.id);
  if (!known && !isNew) throw new Error(`다른 창에서 ${duty.name} 근무가 지워져 저장하지 않았습니다.`);
  if (known && known.name !== duty.name) throw new Error(`다른 창에서 ${duty.name} 근무의 이름이 바뀌어 저장하지 않았습니다. 취소하고 근무를 다시 골라 주세요.`);
  let next = known ? state : { ...state, duties: [...state.duties, duty] };
  let added = 0;
  for (const [date, planned] of picks) {
    const day = dayOf(next, date);
    if (day.duties.some((e) => e.dutyId === duty.id)) continue;
    const entry = planned || date > today ? { dutyId: duty.id, done: 0, planned: 1 } : { dutyId: duty.id, done: 1, planned: 0 };
    next = withDay(next, date, { ...day, duties: [...day.duties, entry] });
    added += 1;
  }
  return { state: next, added, skipped: picks.size - added };
}

/** 오늘까지의 예정 가운데 섰는지 확인하지 않은 것. 날짜순. */
export function pendingEntries(state, today) {
  const byId = new Map(state.duties.map((d) => [d.id, d]));
  return Object.keys(state.days).filter((d) => d <= today).sort()
    .flatMap((date) => state.days[date].duties.filter((e) => e.planned > 0).map((e) => ({ date, duty: byId.get(e.dutyId), planned: e.planned })));
}

/** 예정 1회를 처리한다. 섰으면 선 횟수로 옮기고, 안 섰으면 지운다. */
export function resolvePlanned(state, date, dutyId, worked, today) {
  if (date > today) throw new RangeError('오늘 뒤의 예정은 아직 확인할 수 없습니다.');
  const day = dayOf(state, date);
  return withDay(state, date, { ...day, duties: day.duties.map((e) => (
    e.dutyId === dutyId && e.planned > 0 ? { ...e, done: e.done + (worked ? 1 : 0), planned: e.planned - 1 } : e)) });
}

export function resolveAll(state, today) {
  const days = Object.fromEntries(Object.entries(state.days).map(([date, day]) => [date, date > today ? day
    : { ...day, duties: day.duties.map((e) => ({ ...e, done: e.done + e.planned, planned: 0 })) }]));
  return { ...state, days };
}

export function nextPlanned(state, today) {
  const date = Object.keys(state.days).filter((d) => d > today && state.days[d].duties.some((e) => e.planned > 0)).sort()[0];
  if (!date) return null;
  return { date, duties: state.days[date].duties.filter((e) => e.planned > 0).map((e) => state.duties.find((d) => d.id === e.dutyId)) };
}

/* ---------- 근무 목록 ---------- */

export function upsertDuty(state, duty) {
  const exists = state.duties.some((d) => d.id === duty.id);
  return { ...state, duties: exists ? state.duties.map((d) => (d.id === duty.id ? duty : d)) : [...state.duties, duty] };
}

export function moveDuty(state, id, delta) {
  const from = state.duties.findIndex((d) => d.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= state.duties.length) return state;
  const duties = [...state.duties];
  duties.splice(to, 0, ...duties.splice(from, 1));
  return { ...state, duties };
}

export function hasRecords(state, id) {
  return Object.values(state.days).some((day) => day.duties.some((e) => e.dutyId === id));
}

export function removeDuty(state, id) {
  if (hasRecords(state, id)) throw new Error('기록이 있는 근무는 지울 수 없습니다. 숨기기를 써 주세요.');
  return { ...state, duties: state.duties.filter((d) => d.id !== id) };
}

/* ---------- 차 목록 ---------- */

export function upsertCar(state, car) {
  const exists = state.cars.some((c) => c.id === car.id);
  return { ...state, cars: exists ? state.cars.map((c) => (c.id === car.id ? car : c)) : [...state.cars, car] };
}

export function hasCarRecords(state, id) {
  return Object.values(state.days).some((day) => day.duties.some((e) => e.cars?.some((c) => c.carId === id)));
}

export function removeCar(state, id) {
  if (hasCarRecords(state, id)) throw new Error('기록이 있는 차는 지울 수 없습니다. 숨기기를 써 주세요.');
  return { ...state, cars: state.cars.filter((c) => c.id !== id) };
}

/* ---------- 집계 ---------- */

/** 계기 더하기. 아무것도 안 적었으면 null. 0.1km 단위 정수로 더해 소수 오차를 막는다. */
export const addKm = (sum, km) => (km === undefined ? sum : (Math.round((sum ?? 0) * 10) + Math.round(km * 10)) / 10);

/** 한 근무에서 달린 거리. 안 적었으면 undefined. */
export const entryKm = (e) => (e.cars ? e.cars.reduce((sum, c) => addKm(sum, c.km), null) ?? undefined : e.km);

/**
 * 화면에 나오는 모든 횟수와 계기 합계는 여기서만 센다.
 * 입대일·전역일이 모두 있고 전역일이 지났으면 그 기간(양끝 포함)만 센다(결산).
 * 확인 안 한 예정(unconfirmed)은 확인 화면의 목록과 같도록 기간 밖도 센다.
 */
export function computeTotals(state, today) {
  const { start, end } = state.service;
  const settled = Boolean(start && end && today > end);
  const rows = new Map(state.duties.map((duty) => [duty.id, { duty, done: 0, km: null, months: new Map(), dates: [] }]));
  const cars = new Map(state.cars.map((car) => [car.id, { car, days: 0, km: null }]));
  const out = { settled, period: settled ? { start, end } : null, total: 0, km: null, noCarKm: null, workdays: 0, upcoming: 0, unconfirmed: 0, outside: 0 };
  for (const date of Object.keys(state.days).sort().reverse()) {
    const inside = !settled || (date >= start && date <= end);
    let worked = 0;
    const driven = new Set();
    for (const e of state.days[date].duties) {
      if (date <= today) out.unconfirmed += e.planned;
      if (!inside) { out.outside += e.done; continue; }
      if (date > today) out.upcoming += e.planned;
      if (!e.done) continue;
      worked += e.done;
      const row = rows.get(e.dutyId);
      row.done += e.done;
      const km = entryKm(e);
      row.km = addKm(row.km, km);
      out.km = addKm(out.km, km);
      if (!e.cars) out.noCarKm = addKm(out.noCarKm, km);
      for (const c of e.cars ?? []) {
        driven.add(c.carId);
        cars.get(c.carId).km = addKm(cars.get(c.carId).km, c.km);
      }
      row.dates.push({ date, count: e.done, km });
      const month = date.slice(0, 7);
      const m = row.months.get(month) ?? { month, count: 0, km: null };
      row.months.set(month, { month, count: m.count + e.done, km: addKm(m.km, km) });
    }
    for (const id of driven) cars.get(id).days += 1;
    out.total += worked;
    if (worked) out.workdays += 1;
  }
  return { ...out, cars: [...cars.values()].filter((r) => r.days > 0 || !r.car.hidden).sort((a, b) => b.days - a.days), rows: [...rows.values()]
    .filter((r) => r.done > 0 || !r.duty.hidden)
    .map((r) => ({ ...r, months: [...r.months.values()] }))
    .sort((a, b) => b.done - a.done) };
}
