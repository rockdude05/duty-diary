// 저장 모듈. 화면은 localStorage를 직접 만지지 않고 이 모듈만 거친다.
import { STORAGE_KEY, STATE_VERSION, createEmptyState, upgradeState, validateState } from './domain/model.js';

export const BACKUP_APP_ID = 'duty-diary';
const NEWER = '새 버전 앱이 저장한 기록입니다. 앱을 업데이트한 뒤 다시 열어 주세요.';

/** 읽기만 한다. 읽지 못한 기록은 원문(raw)을 그대로 돌려준다. */
export function loadState(storage) {
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (e) {
    return { kind: 'unavailable', error: describe(e) };
  }
  if (raw === null) return { kind: 'empty', state: createEmptyState(), raw };
  let state;
  try {
    state = JSON.parse(raw);
  } catch {
    return { kind: 'corrupt', raw, error: '저장된 기록이 손상되어 읽을 수 없습니다.' };
  }
  if (state?.version > STATE_VERSION) return { kind: 'future', raw, error: NEWER };
  state = upgradeState(state);
  const error = validateState(state);
  return error ? { kind: 'corrupt', raw, error } : { kind: 'ok', state, raw };
}

/**
 * 올바른 상태만, 저장소가 expectedRaw(편집을 시작할 때의 원문)와 같을 때만 쓴다.
 * 실패하면 원래 기록이 그대로 남는다.
 */
export function saveState(storage, state, expectedRaw) {
  const invalid = validateState(state);
  if (invalid) return { ok: false, error: `저장하지 않았습니다. ${invalid}` };
  try {
    if (storage.getItem(STORAGE_KEY) !== expectedRaw) {
      return { ok: false, conflict: true, error: '다른 창에서 기록이 바뀌어 저장하지 않았습니다.' };
    }
    const raw = JSON.stringify(state);
    storage.setItem(STORAGE_KEY, raw);
    return { ok: true, raw };
  } catch (e) {
    return { ok: false, error: describe(e) };
  }
}

function describe(e) {
  if (/quota/i.test(`${e?.name} ${e?.message}`)) return '기기 저장 공간이 부족해 저장하지 못했습니다.';
  return '이 브라우저가 기록 저장을 막았습니다. 일반 Safari나 Chrome에서 다시 열어 주세요.';
}

export function serializeBackup(state, exportedAt = new Date().toISOString()) {
  return `${JSON.stringify({ app: BACKUP_APP_ID, exportedAt, state }, null, 2)}\n`;
}

export function parseBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return { ok: false, error: '근무 일기의 백업 파일이 아니거나 손상된 파일입니다.' };
  }
  if (file?.app === 'airforce-leave-calendar') return { ok: false, error: '출타 장부(휴가 달력)의 백업입니다. 근무 일기의 백업 파일을 골라 주세요.' };
  if (file?.app !== BACKUP_APP_ID) return { ok: false, error: '근무 일기의 백업 파일이 아닙니다.' };
  if (file.state?.version > STATE_VERSION) return { ok: false, error: NEWER };
  const state = upgradeState(file.state);
  const error = validateState(state);
  if (error) return { ok: false, error: `백업 파일을 읽을 수 없습니다. ${error}` };
  return { ok: true, state, exportedAt: Number.isNaN(Date.parse(file.exportedAt)) ? null : file.exportedAt };
}
