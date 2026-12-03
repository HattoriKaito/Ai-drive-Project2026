// 会話画面：履歴と新着の描画（投稿IDで重複を除く）
import { messageFor } from './messages.js';

const el = (id) => document.getElementById(id);
const DISPLAY_MAX = 200;

export function createRoomChat({ limits, onSend, onLeave }) {
  const title = el('cv2-chat-title');
  const ends = el('cv2-chat-ends');
  const box = el('cv2-messages-box');
  const list = el('cv2-messages');
  const empty = el('cv2-messages-empty');
  const form = el('cv2-send-form');
  const username = el('cv2-username');
  const comment = el('cv2-comment');
  const submit = el('cv2-send-submit');
  const error = el('cv2-send-error');

  let roomId = null;
  let messages = new Map();
  let online = false;
  let sending = false;
  const length = (text) => [...text].length;

  const showError = (code) => {
    error.textContent = code ? messageFor(code) : '';
    error.hidden = !code;
  };

  const updateForm = () => {
    submit.disabled = !online || sending || roomId === null;
  };

  function render() {
    const sorted = [...messages.values()].sort((a, b) => a.id - b.id).slice(-DISPLAY_MAX);
    list.replaceChildren();
    for (const message of sorted) {
      const li = document.createElement('li');
      li.className = 'cv2-message';
      const meta = document.createElement('div');
      meta.className = 'cv2-message-meta';
      const user = document.createElement('span');
      user.className = 'cv2-message-user';
      user.textContent = message.username;
      const time = document.createElement('time');
      time.dateTime = message.createdAt;
      time.textContent = new Date(message.createdAt).toLocaleTimeString('ja-JP');
      meta.append(user, time);
      const text = document.createElement('p');
      text.className = 'cv2-message-text';
      text.textContent = message.comment;
      li.append(meta, text);
      list.append(li);
    }
    empty.hidden = sorted.length > 0;
    box.scrollTop = box.scrollHeight;
  }

  const isMessage = (m) => m && Number.isInteger(m.id) && m.roomId === roomId
    && typeof m.username === 'string' && typeof m.comment === 'string' && typeof m.createdAt === 'string';

  return {
    // 入室・再入室：表示をそのルームの履歴（＋応答待ちの間の新着）に置き換える
    open(room, history, pending) {
      roomId = room.id;
      title.textContent = room.name;
      ends.textContent = `${new Date(room.endsAt).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })} に終了`;
      messages = new Map();
      for (const m of [...history, ...pending]) if (isMessage(m)) messages.set(m.id, m);
      showError(null);
      render();
      updateForm();
    },
    // 新着：現在のルームのものだけ表示（移動前のルームの遅れたデータは捨てる）
    add(message) {
      if (!isMessage(message)) return;
      messages.set(message.id, message);
      render();
    },
    close() {
      roomId = null;
      messages = new Map();
      comment.value = '';
      render();
      showError(null);
      updateForm();
    },
    setOnline(value) {
      online = value;
      updateForm();
    },
    showError,
    get roomId() { return roomId; },
    bind() {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!online || sending || roomId === null) return;
        const name = username.value.trim();
        const text = comment.value.trim();
        if (!name) return showError('INVALID_USERNAME');
        if (length(name) > limits.usernameMax) return showError('USERNAME_TOO_LONG');
        if (!text) return showError('INVALID_COMMENT');
        if (length(text) > limits.commentMax) return showError('COMMENT_TOO_LONG');
        sending = true;
        updateForm();
        showError(null);
        const code = await onSend({ username: name, comment: text }); // 成功なら null
        sending = false;
        if (code) showError(code);
        else comment.value = ''; // 行は message:new で追加される
        updateForm();
      });
      el('cv2-leave').addEventListener('click', onLeave);
    },
  };
}
