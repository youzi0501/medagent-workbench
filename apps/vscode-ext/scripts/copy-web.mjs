import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// 打包前把 webview 产物（apps/desktop 的 dist-vscode）复制进扩展的 web/，
// 使 .vsix 自带完整前端。
const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "desktop", "dist-vscode");
const dest = join(here, "..", "web");

if (!existsSync(join(src, "index.html"))) {
  console.error(`缺少 webview 产物：${src}\n请先在 apps/desktop 执行 pnpm build:vscode`);
  process.exit(1);
}
cpSync(src, dest, { recursive: true });
console.log(`webview 产物已复制 → ${dest}`);
