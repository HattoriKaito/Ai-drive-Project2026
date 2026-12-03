// 再入室トークン（sessionStorage はタブごとに分かれ、再読み込みでも残る）
const KEY = 'chatV2.session';

export function loadSession() {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (value && Number.isInteger(value.roomId) && typeof value.token === 'string') return value;
  } catch {
    // 読めない場合は保存なしとして扱う
  }
  return null;
}

export function saveSession(roomId, token) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ roomId, token }));
  } catch {
    // 保存できない場合は再読み込み後の再入室ができないだけ
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // 何もしない
  }
}
