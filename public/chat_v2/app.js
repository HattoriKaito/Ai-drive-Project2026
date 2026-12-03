// 入口：画面の切り替え・現在のルーム・再入室の制御
import { fetchRooms, createRoom, ApiError } from './api.js';
import { connectChatSocket } from './socket.js';
import { createRoomList } from './roomList.js';
import { createRoomChat } from './roomChat.js';
import { loadSession, saveSession, clearSession } from './session.js';
import { messageFor } from './messages.js';

const el = (id) => document.getElementById(id);
const appRoot = el('cv2-app');
const limits = {
  nameMax: Number(appRoot.dataset.nameMax),
  passwordMin: Number(appRoot.dataset.passwordMin),
  passwordMax: Number(appRoot.dataset.passwordMax),
  durationMin: Number(appRoot.dataset.durationMin),
  durationMax: Number(appRoot.dataset.durationMax),
  usernameMax: Number(appRoot.dataset.usernameMax),
  commentMax: Number(appRoot.dataset.commentMax),
};

const listView = el('cv2-list-view');
const chatView = el('cv2-chat-view');
const connection = el('cv2-connection');
const notice = el('cv2-notice');

const socket = connectChatSocket();
const state = {
  entrySeq: 0,        // 入室・退出のたびに増やし、古い応答を捨てる
  entering: null,     // 入室処理中のルームID
  pending: [],        // 入室の応答待ちの間に届いた新着
  inRoom: null,       // 入室中のルーム {id, name, endsAt}
};

const setNotice = (text) => {
  notice.textContent = text || '';
  notice.hidden = !text;
};

const setConnection = (text, kind) => {
  connection.textContent = text;
  connection.className = `cv2-connection is-${kind}`;
};

// ------------------------------ 一覧 ------------------------------
async function refreshRooms() {
  if (state.inRoom) return;
  try {
    roomList.render(await fetchRooms());
  } catch (error) {
    setNotice(messageFor(error instanceof ApiError ? error.code : 'NETWORK_ERROR'));
  }
}

function showList(message) {
  state.inRoom = null;
  roomChat.close();
  chatView.hidden = true;
  listView.hidden = false;
  setNotice(message || '');
  refreshRooms();
}

function enterChat(room, messages) {
  state.inRoom = room;
  listView.hidden = true;
  chatView.hidden = false;
  roomList.closeJoin();
  setNotice('');
  roomChat.open(room, Array.isArray(messages) ? messages : [], state.pending.filter((m) => m.roomId === room.id));
  state.pending = [];
}

// ------------------------------ 入室・再入室・退出 ------------------------------
async function enter(event, payload, roomId) {
  const seq = ++state.entrySeq;
  state.entering = roomId;
  state.pending = [];
  const res = await socket.request(event, payload);
  if (seq !== state.entrySeq) return { ignored: true }; // 退出・移動後に届いた古い応答
  state.entering = null;
  return res;
}

async function join(room, password) {
  if (!socket.connected) return 'NETWORK_ERROR';
  const res = await enter('room:join', { roomId: room.id, password }, room.id);
  if (res.ignored) return null;
  if (!res.ok) return res.code || 'INTERNAL_ERROR';
  saveSession(res.room.id, res.token); // パスワードは保存しない
  enterChat(res.room, res.messages);
  return null;
}

async function rejoin() {
  const saved = loadSession();
  if (!saved) return false;
  setConnection('再入室中…', 'connecting');
  const res = await enter('room:rejoin', { roomId: saved.roomId, token: saved.token }, saved.roomId);
  if (res.ignored) return true;
  if (!res.ok) {
    if (['ROOM_ENDED', 'REJOIN_INVALID', 'ROOM_NOT_FOUND'].includes(res.code)) {
      clearSession();
      showList(messageFor(res.code));
    } else {
      showList(messageFor(res.code || 'INTERNAL_ERROR'));
    }
    return false;
  }
  enterChat(res.room, res.messages);
  return true;
}

async function leave() {
  state.entrySeq += 1; // 遅れて届く入室の応答を捨てる
  const res = await socket.request('room:leave');
  if (!res.ok && res.code !== 'TIMEOUT') {
    roomChat.showError(res.code);
    return;
  }
  clearSession();
  showList(res.ok ? 'ルームから退出しました。' : '退出の応答がありませんでした。一覧の席数を確認してください。');
}

// ------------------------------ Socket のイベント（1回だけ登録） ------------------------------
socket.on('connect', async () => {
  setConnection('接続済み', 'online');
  roomChat.setOnline(true);
  if (state.inRoom || loadSession()) {
    await rejoin(); // 再接続・再読み込み：同じタブのトークンで同じ席に戻る
    setConnection('接続済み', 'online');
  }
});

socket.on('disconnect', () => {
  setConnection('再接続中…', 'offline');
  roomChat.setOnline(false); // 切断中は投稿しない（席は保持される）
});

socket.on('message:new', (message) => {
  if (state.entering !== null) {
    if (message?.roomId === state.entering) state.pending.push(message);
    return;
  }
  if (state.inRoom && message?.roomId === state.inRoom.id) roomChat.add(message);
});

socket.on('room:ended', ({ roomId } = {}) => {
  if (state.inRoom && roomId === state.inRoom.id) {
    clearSession();
    showList(messageFor('ROOM_ENDED'));
  }
});

// ------------------------------ 画面の部品 ------------------------------
const roomList = createRoomList({
  limits,
  onJoin: join,
  onCreate: async (input) => {
    try {
      const room = await createRoom(input);
      refreshRooms();
      return { room };
    } catch (error) {
      return { code: error instanceof ApiError ? error.code : 'NETWORK_ERROR' };
    }
  },
});

const roomChat = createRoomChat({
  limits,
  onLeave: leave,
  onSend: async (payload) => {
    const res = await socket.request('message:send', payload);
    if (res.ok) return null;
    if (res.code === 'ROOM_ENDED') {
      clearSession();
      showList(messageFor('ROOM_ENDED'));
      return null;
    }
    return res.code || 'INTERNAL_ERROR';
  },
});
roomChat.bind();

refreshRooms();
setInterval(refreshRooms, 5000);
