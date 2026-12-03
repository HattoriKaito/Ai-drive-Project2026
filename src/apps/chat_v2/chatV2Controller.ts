import { Request, Response } from 'express';
import { listRooms, createRoom } from './services/roomService';
import { ChatV2Error, toPublicCode, logChatV2Error, type ChatV2ErrorCode } from './lib/errors';
import { NAME_MAX, PASSWORD_MIN, PASSWORD_MAX, DURATION_MIN, DURATION_MAX, USERNAME_MAX, COMMENT_MAX } from './lib/validation';

const STATUS: Partial<Record<ChatV2ErrorCode, number>> = {
  INVALID_NAME: 400, NAME_TOO_LONG: 400, PASSWORD_REQUIRED: 400, INVALID_PASSWORD: 400, INVALID_DURATION: 400,
  ROOM_LIMIT_REACHED: 409, ROOM_NAME_TAKEN: 409, DB_UNAVAILABLE: 503,
};

export function sendError(res: Response, code: ChatV2ErrorCode): void {
  res.status(STATUS[code] ?? 500).json({ success: false, error: { code } });
}

// GET /chat/v2/：画面（入力の上限を渡す）
export function showChatV2(_req: Request, res: Response): void {
  res.render('chat_v2/index', {
    limits: { NAME_MAX, PASSWORD_MIN, PASSWORD_MAX, DURATION_MIN, DURATION_MAX, USERNAME_MAX, COMMENT_MAX },
  });
}

// GET /api/chat/v2/rooms：開催中のルーム一覧
export async function getRooms(_req: Request, res: Response): Promise<void> {
  try {
    res.status(200).json({ success: true, items: await listRooms(), serverTime: new Date().toISOString() });
  } catch (error) {
    logChatV2Error('list-rooms', error);
    sendError(res, toPublicCode(error));
  }
}

// POST /api/chat/v2/rooms：作成
export async function postRoom(req: Request, res: Response): Promise<void> {
  try {
    res.status(201).json({ success: true, item: await createRoom(req.body) });
  } catch (error) {
    if (!(error instanceof ChatV2Error)) logChatV2Error('create-room', error);
    sendError(res, toPublicCode(error));
  }
}
