// 開発用サーバー。ページを読み込むたびに組み立て直すので，保存 → 再読み込みで変更が反映される。
import http from 'node:http';
import { buildHtml } from './build.mjs';

const port = Number(process.env.PORT) || 5173;

http.createServer(async (req, res) => {
  if (new URL(req.url, 'http://localhost').pathname !== '/') {
    res.writeHead(404).end();
    return;
  }
  try {
    const html = await buildHtml({ sourcemap: true });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(`ビルドに失敗しました\n\n${e.message}`);
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/ で確認できます（Ctrl+C で終了）`));
