// 一覧・作成フォーム・入室フォームの表示
import { messageFor } from './messages.js';

const el = (id) => document.getElementById(id);

const show = (node, text) => {
  node.textContent = text;
  node.hidden = !text;
};

const formatTime = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
};

export function createRoomList({ limits, onCreate, onJoin }) {
  const roomsList = el('cv2-rooms');
  const roomsEmpty = el('cv2-rooms-empty');
  const joinForm = el('cv2-join-form');
  const joinName = el('cv2-join-name');
  const joinPassword = el('cv2-join-password');
  const joinSubmit = el('cv2-join-submit');
  const joinError = el('cv2-join-error');
  const createForm = el('cv2-create-form');
  const createName = el('cv2-create-name');
  const createPassword = el('cv2-create-password');
  const createDuration = el('cv2-create-duration');
  const createSubmit = el('cv2-create-submit');
  const createError = el('cv2-create-error');
  const createDone = el('cv2-create-done');

  let selectedRoom = null;
  const length = (text) => [...text].length;

  function render(rooms) {
    roomsList.replaceChildren();
    roomsEmpty.hidden = rooms.length > 0;
    for (const room of rooms) {
      const li = document.createElement('li');
      li.className = 'cv2-room';
      const info = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'cv2-room-name';
      name.textContent = room.name;
      const meta = document.createElement('div');
      meta.className = 'cv2-room-meta';
      meta.textContent = `${formatTime(room.endsAt)} まで ・ ${room.seatsUsed}/${room.seatsMax} 席`;
      info.append(name, meta);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = room.seatsUsed >= room.seatsMax ? '満席' : '入室';
      button.addEventListener('click', () => openJoin(room));
      li.append(info, button);
      roomsList.append(li);
    }
    // 選択中のルームが一覧から消えたら入室フォームを閉じる
    if (selectedRoom && !rooms.some((r) => r.id === selectedRoom.id)) closeJoin();
  }

  function openJoin(room) {
    selectedRoom = room;
    joinName.textContent = room.name;
    joinPassword.value = '';
    show(joinError, '');
    joinForm.hidden = false;
    joinPassword.focus();
  }

  function closeJoin() {
    selectedRoom = null;
    joinForm.hidden = true;
    joinPassword.value = '';
    show(joinError, '');
  }

  joinForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!selectedRoom) return;
    const password = joinPassword.value.trim();
    if (!password) return show(joinError, messageFor('PASSWORD_REQUIRED'));
    joinSubmit.disabled = true;
    show(joinError, '');
    const code = await onJoin(selectedRoom, password); // 成功なら null
    joinSubmit.disabled = false;
    if (code) show(joinError, messageFor(code));
  });
  el('cv2-join-cancel').addEventListener('click', closeJoin);

  createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    show(createDone, '');
    const name = createName.value.trim();
    const password = createPassword.value.trim();
    const duration = createDuration.value.trim();
    // ブラウザ側の事前確認（サーバーでも同じ確認をする）
    let code = null;
    if (!name) code = 'INVALID_NAME';
    else if (length(name) > limits.nameMax) code = 'NAME_TOO_LONG';
    else if (!password) code = 'PASSWORD_REQUIRED';
    else if (length(password) < limits.passwordMin || length(password) > limits.passwordMax) code = 'INVALID_PASSWORD';
    else if (!/^[0-9]+$/.test(duration) || Number(duration) < limits.durationMin || Number(duration) > limits.durationMax) code = 'INVALID_DURATION';
    if (code) return show(createError, messageFor(code));

    createSubmit.disabled = true;
    show(createError, '');
    const result = await onCreate({ name, password, durationMinutes: Number(duration) });
    createSubmit.disabled = false;
    if (result.code) {
      show(createError, messageFor(result.code));
    } else {
      createName.value = '';
      createPassword.value = '';
      createDuration.value = '';
      show(createDone, `「${result.room.name}」を作成しました（${formatTime(result.room.endsAt)} まで）。一覧から入室してください。`);
    }
  });

  return { render, closeJoin };
}
