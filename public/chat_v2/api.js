// HTTP：ルーム一覧・作成
export class ApiError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function request(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new ApiError('NETWORK_ERROR');
  }
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok || !body || body.success !== true) throw new ApiError(body?.error?.code || 'INTERNAL_ERROR');
  return body;
}

export async function fetchRooms() {
  const body = await request('/api/chat/v2/rooms');
  return Array.isArray(body.items) ? body.items : [];
}

export async function createRoom(input) {
  const body = await request('/api/chat/v2/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return body.item;
}
