import { randomUUID } from 'crypto';
import type { Server, Socket } from 'socket.io';
import { ChatV2Error, toPublicCode, logChatV2Error } from './lib/errors';
import { detectEndedRooms } from './services/roomService';
import { join, rejoin, leave, assertMembership, type Membership } from './services/membershipService';
import { getHistory, postMessage, getNewMessages, getLatestMessageId } from './services/messageService';
import type { ChatV2Message } from './models/messageModel';

const END_CHECK_INTERVAL_MS = 5_000; // ルーム終了の検知
const SYNC_INTERVAL_MS = 2_000;      // 複数台の新着同期（DB）

type Ack = (response: Record<string, unknown>) => void;
const reply = (ack: unknown, response: Record<string, unknown>): void => {
  if (typeof ack === 'function') (ack as Ack)(response);
};

const roomKey = (roomId: number): string => `room:${roomId}`;

// 受け取った引数を「本文」と「ack」に分ける。本文なしで送られた場合は最初の引数が ack になるため、最後の引数が関数ならそれを ack とする
function splitArgs(args: unknown[]): { payload: unknown; ack: unknown } {
  const last = args[args.length - 1];
  if (typeof last === 'function') return { payload: args.length > 1 ? args[0] : undefined, ack: last };
  return { payload: args[0], ack: undefined };
}

// 接続元IP（Vercelではx-forwarded-forの先頭）。試行制限のキーに使い、保存時はハッシュにする
function clientIpOf(socket: Socket): string {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  return first || socket.handshake.address || 'unknown';
}

// /chat-v2 名前空間のイベントの入口と、接続ごとの状態・定期処理
export function initChatV2(io: Server): void {
  const nsp = io.of('/chat-v2');
  const instanceId = randomUUID().slice(0, 8);           // インスタンスの識別（ack・ログに出す）
  const members = new Map<string, { seatId: number; roomId: number }>(); // socket.id → 席（このサーバーで入室中）
  const busy = new Set<string>();                         // 入室処理中の socket.id
  const emittedIds = new Set<number>();
  let lastSyncedId: number | null = null;

  const broadcast = (message: ChatV2Message): void => {
    emittedIds.add(message.id);
    if (emittedIds.size > 2000) {
      const oldest = emittedIds.values().next().value;
      if (oldest !== undefined) emittedIds.delete(oldest);
    }
    nsp.to(roomKey(message.roomId)).emit('message:new', message);
  };

  getLatestMessageId().then((id) => { if (lastSyncedId === null) lastSyncedId = id; })
    .catch((error) => logChatV2Error('sync-init', error, instanceId));

  // ルームから外す（席はDBに残す／解放は呼び出し側）
  const detach = async (socket: Socket): Promise<void> => {
    const member = members.get(socket.id);
    if (!member) return;
    members.delete(socket.id);
    await socket.leave(roomKey(member.roomId));
  };

  nsp.on('connection', (socket: Socket) => {
    const clientIp = clientIpOf(socket);

    // 入室許可後：Socket.IOのルームに参加させ、最新20件を返す
    const attach = async (membership: Membership): Promise<Record<string, unknown>> => {
      members.set(socket.id, { seatId: membership.seatId, roomId: membership.roomId });
      await socket.join(roomKey(membership.roomId));
      const messages = await getHistory(membership.roomId);
      return {
        ok: true,
        instanceId,
        room: { id: membership.roomId, name: membership.roomName, endsAt: membership.endsAt },
        messages,
      };
    };

    const handleEntry = async (kind: 'join' | 'rejoin', payload: unknown, ack: unknown): Promise<void> => {
      if (members.has(socket.id) || busy.has(socket.id)) return reply(ack, { ok: false, code: 'ALREADY_IN_ROOM' });
      busy.add(socket.id);
      try {
        const membership = kind === 'join' ? await join(payload, clientIp) : await rejoin(payload);
        if (!socket.connected) {
          // 入室処理中に切断：新しく作った席はトークンを渡せないため解放する
          if (kind === 'join') await leave(membership.seatId);
          return;
        }
        const response = await attach(membership);
        if ('token' in membership) response.token = membership.token;
        reply(ack, response);
      } catch (error) {
        await detach(socket).catch(() => undefined);
        if (!(error instanceof ChatV2Error)) logChatV2Error(`room-${kind}`, error, instanceId);
        reply(ack, { ok: false, code: toPublicCode(error) });
      } finally {
        busy.delete(socket.id);
      }
    };

    socket.on('room:join', (...args: unknown[]) => { const { payload, ack } = splitArgs(args); return handleEntry('join', payload, ack); });
    socket.on('room:rejoin', (...args: unknown[]) => { const { payload, ack } = splitArgs(args); return handleEntry('rejoin', payload, ack); });

    // 明示退出：席を解放してルームから外す
    socket.on('room:leave', async (...args: unknown[]) => {
      const { ack } = splitArgs(args);
      const member = members.get(socket.id);
      try {
        if (member) await leave(member.seatId);
        await detach(socket);
        reply(ack, { ok: true });
      } catch (error) {
        logChatV2Error('room-leave', error, instanceId);
        reply(ack, { ok: false, code: toPublicCode(error) });
      }
    });

    // 投稿：入室資格の確認 → 検証 → 保存 → 同じルームへ配信
    socket.on('message:send', async (...args: unknown[]) => {
      const { payload, ack } = splitArgs(args);
      const member = members.get(socket.id);
      if (!member) return reply(ack, { ok: false, code: 'NOT_IN_ROOM' });
      try {
        await assertMembership(member.seatId, member.roomId);
        const message = await postMessage(member.roomId, payload); // 保存先は席のルーム
        broadcast(message);
        reply(ack, { ok: true, id: message.id });
      } catch (error) {
        const code = toPublicCode(error, 'SAVE_FAILED');
        if (code === 'ROOM_ENDED') {
          await detach(socket).catch(() => undefined);
          socket.emit('room:ended', { roomId: member.roomId });
        }
        if (!(error instanceof ChatV2Error)) logChatV2Error('message-send', error, instanceId);
        reply(ack, { ok: false, code });
      }
    });

    // 切断：席はDBに残す（明示退出・ルーム終了まで保持）。このサーバーの状態からだけ外す
    socket.on('disconnect', () => {
      members.delete(socket.id);
      busy.delete(socket.id);
    });
  });

  // ルーム終了の検知：入室中の接続へ通知してルームから外し、終了ルームの席を解放
  let tick = 0;
  setInterval(async () => {
    tick += 1;
    const roomIds = [...new Set([...members.values()].map((m) => m.roomId))];
    if (roomIds.length === 0 && tick % 6 !== 0) return; // 入室者がいなければ30秒ごとに席の解放だけ
    try {
      const ended = await detectEndedRooms(roomIds);
      for (const roomId of ended) {
        nsp.to(roomKey(roomId)).emit('room:ended', { roomId });
        for (const [socketId, member] of members) {
          if (member.roomId !== roomId) continue;
          members.delete(socketId);
          nsp.sockets.get(socketId)?.leave(roomKey(roomId));
        }
      }
    } catch (error) {
      logChatV2Error('end-check', error, instanceId);
    }
  }, END_CHECK_INTERVAL_MS).unref();

  // 複数台の同期：入室者がいるルームの新着をDBから取得し、未配信のものを配信
  let syncing = false;
  setInterval(async () => {
    if (syncing || members.size === 0) return;
    syncing = true;
    try {
      if (lastSyncedId === null) {
        lastSyncedId = await getLatestMessageId();
        return;
      }
      const roomIds = [...new Set([...members.values()].map((m) => m.roomId))];
      for (const message of await getNewMessages(roomIds, lastSyncedId)) {
        lastSyncedId = Math.max(lastSyncedId, message.id);
        if (!emittedIds.has(message.id)) broadcast(message);
      }
    } catch (error) {
      logChatV2Error('sync', error, instanceId);
    } finally {
      syncing = false;
    }
  }, SYNC_INTERVAL_MS).unref();
}
