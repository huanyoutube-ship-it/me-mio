import express from "express";
import path from "path";
import os from "os";
import fs from "fs/promises";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
import ffmpegPath from "ffmpeg-static";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { importThread } from "./threads.js";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "1mb" }));

const VOICE_PRESETS = {
  // Nhóm giọng Nữ (6 phong cách)
  nu_review:    { engine: "edge", voice: "vi-VN-HoaiMyNeural",  rate: "+16%", pitch: "+6Hz" },
  nu_sachnoi:   { engine: "edge", voice: "vi-VN-HoaiMyNeural",  rate: "-10%", pitch: "-6Hz" },
  nu_quangcao:  { engine: "edge", voice: "vi-VN-HoaiMyNeural",  rate: "+10%", pitch: "+14Hz" },
  nu_tunhien:   { engine: "edge", voice: "vi-VN-HoaiMyNeural" },
  nu_tre:       { engine: "edge", voice: "vi-VN-HoaiMyNeural",  rate: "+12%", pitch: "+22Hz" },
  nu_kechuyen:  { engine: "edge", voice: "vi-VN-HoaiMyNeural",  rate: "-14%", pitch: "-12Hz" },
  // Nhóm giọng Nam (5 phong cách)
  nam_quangcao: { engine: "edge", voice: "vi-VN-NamMinhNeural", rate: "+14%", pitch: "+10Hz" },
  nam_sachnoi:  { engine: "edge", voice: "vi-VN-NamMinhNeural", rate: "-10%", pitch: "-10Hz" },
  nam_tunhien:  { engine: "edge", voice: "vi-VN-NamMinhNeural" },
  nam_review:   { engine: "edge", voice: "vi-VN-NamMinhNeural", rate: "+18%", pitch: "+4Hz" },
  nam_kechuyen: { engine: "edge", voice: "vi-VN-NamMinhNeural", rate: "-14%", pitch: "-18Hz" },
  // Chị Google
  google_vi:    { engine: "google", lang: "vi" },
  // Tương thích tên cũ
  hoaimy:       { engine: "edge", voice: "vi-VN-HoaiMyNeural" },
  hoaimy_fast:  { engine: "edge", voice: "vi-VN-HoaiMyNeural",  rate: "+16%", pitch: "+6Hz" },
  hoaimy_soft:  { engine: "edge", voice: "vi-VN-HoaiMyNeural",  rate: "-10%", pitch: "-6Hz" },
  namminh:      { engine: "edge", voice: "vi-VN-NamMinhNeural" },
  namminh_deep: { engine: "edge", voice: "vi-VN-NamMinhNeural", rate: "-14%", pitch: "-18Hz" }
};

function escapeXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function splitTextChunks(text, maxLen = 170) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?…,:;\n])\s+/);
  const chunks = [];
  let current = "";

  for (const part of sentences) {
    if (part.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      const words = part.split(/\s+/);
      let piece = "";
      for (const word of words) {
        const next = piece ? `${piece} ${word}` : word;
        if (next.length > maxLen && piece) {
          chunks.push(piece);
          piece = word;
        } else {
          piece = next;
        }
      }
      if (piece) chunks.push(piece);
    } else {
      const next = current ? `${current} ${part}` : part;
      if (next.length > maxLen && current) {
        chunks.push(current);
        current = part;
      } else {
        current = next;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function synthesizeGoogleTTS(text) {
  const chunks = splitTextChunks(text, 170);
  const buffers = [];
  for (const chunk of chunks) {
    const url = new URL("https://translate.googleapis.com/translate_tts");
    url.searchParams.set("ie", "UTF-8");
    url.searchParams.set("client", "gtx");
    url.searchParams.set("tl", "vi");
    url.searchParams.set("q", chunk);

    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
      },
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw new Error(`Google TTS lỗi HTTP ${res.status}`);
    buffers.push(Buffer.from(await res.arrayBuffer()));
  }
  return Buffer.concat(buffers);
}

async function synthesizeEdgeTTS(text, preset) {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 12000, synthesisTimeoutMs: 25000 });
  const format = OUTPUT_FORMAT?.AUDIO_24KHZ_48KBITRATE_MONO_MP3 || "audio-24khz-48kbitrate-mono-mp3";
  await tts.setMetadata(preset.voice, format);

  const prosody = {};
  if (preset.rate) prosody.rate = preset.rate;
  if (preset.pitch) prosody.pitch = preset.pitch;

  const streamObj = Object.keys(prosody).length
    ? tts.toStream(escapeXml(text), prosody)
    : tts.toStream(escapeXml(text));
  const audioStream = streamObj?.audioStream || streamObj;

  return await new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      try {
        if (typeof tts.close === "function") tts.close();
      } catch {}
    };
    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const buf = Buffer.concat(chunks);
      if (!buf.length) reject(new Error("Edge TTS trả về âm thanh trống"));
      else resolve(buf);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const timer = setTimeout(() => fail(new Error("Edge TTS quá thời gian chờ")), 20000);
    audioStream.on("data", (d) => chunks.push(Buffer.from(d)));
    audioStream.on("end", finish);
    audioStream.on("close", finish);
    audioStream.on("error", fail);
  });
}

app.get("/healthz", (_req, res) => {
  res.status(200).send("ok");
});


const ALLOWED_MEDIA_SUFFIXES = [
  ".cdninstagram.com",
  ".fbcdn.net",
  ".threads.net",
  ".threads.com"
];

app.get("/api/media-proxy", async (req, res) => {
  try {
    const rawUrl = String(req.query?.url || "").trim();
    const target = new URL(rawUrl);
    const host = target.hostname.toLowerCase();
    const allowed =
      target.protocol === "https:" &&
      ALLOWED_MEDIA_SUFFIXES.some((s) => host === s.slice(1) || host.endsWith(s));
    if (!allowed) {
      return res.status(400).send("URL không hợp lệ.");
    }
    const upstream = await fetch(target, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
        "Referer": "https://www.threads.com/"
      },
      signal: AbortSignal.timeout(15000)
    });
    if (!upstream.ok) return res.status(upstream.status).send("Không tải được ảnh.");
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(buf);
  } catch {
    res.status(500).send("Lỗi tải media.");
  }
});

app.post("/api/threads/import", async (req, res) => {
  try {
    const data = await importThread(req.body?.url);
    res.json(data);
  } catch (error) {
    res.status(400).json({ error: error.message || "Không nhập được bài đăng." });
  }
});

app.post("/api/tts", async (req, res) => {
  try {
    const text = String(req.body?.text || "").trim().slice(0, 1500);
    if (!text) return res.status(400).json({ error: "Hãy nhập nội dung Post trước khi tạo giọng." });

    const presetKey = req.body?.voice || "nu_review";
    const preset = VOICE_PRESETS[presetKey] || VOICE_PRESETS.nu_review;

    let audioBuffer;
    let engineUsed = preset.engine;
    if (preset.engine === "google") {
      audioBuffer = await synthesizeGoogleTTS(text);
    } else {
      try {
        audioBuffer = await synthesizeEdgeTTS(text, preset);
      } catch (edgeErr) {
        console.error("[Edge TTS fallback to Google]:", edgeErr?.message || edgeErr);
        engineUsed = "google-fallback";
        audioBuffer = await synthesizeGoogleTTS(text);
      }
    }

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("X-TTS-Engine", engineUsed);
    res.send(audioBuffer);
  } catch (error) {
    res.status(500).json({ error: error.message || "Không tạo được giọng đọc AI." });
  }
});


app.post(
  "/api/convert-mp4",
  express.raw({ type: () => true, limit: "80mb" }),
  async (req, res) => {
    if (!ffmpegPath) {
      return res.status(500).json({ error: "Máy chủ chưa có FFmpeg." });
    }
    const body = req.body;
    if (!Buffer.isBuffer(body) || !body.length) {
      return res.status(400).json({ error: "Không nhận được dữ liệu video." });
    }
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const inPath = path.join(os.tmpdir(), `tv_in_${stamp}.bin`);
    const outPath = path.join(os.tmpdir(), `tv_out_${stamp}.mp4`);
    try {
      await fs.writeFile(inPath, body);
      await execFileAsync(
        ffmpegPath,
        [
          "-y",
          "-i", inPath,
          "-r", "30",
          "-vsync", "cfr",
          "-c:v", "libx264",
          "-profile:v", "main",
          "-level", "4.0",
          "-preset", "ultrafast",
          "-crf", "23",
          "-pix_fmt", "yuv420p",
          "-c:a", "aac",
          "-ar", "44100",
          "-ac", "2",
          "-b:a", "128k",
          "-movflags", "+faststart",
          outPath
        ],
        { timeout: 90000, maxBuffer: 10 * 1024 * 1024 }
      );
      const mp4Buf = await fs.readFile(outPath);
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Disposition", 'attachment; filename="threads-video.mp4"');
      res.send(mp4Buf);
    } catch (error) {
      console.error("[convert-mp4 error]:", error?.message || error);
      res.status(500).json({ error: "Không chuyển đổi được sang MP4 chuẩn." });
    } finally {
      await fs.unlink(inPath).catch(() => {});
      await fs.unlink(outPath).catch(() => {});
    }
  }
);

app.use(express.static(path.join(__dirname, "../public")));
app.get("/{*splat}", (_req, res) => {
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Threads -> Video đang chạy tại http://0.0.0.0:${PORT}`);
});
