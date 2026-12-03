// Socket.IO（名前空間 /chat-v2）の接続と送受信
const ACK_TIMEOUT_MS = 10_000;

export function connectChatSocket() {
  // io は /socket.io/socket.io.js が用意するグローバル関数
  // Vercelでは複数インスタンスに振り分けられ、polling の続きの要求が別インスタンスに届くと
  // 400（セッション不明）で接続できない。1本の接続で同じインスタンスにつながる WebSocket だけを使う
  const socket = window.io('/chat-v2', { transports: ['websocket'] });

  // ackを待つ送信。応答がなければ TIMEOUT
  async function request(event, payload) {
    try {
      return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload);
    } catch {
      return { ok: false, code: 'TIMEOUT' };
    }
  }

  return {
    request,
    on: (event, handler) => socket.on(event, handler),
    get connected() { return socket.connected; },
  };
}
