const $ = (id) => document.getElementById(id);
const MAX_POSTS = 5;

const VOICE_OPTIONS = [
  { id: "nu_review", label: "Nữ — Review phim (Nhanh, cuốn)" },
  { id: "nu_sachnoi", label: "Nữ — Sách nói (Ấm, chậm rãi)" },
  { id: "nu_quangcao", label: "Nữ — Quảng cáo (Tươi sáng)" },
  { id: "nu_tunhien", label: "Nữ — Hoài My (Tự nhiên chuẩn)" },
  { id: "nu_tre", label: "Nữ — Gen Z (Trẻ trung, cao)" },
  { id: "nu_kechuyen", label: "Nữ — Kể chuyện đêm (Nhẹ, trầm)" },
  { id: "nam_quangcao", label: "Nam — Quảng cáo (Năng lượng)" },
  { id: "nam_sachnoi", label: "Nam — Sách nói (Trầm ấm)" },
  { id: "nam_tunhien", label: "Nam — Nam Minh (Tự nhiên chuẩn)" },
  { id: "nam_review", label: "Nam — Review phim (Nhanh, dứt khoát)" },
  { id: "nam_kechuyen", label: "Nam — Kể chuyện bí ẩn (Trầm sâu)" },
  { id: "google_vi", label: "Chị Google (TikTok / Shorts)" }
];

const BUILTIN_BG_OPTIONS = [
  { id: "parkour1", label: "Parkour 1 — Hang rêu & san hô (Mặc định)", url: "/parkour1.mp4" },
  { id: "parkour2", label: "Parkour 2 — Đảo đêm & dung nham", url: "/parkour2.mp4" },
  { id: "parkour3", label: "Parkour 3 — Đảo mây & hoa anh đào", url: "/parkour3.mp4" },
  { id: "none", label: "Nền tối trơn (không dùng video)", url: "" },
  { id: "custom", label: "Tự chọn video / ảnh nền từ máy...", url: "" }
];

const state = {
  posts: [],
  voiceMode: "single",
  singleVoice: null,
  voices: Array(MAX_POSTS).fill(null),
  voiceUrls: Array(MAX_POSTS).fill(null),
  music: Array(MAX_POSTS).fill(null),
  globalMusic: null,
  globalMusicUrl: null,
  voiceSpeed: 1.0,
  musicVolume: 0.3,
  media: Array(MAX_POSTS).fill(null),
  mediaUrls: Array(MAX_POSTS).fill(null),
  avatars: Array(MAX_POSTS).fill(null),
  avatarUrls: Array(MAX_POSTS).fill(null),
  bgPreset: "parkour1",
  bgFile: null,
  bgUrl: null,
  bgElement: null,
  bgDim: 0.2,
  starts: [0, 5, 10, 15, 20],
  activePreviewIndex: 0,
  cardScale: 1,
  cardOffsetY: 0,
  cardRadius: 34,
  cardTheme: "light",
  // CapCut-style editor state
  trimStart: 0,
  trimEnd: null,
  overlays: [],
  selectedOverlayId: null,
  editorOpen: false,
  editorPlaying: false,
  editorTime: 0,
  editorTab: "trim",
  editorRaf: 0,
  lastExportedFile: null,
  audioContext: null
};


// =========================================================
// TỰ ĐỘNG LƯU BẢN NHÁP VÀO MÁY (IndexedDB) - CHỐNG MẤT DỮ LIỆU KHI THOÁT CHROME
// =========================================================
const DRAFT_DB_NAME = "threads_video_autosave_v1";
const DRAFT_STORE = "drafts";
const DRAFT_KEY = "current";
let saveDraftTimer = 0;

function openDraftDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DRAFT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE)) {
        db.createObjectStore(DRAFT_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function fileToStorable(file) {
  if (!file) return null;
  return {
    blob: file,
    name: file.name || "file",
    type: file.type || "application/octet-stream",
    duration: file._duration || null
  };
}

function storableToFile(item) {
  if (!item || !item.blob) return null;
  const f = new File([item.blob], item.name || "file", { type: item.type || item.blob.type || "" });
  if (item.duration) f._duration = item.duration;
  return f;
}

async function saveDraftNow() {
  try {
    const db = await openDraftDb();
    const payload = {
      savedAt: Date.now(),
      posts: state.posts,
      voiceMode: state.voiceMode,
      voiceSpeed: state.voiceSpeed,
      musicVolume: state.musicVolume,
      bgPreset: state.bgPreset,
      bgDim: state.bgDim,
      starts: state.starts,
      cardScale: state.cardScale,
      cardOffsetY: state.cardOffsetY,
      cardRadius: state.cardRadius,
      cardTheme: state.cardTheme,
      trimStart: state.trimStart,
      trimEnd: state.trimEnd,
      caption: $("caption")?.value || "",
      threadUrl: $("threadUrl")?.value || "",
      singleVoice: fileToStorable(state.singleVoice),
      globalMusic: fileToStorable(state.globalMusic),
      bgFile: fileToStorable(state.bgFile),
      voices: state.voices.map(fileToStorable),
      music: state.music.map(fileToStorable),
      media: state.media.map(fileToStorable),
      avatars: state.avatars.map(fileToStorable),
      overlays: state.overlays.map((ov) => ({
        id: ov.id,
        name: ov.name,
        file: fileToStorable(ov.file),
        start: ov.start,
        end: ov.end,
        x: ov.x,
        y: ov.y,
        scale: ov.scale,
        radius: ov.radius
      }))
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DRAFT_STORE, "readwrite");
      tx.objectStore(DRAFT_STORE).put(payload, DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const badge = $("draftSaveBadge");
    if (badge) badge.textContent = "✓ Đã tự lưu nháp";
  } catch {
    // Ignore storage quota or private mode errors silently
  }
}

function scheduleSaveDraft() {
  clearTimeout(saveDraftTimer);
  saveDraftTimer = setTimeout(() => {
    saveDraftNow();
  }, 350);
}

async function clearDraftAndReset() {
  try {
    const db = await openDraftDb();
    await new Promise((resolve) => {
      const tx = db.transaction(DRAFT_STORE, "readwrite");
      tx.objectStore(DRAFT_STORE).delete(DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {}
  location.reload();
}

async function restoreDraftIfAny() {
  try {
    const db = await openDraftDb();
    const data = await new Promise((resolve) => {
      const tx = db.transaction(DRAFT_STORE, "readonly");
      const req = tx.objectStore(DRAFT_STORE).get(DRAFT_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    db.close();
    if (!data || !Array.isArray(data.posts) || !data.posts.length) return false;

    state.posts = data.posts;
    state.voiceMode = data.voiceMode || "single";
    state.voiceSpeed = Number(data.voiceSpeed) || 1.0;
    state.musicVolume = typeof data.musicVolume === "number" ? data.musicVolume : 0.3;
    state.bgPreset = data.bgPreset || "parkour1";
    state.bgDim = typeof data.bgDim === "number" ? data.bgDim : 0.2;
    state.starts = Array.isArray(data.starts) ? data.starts : [0, 5, 10, 15, 20];
    state.cardScale = Number(data.cardScale) || 1;
    state.cardOffsetY = Number(data.cardOffsetY) || 0;
    state.cardRadius = Number(data.cardRadius) || 34;
    state.cardTheme = data.cardTheme || "light";
    state.trimStart = Number(data.trimStart) || 0;
    state.trimEnd = data.trimEnd ?? null;

    if ($("caption")) $("caption").value = data.caption || "";
    if ($("threadUrl")) $("threadUrl").value = data.threadUrl || "";
    if ($("voiceMode")) $("voiceMode").value = state.voiceMode;
    if ($("singleVoiceBox")) $("singleVoiceBox").hidden = state.voiceMode !== "single";
    if ($("multiVoiceBox")) $("multiVoiceBox").hidden = state.voiceMode !== "multi";
    if ($("voiceSpeedMain")) $("voiceSpeedMain").value = String(state.voiceSpeed);
    if ($("voiceSpeedMainVal")) $("voiceSpeedMainVal").textContent = `${state.voiceSpeed.toFixed(2)}x`;
    if ($("musicVolMain")) $("musicVolMain").value = String(Math.round(state.musicVolume * 100));
    if ($("musicVolMainVal")) $("musicVolMainVal").textContent = `${Math.round(state.musicVolume * 100)}%`;
    if ($("bgPresetSelect")) $("bgPresetSelect").value = state.bgPreset;
    if ($("customBgWrap")) $("customBgWrap").hidden = state.bgPreset !== "custom";
    if ($("bgDimRange")) $("bgDimRange").value = String(Math.round(state.bgDim * 100));
    if ($("bgDimLabel")) $("bgDimLabel").textContent = `${Math.round(state.bgDim * 100)}%`;

    state.singleVoice = storableToFile(data.singleVoice);
    state.globalMusic = storableToFile(data.globalMusic);
    if (state.globalMusic) {
      state.globalMusicUrl = URL.createObjectURL(state.globalMusic);
      if ($("clearGlobalMusicBtn")) $("clearGlobalMusicBtn").hidden = false;
      if ($("globalMusicAudioWrap")) {
        $("globalMusicAudioWrap").innerHTML = `<audio controls src="${state.globalMusicUrl}" style="width:100%;height:36px;"></audio>`;
      }
    }

    state.bgFile = storableToFile(data.bgFile);
    if (state.bgFile && state.bgPreset === "custom") {
      state.bgUrl = URL.createObjectURL(state.bgFile);
      preloadMediaElement(state.bgFile, (el) => {
        state.bgElement = el;
        redrawAllPreviews();
      });
    } else if (state.bgPreset !== "none" && state.bgPreset !== "custom") {
      loadBuiltinBgVideo(state.bgPreset);
    }

    state.voices = (data.voices || []).map(storableToFile);
    state.voiceUrls = state.voices.map((f) => (f ? URL.createObjectURL(f) : null));
    state.voices.forEach((f, idx) => {
      if (f && state.voiceUrls[idx] && !f._duration) probeAudioDuration(f, state.voiceUrls[idx]);
    });

    state.music = (data.music || []).map(storableToFile);
    state.media = (data.media || []).map(storableToFile);
    state.mediaUrls = state.media.map((f) => (f ? URL.createObjectURL(f) : null));
    state.media.forEach((f) => {
      if (f) preloadMediaElement(f, () => redrawAllPreviews());
    });

    state.avatars = (data.avatars || []).map(storableToFile);
    state.avatarUrls = state.avatars.map((f) => (f ? URL.createObjectURL(f) : null));
    state.avatars.forEach((f) => {
      if (f) preloadMediaElement(f, () => redrawAllPreviews());
    });

    state.overlays = (data.overlays || []).map((ov) => {
      const f = storableToFile(ov.file);
      const url = f ? URL.createObjectURL(f) : null;
      const item = {
        id: ov.id,
        name: ov.name,
        file: f,
        url,
        element: null,
        start: ov.start,
        end: ov.end,
        x: ov.x,
        y: ov.y,
        scale: ov.scale,
        radius: ov.radius
      };
      if (f) preloadMediaElement(f, (img) => { item.element = img; redrawAllPreviews(); });
      return item;
    });

    renderAll();
    redrawAllPreviews();
    const badge = $("draftSaveBadge");
    if (badge) badge.textContent = "✓ Đã khôi phục bản nháp gần nhất";
    return true;
  } catch {
    return false;
  }
}

function mountDraftToolbar() {
  const postsEl = $("posts");
  if (!postsEl || $("draftToolbar")) return;
  const bar = document.createElement("div");
  bar.id = "draftToolbar";
  bar.style.cssText =
    "display:flex;justify-content:space-between;align-items:center;gap:8px;margin:8px 0 4px;padding:8px 12px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:12.5px;";
  bar.innerHTML = `
    <span id="draftSaveBadge" style="color:#065f46;font-weight:600;">💾 Tự động lưu nháp (thoát Chrome không mất)</span>
    <button type="button" id="resetDraftBtn" style="padding:5px 10px;border-radius:999px;font-size:12px;background:#ffffff;color:#b91c1c;border:1px solid #fecaca;">Làm mới từ đầu</button>
  `;
  postsEl.parentNode.insertBefore(bar, postsEl);
  $("resetDraftBtn").addEventListener("click", () => {
    if (confirm("Xoá bản nháp hiện tại để làm video mới từ đầu?")) {
      clearDraftAndReset();
    }
  });
}

document.addEventListener("input", () => scheduleSaveDraft(), true);
document.addEventListener("change", () => scheduleSaveDraft(), true);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveDraftNow();
});
window.addEventListener("pagehide", () => {
  saveDraftNow();
});

const defaultPost = (n) => ({
  user: `threads_user_${n}`,
  timeAgo: n === 1 ? "17 giờ" : "23 giờ",
  text: "",
  likes: "",
  replies: "",
  reposts: "",
  shares: "",
  mediaMode: "inside_card",
  voicePreset: n % 2 === 1 ? "nu_review" : "nam_quangcao"
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function extractUsernameFromUrl(urlStr, fallback) {
  const match = String(urlStr || "").match(/threads\.(?:com|net)\/@([^/?#]+)/i);
  return match && match[1] ? match[1] : fallback;
}

function activeCount() {
  return state.posts.length;
}

function formatClock(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function syncStartsFromMultiVoices() {
  const speed = Math.min(1.6, Math.max(1, Number(state.voiceSpeed) || 1));
  let t = 0;
  for (let i = 0; i < state.posts.length; i++) {
    state.starts[i] = Number(t.toFixed(2));
    const dur = state.voices[i]?._duration || 5;
    t += dur / speed;
  }
  renderTimings();
  if (state.editorOpen) refreshCapCutUI();
}

async function autoDetectSingleVoiceSplits(file) {
  if (!file || state.posts.length <= 1) return;
  const statusId = "singleSplitStatus";
  let statusEl = $(statusId);
  if (!statusEl && $("singleVoiceBox")) {
    statusEl = document.createElement("div");
    statusEl.id = statusId;
    statusEl.style.cssText = "font-size:12px;color:#2563eb;margin-top:6px;";
    $("singleVoiceBox").appendChild(statusEl);
  }
  if (statusEl) statusEl.textContent = "Đang phân tích âm thanh để tự tách mốc chuyển Post...";

  try {
    const tmpCtx = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await tmpCtx.decodeAudioData(await file.arrayBuffer());
    file._duration = buf.duration;
    const speed = Math.min(1.6, Math.max(1, Number(state.voiceSpeed) || 1));
    const data = buf.getChannelData(0);
    const sr = buf.sampleRate;
    const winSize = Math.floor(sr * 0.05); // 50ms windows
    const totalWins = Math.floor(data.length / winSize);

    // Compute RMS per 50ms window
    const rms = new Float32Array(totalWins);
    let maxRms = 0;
    for (let w = 0; w < totalWins; w++) {
      let sum = 0;
      const offset = w * winSize;
      for (let k = 0; k < winSize; k++) {
        const v = data[offset + k];
        sum += v * v;
      }
      const val = Math.sqrt(sum / winSize);
      rms[w] = val;
      if (val > maxRms) maxRms = val;
    }

    const threshold = Math.max(0.012, maxRms * 0.08);
    const pauses = [];
    let inSilence = false;
    let silStart = 0;
    for (let w = 0; w < totalWins; w++) {
      if (rms[w] < threshold) {
        if (!inSilence) {
          inSilence = true;
          silStart = w;
        }
      } else if (inSilence) {
        const lenSec = (w - silStart) * 0.05;
        const midSec = ((silStart + w) / 2) * 0.05;
        // Ignore silence at the very start or very end
        if (lenSec >= 0.25 && midSec > 0.6 && midSec < buf.duration - 0.6) {
          pauses.push({ mid: midSec, len: lenSec });
        }
        inSilence = false;
      }
    }

    const needed = state.posts.length - 1;
    let chosen = [];
    if (pauses.length >= needed) {
      // Pick the longest pauses, then sort chronologically
      chosen = pauses
        .sort((a, b) => b.len - a.len)
        .slice(0, needed)
        .map((p) => p.mid)
        .sort((a, b) => a - b);
    } else {
      // Fallback: evenly distribute across the real audio duration
      for (let i = 1; i <= needed; i++) {
        chosen.push((buf.duration * i) / state.posts.length);
      }
    }

    state.starts[0] = 0;
    for (let i = 0; i < chosen.length; i++) {
      state.starts[i + 1] = Number((chosen[i] / speed).toFixed(2));
    }
    await tmpCtx.close();
    renderTimings();
    if (state.editorOpen) refreshCapCutUI();
    if (statusEl) {
      const label = state.posts
        .map((_, i) => `Post ${i + 1}: ${Number(state.starts[i] || 0).toFixed(1)}s`)
        .join(" • ");
      statusEl.textContent = `Đã tự tách mốc chuyển Post theo âm thanh (${label}).`;
    }
  } catch {
    if (statusEl) statusEl.textContent = "Không tự tách được quãng nghỉ — bạn có thể nhập mốc giây ở mục 5.";
  }
}

function probeAudioDuration(file, url, onReady) {
  if (!file || !url) return;
  const a = new Audio();
  a.preload = "metadata";
  a.onloadedmetadata = () => {
    if (Number.isFinite(a.duration) && a.duration > 0) {
      file._duration = a.duration;
      if (state.voiceMode === "multi") syncStartsFromMultiVoices();
      if (onReady) onReady(a.duration);
      if (state.editorOpen) refreshCapCutUI();
    }
  };
  a.src = url;
}

function preloadMediaElement(file, onReady) {
  if (!file) return;
  if (file.type.startsWith("image/")) {
    const img = new Image();
    img.onload = () => {
      file._element = img;
      if (onReady) onReady(img);
    };
    img.src = URL.createObjectURL(file);
  } else if (file.type.startsWith("video/")) {
    const video = document.createElement("video");
    video.src = URL.createObjectURL(file);
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.onloadeddata = () => {
      file._element = video;
      video.currentTime = 0.05;
      if (onReady) onReady(video);
    };
    video.onseeked = () => {
      if (onReady) onReady(video);
    };
    video.load();
  }
}

function loadBuiltinBgVideo(presetId) {
  const statusEl = $("bgMediaStatus");
  const opt = BUILTIN_BG_OPTIONS.find((o) => o.id === presetId);
  if (!opt || !opt.url) {
    state.bgElement = null;
    if (statusEl) statusEl.textContent = "";
    redrawAllPreviews();
    return;
  }

  if (statusEl) statusEl.textContent = `Đang tải ${opt.label}...`;
  const video = document.createElement("video");
  video.src = opt.url;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";

  video.onloadeddata = () => {
    if (state.bgPreset !== presetId) return;
    state.bgElement = video;
    video.currentTime = 0.2;
    if (statusEl) statusEl.textContent = `Đã sẵn sàng: ${opt.label}`;
    redrawAllPreviews();
  };
  video.onseeked = () => {
    if (state.bgPreset === presetId) redrawAllPreviews();
  };
  video.onerror = () => {
    if (state.bgPreset !== presetId) return;
    state.bgElement = null;
    if (statusEl) {
      statusEl.textContent = `Chưa tìm thấy tệp ${opt.url} trên máy chủ (đang dùng nền tối mặc định).`;
    }
    redrawAllPreviews();
  };
  video.load();
}

function applyVoiceSpeedToAudios() {
  document.querySelectorAll("audio").forEach((a) => {
    try {
      a.playbackRate = state.voiceSpeed;
    } catch {}
  });
}

async function generateAiVoiceForPost(i, btnEl, statusEl) {
  const post = state.posts[i];
  const text = String(post?.text || "").trim();
  if (!text) {
    if (statusEl) statusEl.textContent = "Hãy nhập nội dung Post trước khi tạo giọng.";
    return;
  }

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.dataset.oldLabel = btnEl.textContent;
    btnEl.textContent = "Đang tạo giọng AI...";
  }
  if (statusEl) statusEl.textContent = "";

  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        voice: post.voicePreset || "nu_review"
      })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Lỗi máy chủ (${res.status})`);
    }

    const blob = await res.blob();
    const file = new File([blob], `ai_voice_post_${i + 1}.mp3`, { type: "audio/mpeg" });
    if (state.voiceUrls[i]) URL.revokeObjectURL(state.voiceUrls[i]);
    state.voices[i] = file;
    state.voiceUrls[i] = URL.createObjectURL(file);
    probeAudioDuration(file, state.voiceUrls[i]);

    state.voiceMode = "multi";
    if ($("voiceMode")) $("voiceMode").value = "multi";
    if ($("singleVoiceBox")) $("singleVoiceBox").hidden = true;
    if ($("multiVoiceBox")) $("multiVoiceBox").hidden = false;

    renderPosts();
    scheduleSaveDraft();
  } catch (error) {
    if (statusEl) statusEl.textContent = error.message || "Không tạo được giọng đọc AI.";
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = btnEl.dataset.oldLabel || "🔊 Tạo giọng bằng AI";
    }
  }
}

function renderPosts() {
  $("posts").innerHTML = state.posts.map((post, i) => `
    <article class="post-card" data-post="${i}">
      <div class="post-top"><strong>Post ${i + 1}</strong>${i ? `<button class="small remove-post" data-index="${i}">Xoá</button>` : ""}</div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:8px;">
        <div><label>Tên tài khoản</label><input data-field="user" value="${escapeHtml(post.user)}" placeholder="VD: p.xang"></div>
        <div><label>Thời gian</label><input data-field="timeAgo" value="${escapeHtml(post.timeAgo || "")}" placeholder="VD: 23 giờ"></div>
      </div>
      <div class="file-cell" style="margin-top:6px;">
        <label>Ảnh đại diện (Avatar - tùy chọn)</label>
        <input type="file" data-avatar="${i}" accept="image/*">
      </div>
      <label>Nội dung</label><textarea data-field="text" placeholder="Dán nội dung Post ${i + 1}...">${escapeHtml(post.text)}</textarea>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px;">
        <div><label>Tim</label><input data-field="likes" value="${escapeHtml(post.likes)}" placeholder="VD: 33"></div>
        <div><label>Bình luận</label><input data-field="replies" value="${escapeHtml(post.replies)}" placeholder="VD: 1"></div>
        <div><label>Đăng lại</label><input data-field="reposts" value="${escapeHtml(post.reposts)}" placeholder="VD: 5"></div>
        <div><label>Chia sẻ</label><input data-field="shares" value="${escapeHtml(post.shares)}" placeholder="VD: 2"></div>
      </div>
      <div class="file-cell">
        <label>Ảnh hoặc video của Post ${i + 1}</label>
        <input type="file" data-media="${i}" accept="image/*,video/*">
        <label style="margin-top:6px;">Kiểu hiển thị ảnh</label>
        <select data-field="mediaMode">
          <option value="inside_card" ${(post.mediaMode || "inside_card") === "inside_card" ? "selected" : ""}>Tự dựng bài Threads chuẩn (ảnh nằm trong bài, bo tròn góc)</option>
          <option value="card_image" ${post.mediaMode === "card_image" ? "selected" : ""}>Hiện nguyên ảnh chụp màn hình bài Threads (bo tròn 4 góc)</option>
        </select>
        <div class="media-holder">${state.mediaUrls[i] ? (state.media[i]?.type.startsWith("video/") ? `<video class="media-preview" src="${state.mediaUrls[i]}" controls></video>` : `<img class="media-preview" src="${state.mediaUrls[i]}" alt="Media Post ${i + 1}" style="border-radius:16px;">`) + `<button type="button" class="small clear-media" data-clear-media="${i}" style="margin-top:6px;">Xoá ảnh này</button>` : ""}</div>
      </div>
      <div style="margin-top:10px;padding:10px;border:1px solid #e5e7eb;border-radius:12px;background:#f8fafc;">
        <label style="margin-top:0;">Giọng đọc AI cho Post ${i + 1}</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px;">
          <select data-field="voicePreset" style="flex:1;min-width:170px;">
            ${VOICE_OPTIONS.map((v) => `<option value="${v.id}" ${post.voicePreset === v.id ? "selected" : ""}>${v.label}</option>`).join("")}
          </select>
          <button type="button" class="ai-voice-btn" data-ai-voice="${i}" style="padding:8px 12px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;">🔊 Tạo giọng bằng AI</button>
        </div>
        <div style="margin-top:8px;">
          <label style="margin:0 0 4px;font-size:12px;color:#475569;">Hoặc tải tệp âm thanh riêng cho Post ${i + 1} (hết âm thanh tự chuyển Post):</label>
          <input type="file" data-post-voice="${i}" accept="audio/*">
        </div>
        <div class="ai-voice-status" style="font-size:12px;color:#b91c1c;margin-top:6px;"></div>
        ${state.voiceUrls[i] ? `<audio controls src="${state.voiceUrls[i]}" style="width:100%;margin-top:8px;height:36px;"></audio>` : ""}
      </div>
    </article>`).join("");

  $("posts").querySelectorAll(".post-card").forEach((card) => {
    const i = Number(card.dataset.post);
    card.querySelectorAll("[data-field]").forEach((el) => {
      const eventName = el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(eventName, () => {
        state.posts[i][el.dataset.field] = el.value;
        if (el.dataset.field !== "voicePreset") {
          state.activePreviewIndex = i;
          redrawAllPreviews();
        }
      });
    });

    const avatarInput = card.querySelector("[data-avatar]");
    avatarInput.addEventListener("change", () => {
      const file = avatarInput.files?.[0];
      if (!file) return;
      if (state.avatarUrls[i]) URL.revokeObjectURL(state.avatarUrls[i]);
      state.avatars[i] = file;
      state.avatarUrls[i] = URL.createObjectURL(file);
      preloadMediaElement(file, () => {
        state.activePreviewIndex = i;
        redrawAllPreviews();
      });
    });

    const mediaInput = card.querySelector("[data-media]");
    mediaInput.addEventListener("change", () => {
      const file = mediaInput.files?.[0];
      if (!file) return;
      if (state.mediaUrls[i]) URL.revokeObjectURL(state.mediaUrls[i]);
      state.media[i] = file;
      state.mediaUrls[i] = URL.createObjectURL(file);
      preloadMediaElement(file, () => {
        state.activePreviewIndex = i;
        redrawAllPreviews();
      });
      renderPosts();
    });

    const audioEl = card.querySelector("audio");
    if (audioEl) {
      audioEl.playbackRate = state.voiceSpeed;
      audioEl.addEventListener("play", () => {
        audioEl.playbackRate = state.voiceSpeed;
      });
    }

    const postVoiceInput = card.querySelector("[data-post-voice]");
    if (postVoiceInput) {
      postVoiceInput.addEventListener("change", () => {
        const file = postVoiceInput.files?.[0] || null;
        if (!file) return;
        if (state.voiceUrls[i]) URL.revokeObjectURL(state.voiceUrls[i]);
        state.voices[i] = file;
        state.voiceUrls[i] = URL.createObjectURL(file);
        state.voiceMode = "multi";
        if ($("voiceMode")) $("voiceMode").value = "multi";
        if ($("singleVoiceBox")) $("singleVoiceBox").hidden = true;
        if ($("multiVoiceBox")) $("multiVoiceBox").hidden = false;
        probeAudioDuration(file, state.voiceUrls[i], () => syncStartsFromMultiVoices());
        renderPosts();
      });
    }

    const aiBtn = card.querySelector("[data-ai-voice]");
    const aiStatus = card.querySelector(".ai-voice-status");
    if (aiBtn) {
      aiBtn.addEventListener("click", () => generateAiVoiceForPost(i, aiBtn, aiStatus));
    }
  });

  $("posts").querySelectorAll(".clear-media").forEach((btn) =>
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.clearMedia);
      if (state.mediaUrls[idx]) URL.revokeObjectURL(state.mediaUrls[idx]);
      state.media[idx] = null;
      state.mediaUrls[idx] = null;
      renderPosts();
      redrawAllPreviews();
      scheduleSaveDraft();
    })
  );

  $("posts").querySelectorAll(".remove-post").forEach((btn) =>
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.index);
      if (state.voiceUrls[i]) URL.revokeObjectURL(state.voiceUrls[i]);
      if (state.mediaUrls[i]) URL.revokeObjectURL(state.mediaUrls[i]);
      if (state.avatarUrls[i]) URL.revokeObjectURL(state.avatarUrls[i]);
      state.posts.splice(i, 1);
      state.media.splice(i, 1);
      state.mediaUrls.splice(i, 1);
      state.avatars.splice(i, 1);
      state.avatarUrls.splice(i, 1);
      state.voices.splice(i, 1);
      state.voiceUrls.splice(i, 1);
      state.music.splice(i, 1);
      state.starts.splice(i, 1);
      state.activePreviewIndex = Math.min(state.activePreviewIndex, Math.max(0, state.posts.length - 1));
      renderAll();
    })
  );
}

function renderAudioInputs() {
  $("voiceFiles").innerHTML = state.posts.map((_, i) => `
    <div class="file-cell"><label>Giọng Post ${i + 1}</label><input type="file" accept="audio/*" data-voice="${i}"></div>`).join("");
  $("musicFiles").innerHTML = state.posts.map((_, i) => `
    <div class="file-cell"><label>Nhạc Post ${i + 1}</label><input type="file" accept="audio/*" data-music="${i}"></div>`).join("");
  $("voiceFiles").querySelectorAll("[data-voice]").forEach((el) =>
    el.addEventListener("change", () => {
      const idx = Number(el.dataset.voice);
      const file = el.files?.[0] || null;
      if (state.voiceUrls[idx]) URL.revokeObjectURL(state.voiceUrls[idx]);
      state.voices[idx] = file;
      state.voiceUrls[idx] = file ? URL.createObjectURL(file) : null;
      if (file) {
        state.voiceMode = "multi";
        if ($("voiceMode")) $("voiceMode").value = "multi";
        if ($("singleVoiceBox")) $("singleVoiceBox").hidden = true;
        if ($("multiVoiceBox")) $("multiVoiceBox").hidden = false;
        probeAudioDuration(file, state.voiceUrls[idx], () => syncStartsFromMultiVoices());
      }
      renderPosts();
    })
  );
  $("musicFiles").querySelectorAll("[data-music]").forEach((el) =>
    el.addEventListener("change", () => {
      state.music[Number(el.dataset.music)] = el.files?.[0] || null;
    })
  );
}

function renderTimings() {
  $("timings").innerHTML = state.posts.map((_, i) => `
    <div class="file-cell"><label>Post ${i + 1} bắt đầu (giây)</label>
    <input type="number" min="0" step=".1" data-start="${i}" value="${Number(state.starts[i] ?? i * 5)}" ${i === 0 ? "disabled" : ""}></div>`).join("");
  $("timings").querySelectorAll("[data-start]").forEach((el) =>
    el.addEventListener("input", () => {
      state.starts[Number(el.dataset.start)] = Math.max(0, Number(el.value) || 0);
    })
  );
}

function mountAudioExtras() {
  const musicBox = $("musicFiles");
  if (!musicBox || $("globalMusicBox")) return;

  const box = document.createElement("div");
  box.id = "globalMusicBox";
  box.style.cssText =
    "margin:0 0 12px 0;padding:12px;border:1.5px solid #dbeafe;border-radius:14px;background:#f8fafc;";
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
      <strong style="font-size:14px;color:#1e3a8a;">🎵 Nhạc nền chung (phát xuyên suốt cả video)</strong>
      <button type="button" id="clearGlobalMusicBtn" style="padding:4px 10px;border-radius:999px;font-size:12px;background:#fee2e2;color:#b91c1c;" hidden>Xoá</button>
    </div>
    <input type="file" id="globalMusicInput" accept="audio/*" style="width:100%;">
    <div id="globalMusicAudioWrap" style="margin-top:8px;"></div>
    <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#334155;margin-top:10px;">
      <span style="min-width:110px;font-weight:600;">⚡ Tốc độ giọng:</span>
      <input id="voiceSpeedMain" type="range" min="1" max="1.6" step="0.05" value="1" style="flex:1;">
      <span id="voiceSpeedMainVal" style="min-width:44px;text-align:right;font-weight:700;color:#2563eb;">1.00x</span>
    </div>
    <div style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:#334155;margin-top:6px;">
      <span style="min-width:110px;font-weight:600;">🔊 Âm lượng nhạc:</span>
      <input id="musicVolMain" type="range" min="0" max="100" step="5" value="30" style="flex:1;">
      <span id="musicVolMainVal" style="min-width:44px;text-align:right;font-weight:700;color:#2563eb;">30%</span>
    </div>
  `;
  musicBox.parentNode.insertBefore(box, musicBox);

  const gInput = $("globalMusicInput");
  const gClear = $("clearGlobalMusicBtn");
  const gWrap = $("globalMusicAudioWrap");
  const speedMain = $("voiceSpeedMain");
  const speedMainVal = $("voiceSpeedMainVal");
  const volMain = $("musicVolMain");
  const volMainVal = $("musicVolMainVal");

  gInput.addEventListener("change", () => {
    const file = gInput.files?.[0];
    if (!file) return;
    if (state.globalMusicUrl) URL.revokeObjectURL(state.globalMusicUrl);
    state.globalMusic = file;
    state.globalMusicUrl = URL.createObjectURL(file);
    gClear.hidden = false;
    gWrap.innerHTML = `<audio controls src="${state.globalMusicUrl}" style="width:100%;height:36px;"></audio>`;
  });

  gClear.addEventListener("click", () => {
    if (state.globalMusicUrl) URL.revokeObjectURL(state.globalMusicUrl);
    state.globalMusic = null;
    state.globalMusicUrl = null;
    gInput.value = "";
    gClear.hidden = true;
    gWrap.innerHTML = "";
  });

  speedMain.addEventListener("input", () => {
    const v = Math.min(1.6, Math.max(1, Number(speedMain.value) || 1));
    state.voiceSpeed = v;
    speedMainVal.textContent = `${v.toFixed(2)}x`;
    applyVoiceSpeedToAudios();
    if (state.voiceMode === "multi") syncStartsFromMultiVoices();
    else if (state.singleVoice) autoDetectSingleVoiceSplits(state.singleVoice);
    if (state.editorOpen) refreshCapCutUI();
  });

  volMain.addEventListener("input", () => {
    const v = Math.min(100, Math.max(0, Number(volMain.value) || 0));
    state.musicVolume = v / 100;
    volMainVal.textContent = `${v}%`;
  });
}

function mountBackgroundControls() {
  const previewCanvas = $("preview");
  if (!previewCanvas || $("bgMediaBox")) return;

  const box = document.createElement("div");
  box.id = "bgMediaBox";
  box.style.cssText =
    "margin:0 0 14px 0;padding:12px;border:1px solid #e5e7eb;border-radius:14px;background:#f8fafc;text-align:left;";
  box.innerHTML = `
    <strong style="display:block;font-size:14px;margin-bottom:6px;">🎮 Video nền Parkour (chạy phía sau bài đăng)</strong>
    <select id="bgPresetSelect" style="width:100%;margin-bottom:8px;">
      ${BUILTIN_BG_OPTIONS.map((o) => `<option value="${o.id}" ${o.id === state.bgPreset ? "selected" : ""}>${o.label}</option>`).join("")}
    </select>
    <div id="customBgWrap" hidden style="margin-bottom:8px;">
      <input type="file" id="bgMediaInput" accept="video/*,image/*" style="width:100%;">
    </div>
    <div style="display:flex;align-items:center;gap:10px;font-size:12px;color:#4b5563;">
      <label for="bgDimRange" style="margin:0;white-space:nowrap;">Độ tối nền:</label>
      <input type="range" id="bgDimRange" min="0" max="65" value="20" style="flex:1;">
      <span id="bgDimLabel">20%</span>
    </div>
    <div id="bgMediaStatus" style="font-size:12px;color:#2563eb;margin-top:6px;"></div>
  `;

  previewCanvas.parentNode.insertBefore(box, previewCanvas);

  const presetSelect = $("bgPresetSelect");
  const customWrap = $("customBgWrap");
  const bgInput = $("bgMediaInput");
  const dimRange = $("bgDimRange");
  const dimLabel = $("bgDimLabel");
  const statusEl = $("bgMediaStatus");

  presetSelect.addEventListener("change", () => {
    state.bgPreset = presetSelect.value;
    customWrap.hidden = state.bgPreset !== "custom";
    if (state.bgPreset === "custom") {
      if (state.bgFile) {
        statusEl.textContent = `Đang dùng tệp: ${state.bgFile.name}`;
        preloadMediaElement(state.bgFile, (el) => {
          state.bgElement = el;
          redrawAllPreviews();
        });
      } else {
        state.bgElement = null;
        statusEl.textContent = "Hãy chọn video hoặc ảnh nền từ máy.";
        redrawAllPreviews();
      }
    } else if (state.bgPreset === "none") {
      state.bgElement = null;
      statusEl.textContent = "";
      redrawAllPreviews();
    } else {
      loadBuiltinBgVideo(state.bgPreset);
    }
  });

  bgInput.addEventListener("change", () => {
    const file = bgInput.files?.[0];
    if (!file) return;
    if (state.bgUrl) URL.revokeObjectURL(state.bgUrl);
    state.bgFile = file;
    state.bgUrl = URL.createObjectURL(file);
    statusEl.textContent = `Đã chọn nền: ${file.name}`;
    preloadMediaElement(file, (el) => {
      state.bgElement = el;
      redrawAllPreviews();
    });
  });

  dimRange.addEventListener("input", () => {
    const pct = Number(dimRange.value) || 0;
    state.bgDim = pct / 100;
    dimLabel.textContent = `${pct}%`;
    redrawAllPreviews();
  });
}

// =========================================================
// CAPCUT-STYLE FULLSCREEN EDITOR MODAL (CẮT + THÊM ẢNH)
// =========================================================
function getEstimatedTimeline() {
  const speed = Math.min(1.6, Math.max(1, Number(state.voiceSpeed) || 1));
  if (state.voiceMode === "multi") {
    let t = 0;
    const starts = [];
    for (let i = 0; i < state.posts.length; i++) {
      starts.push(t);
      const rawDur = state.voices[i]?._duration || 5;
      t += rawDur / speed;
    }
    return { starts, total: Math.max(1, t) };
  }
  const starts = state.posts.map((_, i) => (i === 0 ? 0 : Number(state.starts[i] ?? i * 5)));
  const last = starts[starts.length - 1] || 0;
  const singleRaw = state.singleVoice?._duration || 0;
  const total = Math.max(last + 5, singleRaw ? singleRaw / speed : 0);
  return { starts, total: Math.max(1, total) };
}

function getEffectiveTrim(total) {
  const start = Math.max(0, Math.min(state.trimStart || 0, Math.max(0, total - 0.5)));
  const end = state.trimEnd === null ? total : Math.max(start + 0.5, Math.min(state.trimEnd, total));
  return { start, end };
}

function mountCapCutModal() {
  if ($("capcutModal")) return;

  const modal = document.createElement("div");
  modal.id = "capcutModal";
  modal.hidden = true;
  modal.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:#0a0a0c;color:#f8fafc;display:flex;flex-direction:column;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;overflow:hidden;";

  modal.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#111114;border-bottom:1px solid #222228;flex-shrink:0;">
      <button type="button" id="ccCloseBtn" style="background:transparent;color:#e5e7eb;font-size:20px;padding:6px 10px;border:none;cursor:pointer;">✕</button>
      <div style="font-size:14px;font-weight:700;letter-spacing:.02em;color:#f8fafc;">Chỉnh sửa video</div>
      <button type="button" id="ccExportBtn" style="background:#00d2d3;color:#04161a;font-weight:800;font-size:13.5px;padding:7px 16px;border-radius:10px;border:none;cursor:pointer;">Xuất</button>
    </div>

    <div style="flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:8px 12px;background:#050507;">
      <canvas id="ccCanvas" width="720" height="1280" style="max-height:100%;max-width:100%;aspect-ratio:9/16;border-radius:14px;background:#0f172a;box-shadow:0 12px 32px rgba(0,0,0,.6);"></canvas>
    </div>

    <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 16px;background:#0e0e11;border-top:1px solid #1e1e24;flex-shrink:0;">
      <span id="ccTimeLabel" style="font-size:12px;color:#a1a1aa;font-variant-numeric:tabular-nums;">00:00 / 00:15</span>
      <button type="button" id="ccPlayBtn" style="background:#1f2937;color:#ffffff;width:40px;height:34px;border-radius:999px;font-size:15px;padding:0;border:none;cursor:pointer;">▶</button>
      <span id="ccTrimBadge" style="font-size:11.5px;color:#38bdf8;">Toàn bộ</span>
    </div>

    <div style="padding:8px 14px 10px;background:#111114;border-top:1px solid #1f1f26;flex-shrink:0;">
      <input id="ccScrubber" type="range" min="0" max="15" step="0.05" value="0" style="width:100%;accent-color:#00d2d3;margin:0 0 8px;">
      <div id="ccTrackPosts" style="display:flex;height:28px;border-radius:8px;overflow:hidden;background:#1e1e26;border:1px solid #2c2c36;position:relative;margin-bottom:6px;"></div>
      <div id="ccTrackOverlays" style="display:flex;align-items:center;gap:6px;min-height:26px;overflow-x:auto;padding:2px 0;"></div>
    </div>

    <div id="ccToolPanel" style="padding:10px 14px;background:#16161b;border-top:1px solid #262630;max-height:210px;overflow-y:auto;flex-shrink:0;"></div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:8px 14px 12px;background:#0c0c0f;border-top:1px solid #202028;flex-shrink:0;">
      <button type="button" id="ccTabTrim" style="padding:10px;border-radius:12px;font-size:13px;font-weight:700;background:#00d2d3;color:#04161a;border:none;cursor:pointer;">✂️ Cắt video</button>
      <button type="button" id="ccTabOverlay" style="padding:10px;border-radius:12px;font-size:13px;font-weight:700;background:#1f2029;color:#e5e7eb;border:none;cursor:pointer;">🖼️ Thêm ảnh</button>
    </div>

    <input type="file" id="ccOverlayFileInput" accept="image/*" hidden>
  `;

  document.body.appendChild(modal);

  $("ccCloseBtn").addEventListener("click", closeCapCutEditor);

  $("ccExportBtn").addEventListener("click", () => {
    closeCapCutEditor();
    $("exportBtn")?.click();
  });

  $("ccPlayBtn").addEventListener("click", () => {
    if (state.editorPlaying) stopCapCutPlayback();
    else startCapCutPlayback();
  });

  $("ccScrubber").addEventListener("input", () => {
    stopCapCutPlayback();
    state.editorTime = Number($("ccScrubber").value) || 0;
    syncBgVideoToTime(state.editorTime);
    renderCapCutFrame();
    updateCapCutTimeText();
  });

  $("ccTabTrim").addEventListener("click", () => {
    state.editorTab = "trim";
    refreshCapCutUI();
  });

  $("ccTabOverlay").addEventListener("click", () => {
    state.editorTab = "overlay";
    refreshCapCutUI();
  });

  $("ccOverlayFileInput").addEventListener("change", () => {
    const file = $("ccOverlayFileInput").files?.[0];
    $("ccOverlayFileInput").value = "";
    if (!file) return;
    const { total } = getEstimatedTimeline();
    const start = Number(state.editorTime.toFixed(1));
    const end = Number(Math.min(total, start + 3).toFixed(1));
    const id = `ov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const url = URL.createObjectURL(file);
    const ov = {
      id,
      name: file.name || "Ảnh phủ",
      file,
      url,
      element: null,
      start,
      end: Math.max(start + 0.5, end),
      x: 0.5,
      y: 0.74,
      scale: 0.45,
      radius: 20
    };
    state.overlays.push(ov);
    state.selectedOverlayId = id;
    state.editorTab = "overlay";
    preloadMediaElement(file, (img) => {
      ov.element = img;
      renderCapCutFrame();
      redrawMainPreview();
    });
    refreshCapCutUI();
    scheduleSaveDraft();
  });
}

function syncBgVideoToTime(t) {
  const bgEl = state.bgElement;
  if (bgEl && bgEl.tagName === "VIDEO" && Number.isFinite(bgEl.duration) && bgEl.duration > 0) {
    try {
      bgEl.currentTime = t % bgEl.duration;
    } catch {}
  }
}

function openCapCutEditor() {
  mountCapCutModal();
  const modal = $("capcutModal");
  modal.hidden = false;
  modal.style.display = "flex";
  state.editorOpen = true;
  const { total } = getEstimatedTimeline();
  const { start } = getEffectiveTrim(total);
  state.editorTime = start;
  refreshCapCutUI();
  renderCapCutFrame();
}

function closeCapCutEditor() {
  stopCapCutPlayback();
  const modal = $("capcutModal");
  if (modal) {
    modal.hidden = true;
    modal.style.display = "none";
  }
  state.editorOpen = false;
  redrawMainPreview();
}

function startCapCutPlayback() {
  if (state.editorPlaying) return;
  const { total } = getEstimatedTimeline();
  const { start, end } = getEffectiveTrim(total);
  if (state.editorTime < start || state.editorTime >= end - 0.05) {
    state.editorTime = start;
  }
  state.editorPlaying = true;
  if ($("ccPlayBtn")) $("ccPlayBtn").textContent = "❚❚";

  if (state.bgElement && state.bgElement.tagName === "VIDEO") {
    syncBgVideoToTime(state.editorTime);
    state.bgElement.play().catch(() => {});
  }

  let lastTs = performance.now();
  function tick(now) {
    if (!state.editorPlaying) return;
    const dt = (now - lastTs) / 1000;
    lastTs = now;
    state.editorTime += dt;
    if (state.editorTime >= end) {
      state.editorTime = end;
      renderCapCutFrame();
      updateCapCutTimeText();
      stopCapCutPlayback();
      return;
    }
    if ($("ccScrubber")) $("ccScrubber").value = String(state.editorTime.toFixed(2));
    renderCapCutFrame();
    updateCapCutTimeText();
    state.editorRaf = requestAnimationFrame(tick);
  }
  state.editorRaf = requestAnimationFrame(tick);
}

function stopCapCutPlayback() {
  state.editorPlaying = false;
  if (state.editorRaf) cancelAnimationFrame(state.editorRaf);
  state.editorRaf = 0;
  if ($("ccPlayBtn")) $("ccPlayBtn").textContent = "▶";
  if (state.bgElement && typeof state.bgElement.pause === "function") {
    state.bgElement.pause();
  }
}

function updateCapCutTimeText() {
  const { total } = getEstimatedTimeline();
  const { start, end } = getEffectiveTrim(total);
  if ($("ccTimeLabel")) {
    $("ccTimeLabel").textContent = `${formatClock(state.editorTime)} / ${formatClock(total)}`;
  }
  if ($("ccTrimBadge")) {
    const trimmed = start > 0.05 || end < total - 0.05;
    $("ccTrimBadge").textContent = trimmed
      ? `Đoạn xuất: ${start.toFixed(1)}s – ${end.toFixed(1)}s`
      : `Toàn bộ (${total.toFixed(1)}s)`;
  }
}

function renderCapCutFrame() {
  const ccCanvas = $("ccCanvas");
  if (!ccCanvas) return;
  const ccCtx = ccCanvas.getContext("2d");
  const { starts } = getEstimatedTimeline();
  const idx = currentPostAt(state.editorTime, starts);
  drawSceneOn(ccCtx, ccCanvas.width, ccCanvas.height, idx, state.editorTime);
}

function refreshCapCutUI() {
  if (!$("capcutModal")) return;
  const { starts, total } = getEstimatedTimeline();
  const { start, end } = getEffectiveTrim(total);

  const scrubber = $("ccScrubber");
  scrubber.min = "0";
  scrubber.max = String(total.toFixed(2));
  scrubber.value = String(Math.min(total, Math.max(0, state.editorTime)).toFixed(2));

  // Tab styles
  const activeStyle = "background:#00d2d3;color:#04161a;";
  const idleStyle = "background:#1f2029;color:#e5e7eb;";
  $("ccTabTrim").setAttribute(
    "style",
    `padding:10px;border-radius:12px;font-size:13px;font-weight:700;border:none;cursor:pointer;${
      state.editorTab === "trim" ? activeStyle : idleStyle
    }`
  );
  $("ccTabOverlay").setAttribute(
    "style",
    `padding:10px;border-radius:12px;font-size:13px;font-weight:700;border:none;cursor:pointer;${
      state.editorTab === "overlay" ? activeStyle : idleStyle
    }`
  );

  // Track 1: Posts + visual trim region
  const trackPosts = $("ccTrackPosts");
  const colors = ["#2563eb", "#4f46e5", "#7c3aed", "#0284c7", "#0d9488"];
  trackPosts.innerHTML =
    state.posts
      .map((_, i) => {
        const s = starts[i] || 0;
        const e = i + 1 < state.posts.length ? starts[i + 1] : total;
        const pct = Math.max(4, ((e - s) / total) * 100);
        return `<div data-cc-post="${i}" style="width:${pct}%;background:${colors[i % colors.length]};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;border-right:1px solid rgba(0,0,0,.35);cursor:pointer;white-space:nowrap;overflow:hidden;">P${i + 1}</div>`;
      })
      .join("") +
    `<div style="position:absolute;top:0;bottom:0;left:0;width:${(start / total) * 100}%;background:rgba(0,0,0,.68);pointer-events:none;"></div>` +
    `<div style="position:absolute;top:0;bottom:0;right:0;width:${((total - end) / total) * 100}%;background:rgba(0,0,0,.68);pointer-events:none;"></div>`;

  trackPosts.querySelectorAll("[data-cc-post]").forEach((el) => {
    el.addEventListener("click", () => {
      stopCapCutPlayback();
      const idx = Number(el.dataset.ccPost);
      state.editorTime = starts[idx] || 0;
      scrubber.value = String(state.editorTime.toFixed(2));
      syncBgVideoToTime(state.editorTime);
      renderCapCutFrame();
      updateCapCutTimeText();
    });
  });

  // Track 2: Overlay chips
  const trackOv = $("ccTrackOverlays");
  if (!state.overlays.length) {
    trackOv.innerHTML = `<span style="font-size:11.5px;color:#71717a;">Chưa có ảnh phủ nào — bấm "🖼️ Thêm ảnh" bên dưới để chèn ảnh vào video.</span>`;
  } else {
    trackOv.innerHTML = state.overlays
      .map(
        (ov, idx) =>
          `<button type="button" data-select-ov="${ov.id}" style="padding:4px 10px;border-radius:999px;font-size:11.5px;font-weight:600;border:none;cursor:pointer;white-space:nowrap;${
            ov.id === state.selectedOverlayId
              ? "background:#f59e0b;color:#111827;"
              : "background:#27272a;color:#e4e4e7;"
          }">🖼️ Ảnh ${idx + 1} (${ov.start.toFixed(1)}s–${ov.end.toFixed(1)}s)</button>`
      )
      .join("");
    trackOv.querySelectorAll("[data-select-ov]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedOverlayId = btn.dataset.selectOv;
        state.editorTab = "overlay";
        const found = state.overlays.find((o) => o.id === state.selectedOverlayId);
        if (found) {
          state.editorTime = found.start;
          renderCapCutFrame();
        }
        refreshCapCutUI();
      });
    });
  }

  // Tool panel content
  const panel = $("ccToolPanel");
  if (state.editorTab === "trim") {
    panel.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-bottom:10px;">
        <button type="button" id="ccCutBefore" style="padding:8px 6px;border-radius:10px;background:#27272a;color:#f8fafc;font-size:12px;font-weight:600;border:none;cursor:pointer;">✂️ Cắt đầu tại đây</button>
        <button type="button" id="ccCutAfter" style="padding:8px 6px;border-radius:10px;background:#27272a;color:#f8fafc;font-size:12px;font-weight:600;border:none;cursor:pointer;">✂️ Cắt cuối tại đây</button>
        <button type="button" id="ccResetTrim" style="padding:8px 6px;border-radius:10px;background:#3f3f46;color:#fde68a;font-size:12px;font-weight:600;border:none;cursor:pointer;">↩️ Khôi phục</button>
      </div>
      <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#d4d4d8;margin-bottom:6px;">
        <span style="min-width:74px;">Bắt đầu:</span>
        <input id="ccTrimStartRange" type="range" min="0" max="${Math.max(0, total - 0.5).toFixed(1)}" step="0.1" value="${start.toFixed(1)}" style="flex:1;accent-color:#00d2d3;">
        <span id="ccTrimStartVal" style="min-width:40px;text-align:right;">${start.toFixed(1)}s</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#d4d4d8;">
        <span style="min-width:74px;">Kết thúc:</span>
        <input id="ccTrimEndRange" type="range" min="0.5" max="${total.toFixed(1)}" step="0.1" value="${end.toFixed(1)}" style="flex:1;accent-color:#00d2d3;">
        <span id="ccTrimEndVal" style="min-width:40px;text-align:right;">${end.toFixed(1)}s</span>
      </div>
    `;

    $("ccCutBefore").addEventListener("click", () => {
      state.trimStart = Math.min(state.editorTime, end - 0.5);
      refreshCapCutUI();
    });
    $("ccCutAfter").addEventListener("click", () => {
      state.trimEnd = Math.max(state.editorTime, start + 0.5);
      refreshCapCutUI();
    });
    $("ccResetTrim").addEventListener("click", () => {
      state.trimStart = 0;
      state.trimEnd = null;
      refreshCapCutUI();
    });
    $("ccTrimStartRange").addEventListener("input", () => {
      const val = Number($("ccTrimStartRange").value) || 0;
      state.trimStart = Math.min(val, end - 0.5);
      $("ccTrimStartVal").textContent = `${state.trimStart.toFixed(1)}s`;
      state.editorTime = state.trimStart;
      renderCapCutFrame();
      updateCapCutTimeText();
    });
    $("ccTrimEndRange").addEventListener("input", () => {
      const val = Number($("ccTrimEndRange").value) || total;
      state.trimEnd = Math.max(val, start + 0.5);
      $("ccTrimEndVal").textContent = `${state.trimEnd.toFixed(1)}s`;
      state.editorTime = state.trimEnd;
      renderCapCutFrame();
      updateCapCutTimeText();
    });
  } else {
    const ov = state.overlays.find((o) => o.id === state.selectedOverlayId) || null;
    panel.innerHTML = `
      <div style="display:flex;gap:8px;margin-bottom:10px;">
        <button type="button" id="ccAddOverlayBtn" style="flex:1;padding:9px 12px;border-radius:10px;background:#2563eb;color:#ffffff;font-size:13px;font-weight:700;border:none;cursor:pointer;">+ Thêm ảnh vào giây ${state.editorTime.toFixed(1)}s</button>
        ${ov ? `<button type="button" id="ccDelOverlayBtn" style="padding:9px 12px;border-radius:10px;background:#7f1d1d;color:#fecaca;font-size:12.5px;font-weight:700;border:none;cursor:pointer;">🗑️ Xoá ảnh</button>` : ""}
      </div>
      ${
        ov
          ? `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
          <div style="font-size:11.5px;color:#d4d4d8;">Hiện từ (giây):
            <input id="ccOvStart" type="number" min="0" max="${total.toFixed(1)}" step="0.1" value="${ov.start.toFixed(1)}" style="margin-top:3px;padding:6px 8px;background:#27272a;color:#fff;border:1px solid #3f3f46;border-radius:8px;width:100%;">
          </div>
          <div style="font-size:11.5px;color:#d4d4d8;">Đến (giây):
            <input id="ccOvEnd" type="number" min="0.2" max="${total.toFixed(1)}" step="0.1" value="${ov.end.toFixed(1)}" style="margin-top:3px;padding:6px 8px;background:#27272a;color:#fff;border:1px solid #3f3f46;border-radius:8px;width:100%;">
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#d4d4d8;margin-bottom:5px;">
          <span style="min-width:74px;">Cỡ ảnh:</span>
          <input id="ccOvScale" type="range" min="15" max="95" value="${Math.round(ov.scale * 100)}" style="flex:1;accent-color:#f59e0b;">
          <span style="min-width:36px;text-align:right;">${Math.round(ov.scale * 100)}%</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#d4d4d8;margin-bottom:5px;">
          <span style="min-width:74px;">Trái / Phải:</span>
          <input id="ccOvX" type="range" min="10" max="90" value="${Math.round(ov.x * 100)}" style="flex:1;accent-color:#f59e0b;">
          <span style="min-width:36px;text-align:right;">${Math.round(ov.x * 100)}%</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#d4d4d8;margin-bottom:5px;">
          <span style="min-width:74px;">Lên / Xuống:</span>
          <input id="ccOvY" type="range" min="10" max="90" value="${Math.round(ov.y * 100)}" style="flex:1;accent-color:#f59e0b;">
          <span style="min-width:36px;text-align:right;">${Math.round(ov.y * 100)}%</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;font-size:12px;color:#d4d4d8;">
          <span style="min-width:74px;">Bo góc:</span>
          <input id="ccOvRadius" type="range" min="0" max="48" value="${ov.radius}" style="flex:1;accent-color:#f59e0b;">
          <span style="min-width:36px;text-align:right;">${ov.radius}</span>
        </div>
      `
          : `<div style="font-size:12px;color:#a1a1aa;">Kéo thanh thời gian tới đúng giây bạn muốn chèn ảnh rồi bấm <strong>+ Thêm ảnh</strong>.</div>`
      }
    `;

    $("ccAddOverlayBtn").addEventListener("click", () => {
      $("ccOverlayFileInput").click();
    });

    if (ov) {
      $("ccDelOverlayBtn").addEventListener("click", () => {
        if (ov.url) URL.revokeObjectURL(ov.url);
        state.overlays = state.overlays.filter((item) => item.id !== ov.id);
        state.selectedOverlayId = state.overlays[0]?.id || null;
        renderCapCutFrame();
        refreshCapCutUI();
      });

      $("ccOvStart").addEventListener("input", () => {
        ov.start = Math.max(0, Number($("ccOvStart").value) || 0);
        if (ov.end <= ov.start) ov.end = ov.start + 0.5;
        renderCapCutFrame();
      });
      $("ccOvEnd").addEventListener("input", () => {
        ov.end = Math.max(ov.start + 0.2, Number($("ccOvEnd").value) || ov.start + 1);
        renderCapCutFrame();
      });
      $("ccOvScale").addEventListener("input", () => {
        ov.scale = (Number($("ccOvScale").value) || 45) / 100;
        renderCapCutFrame();
      });
      $("ccOvX").addEventListener("input", () => {
        ov.x = (Number($("ccOvX").value) || 50) / 100;
        renderCapCutFrame();
      });
      $("ccOvY").addEventListener("input", () => {
        ov.y = (Number($("ccOvY").value) || 74) / 100;
        renderCapCutFrame();
      });
      $("ccOvRadius").addEventListener("input", () => {
        ov.radius = Number($("ccOvRadius").value) || 0;
        renderCapCutFrame();
      });
    }
  }

  updateCapCutTimeText();
}

function renderAll() {
  renderPosts();
  renderAudioInputs();
  renderTimings();
  $("addPost").disabled = activeCount() >= MAX_POSTS;
}

for (let i = 0; i < 3; i++) state.posts.push(defaultPost(i + 1));
mountDraftToolbar();
mountAudioExtras();
mountBackgroundControls();
mountCapCutModal();
renderAll();
restoreDraftIfAny().then((restored) => {
  if (!restored) loadBuiltinBgVideo(state.bgPreset);
});

$("addPost").addEventListener("click", () => {
  if (activeCount() >= MAX_POSTS) return;
  state.posts.push(defaultPost(activeCount() + 1));
  renderAll();
});

$("voiceMode").addEventListener("change", () => {
  state.voiceMode = $("voiceMode").value;
  $("singleVoiceBox").hidden = state.voiceMode !== "single";
  $("multiVoiceBox").hidden = state.voiceMode !== "multi";
});

$("singleVoice").addEventListener("change", () => {
  const file = $("singleVoice").files?.[0] || null;
  state.singleVoice = file;
  if (file) {
    probeAudioDuration(file, URL.createObjectURL(file));
    autoDetectSingleVoiceSplits(file);
  }
});

async function loadProxiedImageFile(remoteUrl, filename) {
  if (!remoteUrl) return null;
  try {
    const res = await fetch(`/api/media-proxy?url=${encodeURIComponent(remoteUrl)}`);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.size) return null;
    return new File([blob], filename, { type: blob.type || "image/jpeg" });
  } catch {
    return null;
  }
}

$("importBtn").addEventListener("click", async () => {
  const urls = $("threadUrl").value.split(/\n+/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_POSTS);
  if (!urls.length) {
    $("importStatus").textContent = "Bạn hãy dán link Threads trước.";
    return;
  }
  $("importBtn").disabled = true;
  $("importStatus").textContent = "Đang tự động lấy bài đăng (tên, avatar, chữ, ảnh, số liệu)...";
  let imported = 0;
  const messages = [];

  for (const url of urls) {
    try {
      const response = await fetch("/api/threads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không nhập được.");
      if (imported >= state.posts.length && state.posts.length < MAX_POSTS) {
        state.posts.push(defaultPost(activeCount() + 1));
        renderAll();
      }
      const idx = imported;
      const post = state.posts[idx];
      post.text = data.text || "";
      post.user = data.user || extractUsernameFromUrl(data.url || url, "threads_user_" + (idx + 1));
      if (data.timeAgo) post.timeAgo = data.timeAgo;
      if (data.likes) post.likes = data.likes;
      if (data.replies) post.replies = data.replies;
      if (data.reposts) post.reposts = data.reposts;
      post.mediaMode = "inside_card";

      // Tự tải ảnh đính kèm & avatar qua proxy để vẽ thẳng lên khung bài đăng
      const [imgFile, avFile] = await Promise.all([
        loadProxiedImageFile(data.imageUrl, `post_${idx + 1}.jpg`),
        loadProxiedImageFile(data.avatarUrl, `avatar_${idx + 1}.jpg`)
      ]);

      if (imgFile) {
        if (state.mediaUrls[idx]) URL.revokeObjectURL(state.mediaUrls[idx]);
        state.media[idx] = imgFile;
        state.mediaUrls[idx] = URL.createObjectURL(imgFile);
        preloadMediaElement(imgFile, () => redrawAllPreviews());
      }
      if (avFile) {
        if (state.avatarUrls[idx]) URL.revokeObjectURL(state.avatarUrls[idx]);
        state.avatars[idx] = avFile;
        state.avatarUrls[idx] = URL.createObjectURL(avFile);
        preloadMediaElement(avFile, () => redrawAllPreviews());
      }

      messages.push(`Post ${idx + 1} (@${post.user}): ${data.note}`);
      imported++;
    } catch (error) {
      messages.push(`Không nhập được ${url}: ${error.message}`);
    }
  }

  state.activePreviewIndex = 0;
  renderPosts();
  redrawAllPreviews();
  $("importStatus").textContent = messages.join("\n");
  scheduleSaveDraft();
  $("importBtn").disabled = false;
});

async function decode(file, ctxAudio) {
  return ctxAudio.decodeAudioData(await file.arrayBuffer());
}

function wrapText(c, text, maxWidth) {
  const paragraphs = String(text || "").split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let line = "";
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (c.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

const canvas = $("preview");
const ctx = canvas.getContext("2d");

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function drawHeartIcon(c, x, y, s = 26) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.moveTo(s * 0.5, s * 0.88);
  c.bezierCurveTo(s * 0.1, s * 0.62, 0, s * 0.34, s * 0.16, s * 0.16);
  c.bezierCurveTo(s * 0.3, s * 0.02, s * 0.45, s * 0.12, s * 0.5, s * 0.24);
  c.bezierCurveTo(s * 0.55, s * 0.12, s * 0.7, s * 0.02, s * 0.84, s * 0.16);
  c.bezierCurveTo(s, s * 0.34, s * 0.9, s * 0.62, s * 0.5, s * 0.88);
  c.closePath();
  c.stroke();
  c.restore();
}

function drawCommentIcon(c, x, y, s = 26) {
  c.save();
  c.translate(x, y);
  const r = s * 0.44;
  c.beginPath();
  c.arc(s * 0.5, s * 0.48, r, 0.28 * Math.PI, 2.15 * Math.PI);
  c.lineTo(s * 0.92, s * 0.92);
  c.closePath();
  c.stroke();
  c.restore();
}

function drawRepostIcon(c, x, y, s = 26) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.moveTo(s * 0.16, s * 0.44);
  c.lineTo(s * 0.16, s * 0.28);
  c.quadraticCurveTo(s * 0.16, s * 0.14, s * 0.32, s * 0.14);
  c.lineTo(s * 0.8, s * 0.14);
  c.stroke();
  c.beginPath();
  c.moveTo(s * 0.68, s * 0.03);
  c.lineTo(s * 0.82, s * 0.14);
  c.lineTo(s * 0.68, s * 0.25);
  c.stroke();
  c.beginPath();
  c.moveTo(s * 0.84, s * 0.56);
  c.lineTo(s * 0.84, s * 0.72);
  c.quadraticCurveTo(s * 0.84, s * 0.86, s * 0.68, s * 0.86);
  c.lineTo(s * 0.2, s * 0.86);
  c.stroke();
  c.beginPath();
  c.moveTo(s * 0.32, s * 0.75);
  c.lineTo(s * 0.18, s * 0.86);
  c.lineTo(s * 0.32, s * 0.97);
  c.stroke();
  c.restore();
}

function drawShareIcon(c, x, y, s = 26) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.moveTo(s * 0.08, s * 0.18);
  c.lineTo(s * 0.92, s * 0.18);
  c.lineTo(s * 0.48, s * 0.9);
  c.lineTo(s * 0.38, s * 0.5);
  c.closePath();
  c.stroke();
  c.beginPath();
  c.moveTo(s * 0.9, s * 0.18);
  c.lineTo(s * 0.38, s * 0.5);
  c.stroke();
  c.restore();
}

function drawBookmarkIcon(c, x, y, s = 26) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.moveTo(s * 0.2, s * 0.12);
  c.lineTo(s * 0.8, s * 0.12);
  c.lineTo(s * 0.8, s * 0.9);
  c.lineTo(s * 0.5, s * 0.68);
  c.lineTo(s * 0.2, s * 0.9);
  c.closePath();
  c.stroke();
  c.restore();
}

function drawBackgroundOn(c, W, H) {
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(1, "#1e293b");
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  const bgEl = state.bgElement || state.bgFile?._element;
  if (bgEl && bgEl.readyState !== 0) {
    const bw = bgEl.videoWidth || bgEl.naturalWidth || 0;
    const bh = bgEl.videoHeight || bgEl.naturalHeight || 0;
    if (bw > 0 && bh > 0) {
      try {
        const scale = Math.max(W / bw, H / bh);
        const dw = bw * scale;
        const dh = bh * scale;
        c.drawImage(bgEl, (W - dw) / 2, (H - dh) / 2, dw, dh);
        if (state.bgDim > 0) {
          c.fillStyle = `rgba(0, 0, 0, ${state.bgDim})`;
          c.fillRect(0, 0, W, H);
        }
      } catch {}
    }
  }
}

function drawOverlaysOn(c, W, H, globalTime) {
  for (const ov of state.overlays) {
    if (globalTime < ov.start || globalTime > ov.end) continue;
    const img = ov.element || ov.file?._element;
    if (!img) continue;
    const iw = img.naturalWidth || img.videoWidth || 0;
    const ih = img.naturalHeight || img.videoHeight || 0;
    if (!iw || !ih) continue;

    const dw = Math.round(W * ov.scale);
    const dh = Math.round(dw * (ih / iw));
    const dx = Math.round(W * ov.x - dw / 2);
    const dy = Math.round(H * ov.y - dh / 2);
    const rad = Math.min(ov.radius, Math.round(Math.min(dw, dh) / 2));

    c.save();
    c.shadowColor = "rgba(0,0,0,0.45)";
    c.shadowBlur = 22;
    c.shadowOffsetY = 6;
    roundRect(c, dx, dy, dw, dh, rad);
    c.fillStyle = "#ffffff";
    c.fill();
    c.restore();

    c.save();
    roundRect(c, dx, dy, dw, dh, rad);
    c.clip();
    try {
      c.drawImage(img, dx, dy, dw, dh);
    } catch {}
    c.restore();
  }
}

function drawCaptionOn(c, W, H) {
  const caption = $("caption").value.trim();
  if (!caption) return;
  c.textAlign = "center";
  c.font = "bold 48px system-ui";
  c.lineWidth = 8;
  c.strokeStyle = "#000000";
  c.strokeText(caption, W / 2, H - 90);
  c.fillStyle = "#ffffff";
  c.fillText(caption, W / 2, H - 90);
  c.textAlign = "left";
}

function drawSceneOn(c, W, H, index, globalTime = 0) {
  const post = state.posts[index] || defaultPost(index + 1);
  drawBackgroundOn(c, W, H);

  const file = state.media[index];
  const mediaEl = file?._element;
  let iw = 0;
  let ih = 0;
  if (mediaEl && mediaEl.readyState !== 0) {
    iw = mediaEl.videoWidth || mediaEl.naturalWidth || 0;
    ih = mediaEl.videoHeight || mediaEl.naturalHeight || 0;
  }
  const hasMedia = iw > 0 && ih > 0;
  const mediaMode = post.mediaMode || "inside_card";
  const isDark = state.cardTheme === "dark";

  c.save();
  c.translate(W / 2, H / 2 + state.cardOffsetY);
  c.scale(state.cardScale, state.cardScale);
  c.translate(-W / 2, -H / 2);

  if (hasMedia && mediaMode === "card_image") {
    const maxW = W - 72;
    const maxH = H - 280;
    const scale = Math.min(maxW / iw, maxH / ih);
    const dw = Math.round(iw * scale);
    const dh = Math.round(ih * scale);
    const dx = Math.round((W - dw) / 2);
    const dy = Math.round((H - dh) / 2 - 20);
    const radius = Math.min(state.cardRadius, Math.round(Math.min(dw, dh) * 0.2));

    c.save();
    c.fillStyle = isDark ? "#18181b" : "#ffffff";
    c.shadowColor = "rgba(0, 0, 0, 0.42)";
    c.shadowBlur = 32;
    c.shadowOffsetY = 10;
    roundRect(c, dx, dy, dw, dh, radius);
    c.fill();
    c.restore();

    c.save();
    roundRect(c, dx, dy, dw, dh, radius);
    c.clip();
    try {
      c.drawImage(mediaEl, dx, dy, dw, dh);
    } catch {}
    c.restore();

    c.strokeStyle = "rgba(255, 255, 255, 0.25)";
    c.lineWidth = 2;
    roundRect(c, dx, dy, dw, dh, radius);
    c.stroke();
  } else {
    const cardW = 640;
    const x = Math.round((W - cardW) / 2);
    const padX = 28;
    const padY = 28;
    const avatarR = 26;
    const contentX = x + padX + avatarR * 2 + 16;
    const contentW = x + cardW - padX - contentX;

    let fontSize = 28;
    let lineHeight = 38;
    c.font = `${fontSize}px system-ui, -apple-system, sans-serif`;
    let allLines = wrapText(c, post.text, contentW);
    const maxLines = hasMedia ? 12 : 24;
    if (allLines.length > (hasMedia ? 6 : 12)) {
      fontSize = 24;
      lineHeight = 33;
      c.font = `${fontSize}px system-ui, -apple-system, sans-serif`;
      allLines = wrapText(c, post.text, contentW);
    }
    if (allLines.length > (hasMedia ? 9 : 17)) {
      fontSize = 21;
      lineHeight = 29;
      c.font = `${fontSize}px system-ui, -apple-system, sans-serif`;
      allLines = wrapText(c, post.text, contentW);
    }
    const lines = allLines.slice(0, maxLines);
    const textHeight = lines.length ? lines.length * lineHeight : 0;

    let mediaH = 0;
    const mediaGap = lines.length ? 14 : 10;
    if (hasMedia) {
      const naturalH = Math.round(contentW * (ih / iw));
      mediaH = Math.min(Math.max(naturalH, 220), 480);
    }

    const headerRowH = 34;
    const footerGap = 20;
    const footerH = 34;
    const innerHeight =
      headerRowH +
      (textHeight ? 8 + textHeight : 0) +
      (hasMedia ? mediaGap + mediaH : 0) +
      footerGap +
      footerH;
    const cardH = Math.max(190, Math.min(1040, padY * 2 + innerHeight));
    const y = Math.round((H - cardH) / 2 - 20);

    c.save();
    c.fillStyle = isDark ? "#18181b" : "#ffffff";
    c.shadowColor = "rgba(0, 0, 0, 0.38)";
    c.shadowBlur = 30;
    c.shadowOffsetY = 10;
    roundRect(c, x, y, cardW, cardH, state.cardRadius);
    c.fill();
    c.restore();

    const avatarCx = x + padX + avatarR;
    const avatarCy = y + padY + avatarR;
    const avatarFile = state.avatars[index];
    const avatarEl = avatarFile?._element;
    const displayName = (post.user || "threads_user").replace(/^@/, "");

    if (avatarEl && (avatarEl.naturalWidth || 0) > 0) {
      c.save();
      c.beginPath();
      c.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
      c.clip();
      const aw = avatarEl.naturalWidth;
      const ah = avatarEl.naturalHeight;
      const ascale = Math.max((avatarR * 2) / aw, (avatarR * 2) / ah);
      const adw = aw * ascale;
      const adh = ah * ascale;
      c.drawImage(avatarEl, avatarCx - adw / 2, avatarCy - adh / 2, adw, adh);
      c.restore();
    } else {
      c.fillStyle = isDark ? "#3f3f46" : "#111827";
      c.beginPath();
      c.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ffffff";
      c.font = "bold 24px system-ui, -apple-system, sans-serif";
      c.textAlign = "center";
      c.fillText(displayName.slice(0, 1).toUpperCase(), avatarCx, avatarCy + 9);
      c.textAlign = "left";
    }

    const headerY = y + padY + 24;
    c.textAlign = "left";
    c.fillStyle = isDark ? "#fafafa" : "#0f172a";
    c.font = "bold 26px system-ui, -apple-system, sans-serif";
    c.fillText(displayName, contentX, headerY);

    const nameW = c.measureText(displayName).width;
    const timeText = String(post.timeAgo || "").trim();
    if (timeText) {
      c.fillStyle = isDark ? "#a1a1aa" : "#9ca3af";
      c.font = "25px system-ui, -apple-system, sans-serif";
      c.fillText(timeText, contentX + nameW + 12, headerY);
    }

    c.fillStyle = isDark ? "#a1a1aa" : "#9ca3af";
    const dotY = headerY - 8;
    const dotRight = x + cardW - padX - 4;
    for (let d = 0; d < 3; d++) {
      c.beginPath();
      c.arc(dotRight - d * 9, dotY, 2.6, 0, Math.PI * 2);
      c.fill();
    }

    let cursorY = y + padY + headerRowH;
    if (lines.length) {
      cursorY += 8;
      c.fillStyle = isDark ? "#f4f4f5" : "#111827";
      c.font = `${fontSize}px system-ui, -apple-system, sans-serif`;
      lines.forEach((line, i) => {
        c.fillText(line, contentX, cursorY + fontSize + i * lineHeight);
      });
      cursorY += textHeight;
    }

    if (hasMedia) {
      const mediaY = cursorY + mediaGap;
      const mediaRadius = Math.min(22, state.cardRadius);
      c.save();
      roundRect(c, contentX, mediaY, contentW, mediaH, mediaRadius);
      c.clip();
      c.fillStyle = isDark ? "#27272a" : "#f3f4f6";
      c.fillRect(contentX, mediaY, contentW, mediaH);
      try {
        const scale = Math.max(contentW / iw, mediaH / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        c.drawImage(mediaEl, contentX + (contentW - dw) / 2, mediaY + (mediaH - dh) / 2, dw, dh);
      } catch {}
      c.restore();

      c.strokeStyle = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.08)";
      c.lineWidth = 1.5;
      roundRect(c, contentX, mediaY, contentW, mediaH, mediaRadius);
      c.stroke();

      cursorY = mediaY + mediaH;
    }

    const iconY = cursorY + footerGap;
    const iconSize = 26;
    c.strokeStyle = isDark ? "#e4e4e7" : "#262626";
    c.lineWidth = 2.4;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.fillStyle = isDark ? "#d4d4d8" : "#4b5563";
    c.font = "23px system-ui, -apple-system, sans-serif";

    const items = [
      { draw: drawHeartIcon, value: post.likes },
      { draw: drawCommentIcon, value: post.replies },
      { draw: drawRepostIcon, value: post.reposts },
      { draw: drawShareIcon, value: post.shares },
      { draw: drawBookmarkIcon, value: "" }
    ];

    let ix = contentX;
    items.forEach((item) => {
      item.draw(c, ix, iconY, iconSize);
      ix += iconSize + 8;
      const val = String(item.value || "").trim();
      if (val) {
        c.fillText(val, ix, iconY + 21);
        ix += c.measureText(val).width + 26;
      } else {
        ix += 24;
      }
    });
  }

  c.restore();

  // Vẽ các ảnh lớp phủ (Overlay) từ trình chỉnh sửa CapCut
  drawOverlaysOn(c, W, H, globalTime);
  drawCaptionOn(c, W, H);
}

function drawCard(index, globalTime = 0) {
  drawSceneOn(ctx, canvas.width, canvas.height, index, globalTime);
}

function redrawMainPreview() {
  drawCard(state.activePreviewIndex, state.trimStart || 0);
}

function redrawAllPreviews() {
  redrawMainPreview();
  if (state.editorOpen) renderCapCutFrame();
}

function currentPostAt(t, starts) {
  let index = 0;
  for (let i = 0; i < starts.length; i++) if (t >= starts[i]) index = i;
  return Math.min(index, state.posts.length - 1);
}

function buildTimeline(durations) {
  if (state.voiceMode === "multi") {
    let t = 0;
    const starts = [];
    for (let i = 0; i < state.posts.length; i++) {
      starts.push(t);
      t += durations[i] || 5;
    }
    return { starts, total: t };
  }
  const starts = state.posts.map((_, i) => (i === 0 ? 0 : Number(state.starts[i] ?? i * 5)));
  const last = starts[starts.length - 1] || 0;
  const total = Math.max(last + 5, durations[0] || 0);
  return { starts, total };
}

function scheduleAudioSegment(ctxAudio, buffer, destNode, segStart, segEnd, trimStart, trimEnd, now, rate = 1, loop = false) {
  const overlapStart = Math.max(segStart, trimStart);
  const overlapEnd = Math.min(segEnd, trimEnd);
  if (overlapEnd <= overlapStart) return;

  const when = now + (overlapStart - trimStart);
  const offset = (overlapStart - segStart) * rate;
  const playDuration = overlapEnd - overlapStart;

  const source = ctxAudio.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.loop = loop;
  source.connect(destNode);
  source.start(when, loop ? offset % buffer.duration : offset);
  source.stop(when + playDuration);
}

async function renderVideo() {
  if (!state.posts.length) throw new Error("Hãy thêm ít nhất một Post.");
  const ctxAudio = new (window.AudioContext || window.webkitAudioContext)();
  state.audioContext = ctxAudio;
  await ctxAudio.resume();

  const decodedVoices = [];
  if (state.voiceMode === "single" && state.singleVoice) {
    decodedVoices[0] = await decode(state.singleVoice, ctxAudio);
  }
  if (state.voiceMode === "multi") {
    for (let i = 0; i < state.posts.length; i++) {
      if (state.voices[i]) decodedVoices[i] = await decode(state.voices[i], ctxAudio);
    }
  }
  const decodedMusic = [];
  for (let i = 0; i < state.posts.length; i++) {
    if (state.music[i]) decodedMusic[i] = await decode(state.music[i], ctxAudio);
  }

  const speed = Math.min(1.6, Math.max(1, Number(state.voiceSpeed) || 1));
  const decodedGlobalMusic = state.globalMusic ? await decode(state.globalMusic, ctxAudio) : null;
  const multiDurations = decodedVoices.map((b) => (b ? b.duration / speed : 5));
  const singleDuration = decodedVoices[0] ? decodedVoices[0].duration / speed : 0;
  const timeline = buildTimeline(state.voiceMode === "single" ? [singleDuration] : multiDurations);
  const fullTotal = timeline.total;
  const { start: trimStart, end: trimEnd } = getEffectiveTrim(fullTotal);
  const exportDuration = Math.max(0.5, trimEnd - trimStart);

  const dest = ctxAudio.createMediaStreamDestination();
  const gain = ctxAudio.createGain();
  gain.gain.value = 1;
  gain.connect(dest);
  gain.connect(ctxAudio.destination);

  if (state.bgElement && state.bgElement.tagName === "VIDEO") {
    state.bgElement.muted = true;
    state.bgElement.loop = true;
    state.bgElement.playsInline = true;
    syncBgVideoToTime(trimStart);
    await state.bgElement.play().catch(() => {});
  } else if (state.bgPreset === "custom" && state.bgFile) {
    if (state.bgFile.type.startsWith("image/")) {
      const img = new Image();
      img.src = state.bgUrl || URL.createObjectURL(state.bgFile);
      await img.decode().catch(() => {});
      state.bgElement = img;
    } else if (state.bgFile.type.startsWith("video/")) {
      const bgVideo = document.createElement("video");
      bgVideo.src = state.bgUrl || URL.createObjectURL(state.bgFile);
      bgVideo.muted = true;
      bgVideo.loop = true;
      bgVideo.playsInline = true;
      bgVideo.currentTime = 0;
      await bgVideo.play().catch(() => {});
      state.bgElement = bgVideo;
    }
  }

  for (const ov of state.overlays) {
    if (!ov.element && ov.file) {
      const img = new Image();
      img.src = ov.url || URL.createObjectURL(ov.file);
      await img.decode().catch(() => {});
      ov.element = img;
    }
  }

  for (let i = 0; i < state.posts.length; i++) {
    const av = state.avatars[i];
    if (av && !av._element) {
      const img = new Image();
      img.src = URL.createObjectURL(av);
      await img.decode().catch(() => {});
      av._element = img;
    }
    const file = state.media[i];
    if (!file) continue;
    if (file.type.startsWith("image/")) {
      if (!file._element) {
        const img = new Image();
        img.src = URL.createObjectURL(file);
        await img.decode();
        file._element = img;
      }
    } else if (file.type.startsWith("video/")) {
      const video = file._element || document.createElement("video");
      if (!video.src) video.src = URL.createObjectURL(file);
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      await video.play().catch(() => {});
      file._element = video;
    }
  }

  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...dest.stream.getAudioTracks()
  ]);
  const mime = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4;codecs=h264,aac",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ].find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const recorder = new MediaRecorder(
    stream,
    mime ? { mimeType: mime, videoBitsPerSecond: 5_000_000 } : { videoBitsPerSecond: 5_000_000 }
  );
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onerror = () => reject(new Error("MediaRecorder gặp lỗi khi xuất video."));
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || mime || "video/mp4" }));
  });

  const now = ctxAudio.currentTime + 0.15;
  if (state.voiceMode === "single" && decodedVoices[0]) {
    scheduleAudioSegment(ctxAudio, decodedVoices[0], gain, 0, decodedVoices[0].duration / speed, trimStart, trimEnd, now, speed, false);
  }
  if (state.voiceMode === "multi") {
    let segStart = 0;
    for (let i = 0; i < state.posts.length; i++) {
      const dur = decodedVoices[i] ? decodedVoices[i].duration / speed : 5;
      if (decodedVoices[i]) {
        scheduleAudioSegment(ctxAudio, decodedVoices[i], gain, segStart, segStart + dur, trimStart, trimEnd, now, speed, false);
      }
      segStart += dur;
    }
  }
  if (decodedGlobalMusic) {
    const bgGain = ctxAudio.createGain();
    bgGain.gain.value = state.musicVolume;
    bgGain.connect(gain);
    scheduleAudioSegment(ctxAudio, decodedGlobalMusic, bgGain, 0, fullTotal, trimStart, trimEnd, now, 1, true);
  }
  for (let i = 0; i < state.posts.length; i++) {
    if (!decodedMusic[i]) continue;
    const g = ctxAudio.createGain();
    g.gain.value = state.musicVolume;
    g.connect(gain);
    const s = timeline.starts[i] || 0;
    const e = i + 1 < state.posts.length ? timeline.starts[i + 1] : fullTotal;
    scheduleAudioSegment(ctxAudio, decodedMusic[i], g, s, e, trimStart, trimEnd, now, 1, true);
  }

  recorder.start();
  const wallStart = performance.now();
  await new Promise((resolve) => {
    function frame() {
      const elapsed = (performance.now() - wallStart) / 1000;
      const globalTime = trimStart + elapsed;
      if (elapsed >= exportDuration) {
        drawCard(currentPostAt(trimEnd, timeline.starts), trimEnd);
        resolve();
        return;
      }
      const idx = currentPostAt(globalTime, timeline.starts);
      drawCard(idx, globalTime);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  recorder.stop();
  const blob = await finished;
  if (state.bgElement && typeof state.bgElement.pause === "function") {
    state.bgElement.pause();
  }
  ctxAudio.close();
  return blob;
}

$("previewBtn").addEventListener("click", () => {
  openCapCutEditor();
});

function ensureShareCapCutButton() {
  const dl = $("download");
  if (!dl || $("shareToCapCutBtn")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "shareToCapCutBtn";
  btn.hidden = true;
  btn.textContent = "📤 Mở thẳng bằng CapCut / Chia sẻ";
  btn.style.cssText =
    "width:100%;margin-top:10px;padding:12px 16px;border-radius:14px;background:#111827;color:#ffffff;font-weight:700;font-size:14px;border:none;cursor:pointer;";
  dl.insertAdjacentElement("afterend", btn);

  btn.addEventListener("click", async () => {
    const file = state.lastExportedFile;
    if (!file) return;
    try {
      if (navigator.share) {
        await navigator.share({
          files: [file],
          title: "Threads Video"
        });
      } else {
        $("exportStatus").textContent =
          "Trình duyệt này chưa hỗ trợ chia sẻ trực tiếp — đang tự tải video về máy để bạn mở trong CapCut.";
        $("download")?.click();
      }
    } catch (err) {
      if (err?.name !== "AbortError") {
        $("exportStatus").textContent =
          `Không chia sẻ trực tiếp được (${err?.message || "giới hạn trình duyệt"}) — bạn bấm 'Tải video đã xuất' rồi mở trong CapCut nhé.`;
      }
    }
  });
}

ensureShareCapCutButton();

$("exportBtn").addEventListener("click", async () => {
  $("exportBtn").disabled = true;
  $("exportStatus").textContent = "Đang dựng video… Giữ trình duyệt mở.";
  try {
    const rawBlob = await renderVideo();
    let finalBlob = rawBlob;
    let isStandardMp4 = false;

    $("exportStatus").textContent = "Đang chuẩn hoá sang MP4 chuẩn CapCut & TikTok…";
    try {
      const convRes = await fetch("/api/convert-mp4", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: rawBlob
      });
      if (convRes.ok) {
        const mp4Blob = await convRes.blob();
        if (mp4Blob.size > 0) {
          finalBlob = new Blob([mp4Blob], { type: "video/mp4" });
          isStandardMp4 = true;
        }
      }
    } catch {
      // Fallback to raw recording if conversion fails
    }

    const isMp4 = isStandardMp4 || /mp4/i.test(finalBlob.type || "");
    const ext = isMp4 ? "mp4" : "webm";
    const fileName = `threads-video.${ext}`;
    state.lastExportedFile = new File([finalBlob], fileName, { type: isMp4 ? "video/mp4" : "video/webm" });
    const url = URL.createObjectURL(finalBlob);
    $("download").href = url;
    $("download").download = fileName;
    $("download").hidden = false;
    if ($("shareToCapCutBtn")) $("shareToCapCutBtn").hidden = false;
    $("exportStatus").textContent = `Đã xuất video ${ext.toUpperCase()}${isStandardMp4 ? " chuẩn CapCut/TikTok" : ""} (${(finalBlob.size / 1024 / 1024).toFixed(1)} MB).`;
  } catch (error) {
    $("exportStatus").textContent = error.message || "Không thể xuất video.";
  } finally {
    $("exportBtn").disabled = false;
  }
});

drawCard(0, 0);
