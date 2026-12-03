import { validateMessageInput } from '../lib/validation';
import { ChatV2Error } from '../lib/errors';
import {
  insertMessage,
  selectLatestMessages,
  selectMessagesAfter,
  selectMaxMessageId,
  type ChatV2Message,
} from '../models/messageModel';

// 会話：入力検証・保存・履歴・複数台の新着

export function getHistory(roomId: number): Promise<ChatV2Message[]> {
  return selectLatestMessages(roomId);
}

// 保存（保存先ルームは呼び出し側が席から決めたもの）
export async function postMessage(roomId: number, payload: unknown): Promise<ChatV2Message> {
  const input = validateMessageInput(payload);
  try {
    return await insertMessage(roomId, input.username, input.comment);
  } catch (error) {
    if (error instanceof ChatV2Error) throw error;
    throw new ChatV2Error('SAVE_FAILED');
  }
}

export const getNewMessages = selectMessagesAfter;
export const getLatestMessageId = selectMaxMessageId;
