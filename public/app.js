const $ = (id) => document.getElementById(id);
const MAX_POSTS = 5;

const VOICE_OPTIONS = [
  { id: "hoaimy", label: "Nữ Hoài My (Tự nhiên)" },
  { id: "hoaimy_fast", label: "Nữ Review nhanh (Sôi nổi)" },
  { id: "hoaimy_soft", label: "Nữ Kể chuyện (Nhẹ nhàng)" },
  { id: "namminh", label: "Nam Minh (Tự nhiên)" },
  { id: "namminh_deep", label: "Nam Trầm (Kể chuyện)" },
  { id: "google_vi", label: "Chị Google (TikTok/Shorts)" }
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
  audioContext: null
};

const defaultPost = (n) => ({
  user: `threads_user_${n}`,
  timeAgo: n === 1 ? "17 giờ" : "23 giờ",
  text: "",
  likes: "",
  replies: "",
  reposts: "",
  shares: "",
  mediaMode: "inside_card",
  voicePreset: n % 2 === 1 ? "hoaimy" : "namminh"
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
    drawCard(0, 0);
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
    drawCard(0, 0);
  };
  video.onseeked = () => {
    if (state.bgPreset === presetId) drawCard(0, 0);
  };
  video.onerror = () => {
    if (state.bgPreset !== presetId) return;
    state.bgElement = null;
    if (statusEl) {
      statusEl.textContent = `Chưa tìm thấy tệp ${opt.url} trên máy chủ (đang dùng nền tối mặc định).`;
    }
    drawCard(0, 0);
  };
  video.load();
}

async function generateAiVoiceForPost(i, btnEl, statusEl) {
  const post = state.posts[i];
  const text = String(post?.text || "").trim();
  if (!text) {
    statusEl.textContent = "Hãy nhập nội dung Post trước khi tạo giọng.";
    return;
  }

  btnEl.disabled = true;
  const oldLabel = btnEl.textContent;
  btnEl.textContent = "Đang tạo giọng AI...";
  statusEl.textContent = "";

  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        voice: post.voicePreset || "hoaimy"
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

    state.voiceMode = "multi";
    if ($("voiceMode")) $("voiceMode").value = "multi";
    if ($("singleVoiceBox")) $("singleVoiceBox").hidden = true;
    if ($("multiVoiceBox")) $("multiVoiceBox").hidden = false;

    renderPosts();
  } catch (error) {
    statusEl.textContent = error.message || "Không tạo được giọng đọc AI.";
    btnEl.disabled = false;
    btnEl.textContent = oldLabel;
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
        <div class="media-holder">${state.mediaUrls[i] ? (state.media[i]?.type.startsWith("video/") ? `<video class="media-preview" src="${state.mediaUrls[i]}" controls></video>` : `<img class="media-preview" src="${state.mediaUrls[i]}" alt="Media Post ${i + 1}" style="border-radius:16px;">`) : ""}</div>
      </div>
      <div style="margin-top:10px;padding:10px;border:1px solid #e5e7eb;border-radius:12px;background:#f8fafc;">
        <label style="margin-top:0;">Giọng đọc AI cho Post ${i + 1}</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px;">
          <select data-field="voicePreset" style="flex:1;min-width:170px;">
            ${VOICE_OPTIONS.map((v) => `<option value="${v.id}" ${post.voicePreset === v.id ? "selected" : ""}>${v.label}</option>`).join("")}
          </select>
          <button type="button" class="ai-voice-btn" data-ai-voice="${i}" style="padding:8px 12px;border-radius:10px;border:none;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;">🔊 Tạo giọng bằng AI</button>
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
        if (el.dataset.field !== "voicePreset") drawCard(i, 0);
      });
    });

    const avatarInput = card.querySelector("[data-avatar]");
    avatarInput.addEventListener("change", () => {
      const file = avatarInput.files?.[0];
      if (!file) return;
      if (state.avatarUrls[i]) URL.revokeObjectURL(state.avatarUrls[i]);
      state.avatars[i] = file;
      state.avatarUrls[i] = URL.createObjectURL(file);
      preloadMediaElement(file, () => drawCard(i, 0));
    });

    const mediaInput = card.querySelector("[data-media]");
    mediaInput.addEventListener("change", () => {
      const file = mediaInput.files?.[0];
      if (!file) return;
      if (state.mediaUrls[i]) URL.revokeObjectURL(state.mediaUrls[i]);
      state.media[i] = file;
      state.mediaUrls[i] = URL.createObjectURL(file);
      preloadMediaElement(file, () => drawCard(i, 0));
      renderPosts();
    });

    const aiBtn = card.querySelector("[data-ai-voice]");
    const aiStatus = card.querySelector(".ai-voice-status");
    if (aiBtn) {
      aiBtn.addEventListener("click", () => generateAiVoiceForPost(i, aiBtn, aiStatus));
    }
  });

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
          drawCard(0, 0);
        });
      } else {
        state.bgElement = null;
        statusEl.textContent = "Hãy chọn video hoặc ảnh nền từ máy.";
        drawCard(0, 0);
      }
    } else if (state.bgPreset === "none") {
      state.bgElement = null;
      statusEl.textContent = "";
      drawCard(0, 0);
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
      drawCard(0, 0);
    });
  });

  dimRange.addEventListener("input", () => {
    const pct = Number(dimRange.value) || 0;
    state.bgDim = pct / 100;
    dimLabel.textContent = `${pct}%`;
    drawCard(0, 0);
  });
}

function renderAll() {
  renderPosts();
  renderAudioInputs();
  renderTimings();
  $("addPost").disabled = activeCount() >= MAX_POSTS;
}

for (let i = 0; i < 3; i++) state.posts.push(defaultPost(i + 1));
mountBackgroundControls();
renderAll();
loadBuiltinBgVideo(state.bgPreset);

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
  state.singleVoice = $("singleVoice").files?.[0] || null;
});

$("importBtn").addEventListener("click", async () => {
  const urls = $("threadUrl").value.split(/\n+/).map((s) => s.trim()).filter(Boolean).slice(0, MAX_POSTS);
  if (!urls.length) {
    $("importStatus").textContent = "Bạn hãy dán link Threads trước.";
    return;
  }
  $("importBtn").disabled = true;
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
      const post = state.posts[imported];
      post.text = data.text || "";
      post.user = extractUsernameFromUrl(data.url || url, "threads_user_" + (imported + 1));
      messages.push(`Post ${imported + 1}: ${data.text ? "đã nhập nội dung" : "Meta không trả về văn bản"}. ${data.note}`);
      imported++;
    } catch (error) {
      messages.push(`Không nhập được ${url}: ${error.message}`);
    }
  }
  renderPosts();
  drawCard(0, 0);
  $("importStatus").textContent = messages.join("\n");
  $("importBtn").disabled = false;
});

function getStart(i) {
  if (state.voiceMode === "multi") {
    let t = 0;
    for (let n = 0; n < i; n++) t += state.voices[n] ? awaitableDuration(state.voices[n]) : 5;
    return t;
  }
  return Number(state.starts[i] ?? i * 5);
}

function awaitableDuration(file) {
  return file?._duration || 5;
}

async function decode(file, ctx) {
  return ctx.decodeAudioData(await file.arrayBuffer());
}

function wrapText(ctx, text, maxWidth) {
  const paragraphs = String(text || "").split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let line = "";
    for (const word of words) {
      const test = line ? line + " " + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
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

function drawBackground(W, H) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0f172a");
  bg.addColorStop(1, "#1e293b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const bgEl = state.bgElement || state.bgFile?._element;
  if (bgEl && bgEl.readyState !== 0) {
    const bw = bgEl.videoWidth || bgEl.naturalWidth || 0;
    const bh = bgEl.videoHeight || bgEl.naturalHeight || 0;
    if (bw > 0 && bh > 0) {
      try {
        const scale = Math.max(W / bw, H / bh);
        const dw = bw * scale;
        const dh = bh * scale;
        ctx.drawImage(bgEl, (W - dw) / 2, (H - dh) / 2, dw, dh);
        if (state.bgDim > 0) {
          ctx.fillStyle = `rgba(0, 0, 0, ${state.bgDim})`;
          ctx.fillRect(0, 0, W, H);
        }
      } catch {}
    }
  }
}

function drawCaption(W, H) {
  const caption = $("caption").value.trim();
  if (!caption) return;
  ctx.textAlign = "center";
  ctx.font = "bold 48px system-ui";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#000000";
  ctx.strokeText(caption, W / 2, H - 90);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(caption, W / 2, H - 90);
  ctx.textAlign = "left";
}

function drawCard(index, timestamp = 0) {
  const W = canvas.width;
  const H = canvas.height;
  const post = state.posts[index] || defaultPost(index + 1);

  drawBackground(W, H);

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

  if (hasMedia && mediaMode === "card_image") {
    const maxW = W - 72;
    const maxH = H - 280;
    const scale = Math.min(maxW / iw, maxH / ih);
    const dw = Math.round(iw * scale);
    const dh = Math.round(ih * scale);
    const dx = Math.round((W - dw) / 2);
    const dy = Math.round((H - dh) / 2 - 20);
    const radius = Math.min(34, Math.round(Math.min(dw, dh) * 0.14));

    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 10;
    roundRect(ctx, dx, dy, dw, dh, radius);
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRect(ctx, dx, dy, dw, dh, radius);
    ctx.clip();
    try {
      ctx.drawImage(mediaEl, dx, dy, dw, dh);
    } catch {}
    ctx.restore();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 2;
    roundRect(ctx, dx, dy, dw, dh, radius);
    ctx.stroke();

    drawCaption(W, H);
    return;
  }

  const cardW = 640;
  const x = Math.round((W - cardW) / 2);
  const padX = 28;
  const padY = 28;
  const avatarR = 26;
  const contentX = x + padX + avatarR * 2 + 16;
  const contentW = x + cardW - padX - contentX;

  ctx.font = "28px system-ui, -apple-system, sans-serif";
  const allLines = wrapText(ctx, post.text, contentW);
  const maxLines = hasMedia ? 6 : 14;
  const lines = allLines.slice(0, maxLines);
  const lineHeight = 38;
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
  const cardH = Math.max(190, Math.min(980, padY * 2 + innerHeight));
  const y = Math.round((H - cardH) / 2 - 20);

  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 10;
  roundRect(ctx, x, y, cardW, cardH, 34);
  ctx.fill();
  ctx.restore();

  const avatarCx = x + padX + avatarR;
  const avatarCy = y + padY + avatarR;
  const avatarFile = state.avatars[index];
  const avatarEl = avatarFile?._element;
  const displayName = (post.user || "threads_user").replace(/^@/, "");

  if (avatarEl && (avatarEl.naturalWidth || 0) > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
    ctx.clip();
    const aw = avatarEl.naturalWidth;
    const ah = avatarEl.naturalHeight;
    const ascale = Math.max((avatarR * 2) / aw, (avatarR * 2) / ah);
    const adw = aw * ascale;
    const adh = ah * ascale;
    ctx.drawImage(avatarEl, avatarCx - adw / 2, avatarCy - adh / 2, adw, adh);
    ctx.restore();
  } else {
    ctx.fillStyle = "#111827";
    ctx.beginPath();
    ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 24px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(displayName.slice(0, 1).toUpperCase(), avatarCx, avatarCy + 9);
    ctx.textAlign = "left";
  }

  const headerY = y + padY + 24;
  ctx.textAlign = "left";
  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(displayName, contentX, headerY);

  const nameW = ctx.measureText(displayName).width;
  const timeText = String(post.timeAgo || "").trim();
  if (timeText) {
    ctx.fillStyle = "#9ca3af";
    ctx.font = "25px system-ui, -apple-system, sans-serif";
    ctx.fillText(timeText, contentX + nameW + 12, headerY);
  }

  ctx.fillStyle = "#9ca3af";
  const dotY = headerY - 8;
  const dotRight = x + cardW - padX - 4;
  for (let d = 0; d < 3; d++) {
    ctx.beginPath();
    ctx.arc(dotRight - d * 9, dotY, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  let cursorY = y + padY + headerRowH;
  if (lines.length) {
    cursorY += 8;
    ctx.fillStyle = "#111827";
    ctx.font = "28px system-ui, -apple-system, sans-serif";
    lines.forEach((line, i) => {
      ctx.fillText(line, contentX, cursorY + 26 + i * lineHeight);
    });
    cursorY += textHeight;
  }

  if (hasMedia) {
    const mediaY = cursorY + mediaGap;
    const mediaRadius = 22;
    ctx.save();
    roundRect(ctx, contentX, mediaY, contentW, mediaH, mediaRadius);
    ctx.clip();
    ctx.fillStyle = "#f3f4f6";
    ctx.fillRect(contentX, mediaY, contentW, mediaH);
    try {
      const scale = Math.max(contentW / iw, mediaH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(mediaEl, contentX + (contentW - dw) / 2, mediaY + (mediaH - dh) / 2, dw, dh);
    } catch {}
    ctx.restore();

    ctx.strokeStyle = "rgba(0, 0, 0, 0.08)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, contentX, mediaY, contentW, mediaH, mediaRadius);
    ctx.stroke();

    cursorY = mediaY + mediaH;
  }

  const iconY = cursorY + footerGap;
  const iconSize = 26;
  ctx.strokeStyle = "#262626";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.fillStyle = "#4b5563";
  ctx.font = "23px system-ui, -apple-system, sans-serif";

  const items = [
    { draw: drawHeartIcon, value: post.likes },
    { draw: drawCommentIcon, value: post.replies },
    { draw: drawRepostIcon, value: post.reposts },
    { draw: drawShareIcon, value: post.shares },
    { draw: drawBookmarkIcon, value: "" }
  ];

  let ix = contentX;
  items.forEach((item) => {
    item.draw(ctx, ix, iconY, iconSize);
    ix += iconSize + 8;
    const val = String(item.value || "").trim();
    if (val) {
      ctx.fillText(val, ix, iconY + 21);
      ix += ctx.measureText(val).width + 26;
    } else {
      ix += 24;
    }
  });

  drawCaption(W, H);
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

  const multiDurations = decodedVoices.map((b) => b?.duration || 5);
  const timeline = buildTimeline(state.voiceMode === "single" ? [decodedVoices[0]?.duration || 0] : multiDurations);
  const total = timeline.total;
  const dest = ctxAudio.createMediaStreamDestination();
  const gain = ctxAudio.createGain();
  gain.gain.value = 1;
  gain.connect(dest);
  gain.connect(ctxAudio.destination);

  // Chuẩn bị chạy video nền (parkour tích hợp hoặc tệp tự chọn)
  if (state.bgElement && state.bgElement.tagName === "VIDEO") {
    state.bgElement.muted = true;
    state.bgElement.loop = true;
    state.bgElement.playsInline = true;
    state.bgElement.currentTime = 0;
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
  const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((t) =>
    MediaRecorder.isTypeSupported(t)
  ) || "";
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
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
  });

  const now = ctxAudio.currentTime + 0.15;
  if (state.voiceMode === "single" && decodedVoices[0]) {
    const source = ctxAudio.createBufferSource();
    source.buffer = decodedVoices[0];
    source.connect(gain);
    source.start(now);
  }
  if (state.voiceMode === "multi") {
    let start = 0;
    for (let i = 0; i < state.posts.length; i++) {
      if (decodedVoices[i]) {
        const source = ctxAudio.createBufferSource();
        source.buffer = decodedVoices[i];
        source.connect(gain);
        source.start(now + start);
      }
      start += decodedVoices[i]?.duration || 5;
    }
  }
  for (let i = 0; i < state.posts.length; i++) {
    if (!decodedMusic[i]) continue;
    const source = ctxAudio.createBufferSource();
    source.buffer = decodedMusic[i];
    const g = ctxAudio.createGain();
    g.gain.value = 0.3;
    source.connect(g);
    g.connect(gain);
    const start = timeline.starts[i] || 0;
    const end = i + 1 < state.posts.length ? timeline.starts[i + 1] : total;
    if (end > start) {
      source.start(now + start);
      source.stop(now + end);
    }
  }

  recorder.start();
  const wallStart = performance.now();
  await new Promise((resolve) => {
    function frame() {
      const t = (performance.now() - wallStart) / 1000;
      if (t >= total) {
        drawCard(state.posts.length - 1, total);
        resolve();
        return;
      }
      const idx = currentPostAt(t, timeline.starts);
      drawCard(idx, t - (timeline.starts[idx] || 0));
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
  const starts = state.posts.map((_, i) => Number(state.starts[i] ?? i * 5));
  drawCard(currentPostAt(0, starts), 0);
});

$("exportBtn").addEventListener("click", async () => {
  $("exportBtn").disabled = true;
  $("exportStatus").textContent = "Đang dựng video… Giữ trình duyệt mở.";
  try {
    const blob = await renderVideo();
    const url = URL.createObjectURL(blob);
    $("download").href = url;
    $("download").hidden = false;
    $("exportStatus").textContent = `Đã xuất video (${(blob.size / 1024 / 1024).toFixed(1)} MB). Nhấn Tải video đã xuất.`;
  } catch (error) {
    $("exportStatus").textContent = error.message || "Không thể xuất video.";
  } finally {
    $("exportBtn").disabled = false;
  }
});

drawCard(0, 0);
