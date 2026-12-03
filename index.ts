import http from 'http';
import express, { Request, Response } from 'express';
import path from 'path';
import { pool } from './db'; // DB設定を読み込み
import { todoRouter } from './src/apps/todo/todoRouter'; // TODO API
import { todoV2Router } from './src/apps/todo/v2/todoV2Router'; // TODO API V2
import { aiRouter } from './src/apps/ai/aiRouter'; // AI質問API
import { aiV2Router } from './src/apps/ai/v2/aiV2Router'; // AI対話API V2
import { chatRouter } from './src/apps/chat/chatRouter'; // チャット画面
import { initChat } from './src/apps/chat/chatService'; // チャット（Socket.IO）
import { chatV2Router } from './src/apps/chat_v2/chatV2Router'; // チャットV2（ルーム）
import { initChatV2 } from './src/apps/chat_v2/chatV2Socket'; // チャットV2（Socket.IO /chat-v2）

const app = express(); // Expressアプリケーションを作成
const port: number = 3000; // ローカルで使用するポート番号

// ------------------------------
// Expressの基本設定
// ------------------------------
app.use(express.urlencoded({ extended: true })); // フォームから送信されたデータを受け取れるようにする
app.use(express.static(path.join(process.cwd(), 'public'), { redirect: false })); // CSSや画像などの静的ファイルを公開する（/todo と public/todo/ が重なるため、フォルダーへのリダイレクトを無効化）
app.set('view engine', 'ejs'); // テンプレートエンジンにEJSを設定
app.set('views', path.join(process.cwd(), 'views')); // EJSファイルを保存するフォルダーを指定

// ------------------------------
// ルーティング
// ------------------------------
// 「/」にアクセスされたときの処理
app.get('/', (req: Request, res: Response): void => {
  // 既存の「Hello World!」表示は残し、各アプリへのリンクを追加
  res.send('Hello World!<p><a href="/todo">TODO</a> | <a href="/todo-v2">TODO V2</a> | <a href="/ai">AIに質問する</a> | <a href="/ai/v2">AIと対話する V2</a> | <a href="/chat">チャット</a> | <a href="/chat/v2/">チャットV2（ルーム）</a></p>');
});

// DB接続確認
app.get('/api/db-check', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query('SELECT 1 AS connection_test');
    res.json({
      status: 'ok',
      database: result.rows[0].connection_test === 1 ? 'connected' : 'error',
    });
  } catch (error) {
    console.error('DB接続確認に失敗しました', error);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

// TODO画面（/todo）
app.get('/todo', (_req: Request, res: Response): void => {
  res.render('todo/index');
});

// TODO API（/api/v1/todos）
app.use('/api/v1/todos', todoRouter);

// TODO V2画面（/todo-v2）
app.get('/todo-v2', (_req: Request, res: Response): void => {
  res.render('todo-v2/index');
});

// TODO API V2（/api/v2/todos）
app.use('/api/v2/todos', todoV2Router);

// AI質問画面（/ai）
app.get(['/ai', '/ai/'], (_req: Request, res: Response): void => {
  res.sendFile(path.join(process.cwd(), 'public', 'ai', 'index.html'));
});

// チャット画面（/chat）
app.use(chatRouter);

// チャットV2（/chat/v2、/api/chat/v2）
app.use(chatV2Router);

// AI対話画面 V2（/ai/v2）
app.get(['/ai/v2', '/ai/v2/'], (_req: Request, res: Response): void => {
  res.sendFile(path.join(process.cwd(), 'public', 'ai', 'v2', 'index.html'));
});

// AI対話API V2（/api/ai/v2）※V1の /api/ai より前に登録し、V1の404に吸い込まれないようにする
app.use('/api/ai/v2', aiV2Router);

// AI質問API（/api/ai）
app.use('/api/ai', aiRouter);

// ------------------------------
// サーバー起動
// ------------------------------
// Socket.IOを同じHTTPサーバーに組み込む（同じポートで二重に待機しない）
const httpServer = http.createServer(app);
const io = initChat(httpServer);
initChatV2(io); // V2は名前空間 /chat-v2 を使い、V1と分ける

const listenPort: number = Number(process.env.PORT) || port; // 2台での確認用にPORTで変更可能
httpServer.listen(listenPort, (): void => {
  console.log(`Server started: http://localhost:${listenPort}`);
});
