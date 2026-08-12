import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_MS,
  createSessionToken,
  verifyGoogleIdToken,
  verifySessionToken,
} from "./auth.js";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env.local"));
} catch {
  // .env.localが無い場合(本番はプラットフォームの環境変数を使う)は無視
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT) || 8080;

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());

app.use((_req, res, next) => {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  next();
});

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const user = verifySessionToken(req.cookies?.[SESSION_COOKIE]);
  if (!user) {
    res.status(401).json({ error: "ログインが必要です" });
    return;
  }
  (req as Request & { user: typeof user }).user = user;
  next();
}

app.post("/api/auth/google", async (req, res) => {
  try {
    const { idToken } = req.body ?? {};
    if (!idToken || typeof idToken !== "string") {
      res.status(400).json({ error: "idTokenが必要です" });
      return;
    }
    const user = await verifyGoogleIdToken(idToken);
    if (!user) {
      res.status(403).json({ error: "@kekkyoku.comアカウントでログインしてください" });
      return;
    }
    res.cookie(SESSION_COOKIE, createSessionToken(user), {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_MS,
    });
    res.json({ user });
  } catch (err) {
    console.error("[auth/google]", err);
    res.status(500).json({ error: "認証処理に失敗しました" });
  }
});

app.get("/api/auth/me", (req, res) => {
  res.json({ user: verifySessionToken(req.cookies?.[SESSION_COOKIE]) });
});

app.post("/api/auth/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE);
  res.json({ ok: true });
});

app.post("/api/generate-clips", requireAuth, async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set");

    const { context, count, videoTimeRange, videoDuration, targetClipDuration } = req.body ?? {};

    const clipSchema: Schema = {
      type: Type.OBJECT,
      properties: {
        clips: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: "A catchy, viral-optimized title for the clip (Japanese)" },
              startTime: { type: Type.STRING, description: "Start timestamp format MM:SS" },
              endTime: { type: Type.STRING, description: "End timestamp format MM:SS" },
              duration: { type: Type.STRING, description: "Duration in seconds" },
              reason: { type: Type.STRING, description: "Why this clip is interesting (Japanese)" },
              viralityScore: { type: Type.INTEGER, description: "Score from 1-100 based on engagement potential" },
            },
            required: ["title", "startTime", "endTime", "duration", "reason", "viralityScore"],
          },
        },
      },
    };

    const durationMinutes = Math.floor(videoDuration / 60);
    const durationSeconds = Math.floor(videoDuration % 60);

    const prompt = `
      You are an expert video editor specializing in "Kirinuki" (viral clipped videos) for YouTube Shorts and TikTok.

      Task: Create ${count} distinct viral clip ideas based on the provided context/transcript of a video.

      Video Information:
      - Total Duration: ${durationMinutes} minutes ${durationSeconds} seconds.
      - User Focus Range: ${videoTimeRange || "Entire video"}.

      CRITICAL: Do not generate timestamps that exceed the total video duration.

      The context provided by the user (Description/Transcript):
      "${context}"

      If the context is sparse, infer generic high-engagement segments typical for this type of content (e.g., "Funny moment", "Sudden realization", "Intense debate") but ensure they fit loosely within the likely structure of such a video.

      Requirements:
      1. Titles must be click-baity and in Japanese.
      2. Segments should be approximately ${targetClipDuration} seconds long (allow +/- 5-10 seconds variance for better cuts).
      3. Return exactly ${count} clips.
      4. Virality score should be realistic (mix of high and medium).
    `;

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents: prompt,
      config: { responseMimeType: "application/json", responseSchema: clipSchema },
    });

    const parsed = JSON.parse(response.text || "{}");
    const clips = (parsed.clips || []).map((clip: Record<string, unknown>, index: number) => ({
      ...clip,
      id: `clip-${Date.now()}-${index}`,
    }));
    res.json({ clips });
  } catch (err) {
    console.error("[generate-clips]", err);
    res.status(500).json({ error: err instanceof Error ? err.message : "AI分析に失敗しました" });
  }
});

app.post("/api/resolve-youtube", requireAuth, (req, res) => {
  const { url } = req.body ?? {};
  if (!url || typeof url !== "string") {
    res.status(400).json({ error: "urlが必要です" });
    return;
  }

  const ytdlpPath = path.join(__dirname, "..", "bin", "yt-dlp");
  const format = "best[height<=1080][ext=mp4]/best[height<=1080]/best";
  const child = spawn(ytdlpPath, ["-f", format, "-o", "-", "--", url], {
    stdio: ["ignore", "pipe", "pipe"],
  });

  res.setHeader("Content-Type", "video/mp4");

  let dataStarted = false;
  child.stdout.on("data", () => {
    dataStarted = true;
  });
  child.stdout.pipe(res);

  child.stderr.on("data", (chunk) => {
    console.error("[yt-dlp]", chunk.toString());
  });

  child.on("error", (err) => {
    console.error("[yt-dlp spawn]", err);
    if (!res.headersSent) res.status(500).json({ error: "yt-dlpの起動に失敗しました" });
  });

  child.on("exit", (code) => {
    if (code !== 0 && !dataStarted && !res.headersSent) {
      res.status(500).json({ error: `動画の取得に失敗しました(code ${code})` });
    }
  });

  // req.on("close")はリクエストボディの受信完了時にも発火してしまうため使わない。
  // レスポンス(=コネクション)が閉じた時のみ子プロセスを終了させる。
  res.on("close", () => {
    if (!child.killed) child.kill();
  });
});

const distPath = path.join(__dirname, "..", "dist");
app.use(express.static(distPath));
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    res.status(404).json({ error: "not found" });
    return;
  }
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, () => {
  console.log(`[MovieCut] server listening on port ${PORT}`);
});
