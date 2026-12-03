// Socket.IO（名前空間 /chat-v2）の接続と送受信
const ACK_TIMEOUT_MS = 10_000;

export function connectChatSocket() {
  // io は /socket.io/socket.io.js が用意するグローバル関数
  const socket = window.io('/chat-v2');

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
