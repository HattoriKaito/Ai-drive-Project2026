import express, { Router, Request, Response, NextFunction } from 'express';
import { showChatV2, getRooms, postRoom, sendError } from './chatV2Controller';

export const chatV2Router = Router();

chatV2Router.get(['/chat/v2', '/chat/v2/'], showChatV2);                         // 画面
chatV2Router.get('/api/chat/v2/rooms', getRooms);                                 // 一覧
chatV2Router.post('/api/chat/v2/rooms', express.json({ limit: 4096 }), postRoom); // 作成

// /api/chat/v2 の不正なJSON・大きすぎる本文
chatV2Router.use('/api/chat/v2', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
  const type = (err as { type?: unknown })?.type;
  if (type === 'entity.parse.failed' || type === 'entity.too.large') return sendError(res, 'INVALID_NAME');
  next(err);
});
