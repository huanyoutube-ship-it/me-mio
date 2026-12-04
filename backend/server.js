import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importThread } from "./threads.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      mediaSrc: ["'self'", "blob:", "data:", "https:"],
      connectSrc: ["'self'", "https://graph.facebook.com"],
      objectSrc: ["'none'"],
      frameAncestors: ["'self'"]
    }
  }
}));
app.use(express.json({ limit: "1mb" }));

const importLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Bạn thao tác quá nhanh. Hãy thử lại sau." }
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: "Threads → Video API" });
});

app.post("/api/threads/import", importLimiter, async (req, res) => {
  try {
    const result = await importThread(req.body?.url);
    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message || "Không thể nhập link Threads." });
  }
});

app.use(express.static(path.join(__dirname, "../public")));
app.get("/{*splat}", (_req, res) => {
  res.sendFile(path.join(__dirname, "../public/index.html"));
});

app.listen(PORT, () => {
  console.log(`Threads → Video đang chạy tại http://localhost:${PORT}`);
});
