// yt-dlpのスタンドアロンバイナリ(Python同梱、実行時にPythonランタイム不要)を
// GitHub Releasesから直接ダウンロードする。npm postinstallで実行され、
// ローカル開発・Railway等のデプロイ先の両方で同じ方式を使うことで
// 環境差異(pythonコマンドの有無等)を回避する。
import { existsSync, mkdirSync, chmodSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const binDir = path.join(__dirname, "..", "bin");
const binName = process.platform === "darwin" ? "yt-dlp_macos" : "yt-dlp";
const destPath = path.join(binDir, "yt-dlp");
const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${binName}`;

async function main() {
  if (existsSync(destPath)) {
    console.log("[setup-ytdlp] already present, skipping download");
    return;
  }
  if (!existsSync(binDir)) mkdirSync(binDir, { recursive: true });

  console.log(`[setup-ytdlp] downloading ${url}`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok || !res.body) {
    throw new Error(`[setup-ytdlp] failed to download yt-dlp: ${res.status}`);
  }
  await pipeline(res.body, createWriteStream(destPath));
  chmodSync(destPath, 0o755);
  console.log(`[setup-ytdlp] saved to ${destPath}`);
}

main().catch((err) => {
  console.error(err);
  // ビルド自体は止めない(YouTube機能が使えないだけで他機能は動作させたいため)
  process.exitCode = 0;
});
