const $ = (id) => document.getElementById(id);
const MAX_POSTS = 5;
const state = {
  posts: [],
  voiceMode: "single",
  singleVoice: null,
  voices: Array(MAX_POSTS).fill(null),
  music: Array(MAX_POSTS).fill(null),
  media: Array(MAX_POSTS).fill(null),
  mediaUrls: Array(MAX_POSTS).fill(null),
  starts: [0, 5, 10, 15, 20],
  audioContext: null
};

const defaultPost = (n) => ({ user: `threads_user_${n}`, text: "", likes: "", replies: "", reposts: "", shares: "" });

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}

function activeCount() { return state.posts.length; }

function renderPosts() {
  $("posts").innerHTML = state.posts.map((post, i) => `
    <article class="post-card" data-post="${i}">
      <div class="post-top"><strong>Post ${i + 1}</strong>${i ? `<button class="small remove-post" data-index="${i}">Xoá</button>` : ""}</div>
      <label>Tên tài khoản</label><input data-field="user" value="${escapeHtml(post.user)}" placeholder="username">
      <label>Nội dung</label><textarea data-field="text" placeholder="Dán nội dung Post ${i + 1}...">${escapeHtml(post.text)}</textarea>
      <div class="file-cell">
        <label>Ảnh hoặc video của Post ${i + 1}</label>
        <input type="file" data-media="${i}" accept="image/*,video/*">
        <div class="media-holder">${state.mediaUrls[i] ? (state.media[i]?.type.startsWith("video/") ? `<video class="media-preview" src="${state.mediaUrls[i]}" controls></video>` : `<img class="media-preview" src="${state.mediaUrls[i]}" alt="Media Post ${i+1}">`) : ""}</div>
      </div>
    </article>`).join("");

  $("posts").querySelectorAll(".post-card").forEach(card => {
    const i = Number(card.dataset.post);
    card.querySelectorAll("[data-field]").forEach(el => {
      el.addEventListener("input", () => state.posts[i][el.dataset.field] = el.value);
    });
    const mediaInput = card.querySelector("[data-media]");
    mediaInput.addEventListener("change", () => {
      const file = mediaInput.files?.[0];
      if (!file) return;
      if (state.mediaUrls[i]) URL.revokeObjectURL(state.mediaUrls[i]);
      state.media[i] = file;
      state.mediaUrls[i] = URL.createObjectURL(file);
      renderPosts();
    });
  });
  $("posts").querySelectorAll(".remove-post").forEach(btn => btn.addEventListener("click", () => {
    const i = Number(btn.dataset.index);
    state.posts.splice(i, 1);
    state.media.splice(i, 1); state.mediaUrls.splice(i, 1);
    state.voices.splice(i, 1); state.music.splice(i, 1);
    state.starts.splice(i, 1);
    renderAll();
  }));
}

function renderAudioInputs() {
  $("voiceFiles").innerHTML = state.posts.map((_, i) => `
    <div class="file-cell"><label>Giọng Post ${i+1}</label><input type="file" accept="audio/*" data-voice="${i}"></div>`).join("");
  $("musicFiles").innerHTML = state.posts.map((_, i) => `
    <div class="file-cell"><label>Nhạc Post ${i+1}</label><input type="file" accept="audio/*" data-music="${i}"></div>`).join("");
  $("voiceFiles").querySelectorAll("[data-voice]").forEach(el => el.addEventListener("change", () => {
    state.voices[Number(el.dataset.voice)] = el.files?.[0] || null;
  }));
  $("musicFiles").querySelectorAll("[data-music]").forEach(el => el.addEventListener("change", () => {
    state.music[Number(el.dataset.music)] = el.files?.[0] || null;
  }));
}

function renderTimings() {
  $("timings").innerHTML = state.posts.map((_, i) => `
    <div class="file-cell"><label>Post ${i+1} bắt đầu (giây)</label>
    <input type="number" min="0" step=".1" data-start="${i}" value="${Number(state.starts[i] ?? i*5)}" ${i===0?"disabled":""}></div>`).join("");
  $("timings").querySelectorAll("[data-start]").forEach(el => el.addEventListener("input", () => {
    state.starts[Number(el.dataset.start)] = Math.max(0, Number(el.value) || 0);
  }));
}

function renderAll() {
  renderPosts(); renderAudioInputs(); renderTimings();
  $("addPost").disabled = activeCount() >= MAX_POSTS;
}
function addPost() {
  if (activeCount() >= MAX_POSTS) return;
  state.posts.push(defaultPost(activeCount()+1));
  renderAll();
}
for (let i=0;i<3;i++) state.posts.push(defaultPost(i+1));
renderAll();

$("addPost").addEventListener("click", addPost);
$("voiceMode").addEventListener("change", () => {
  state.voiceMode = $("voiceMode").value;
  $("singleVoiceBox").hidden = state.voiceMode !== "single";
  $("multiVoiceBox").hidden = state.voiceMode !== "multi";
});
$("singleVoice").addEventListener("change", () => state.singleVoice = $("singleVoice").files?.[0] || null);

$("importBtn").addEventListener("click", async () => {
  const urls = $("threadUrl").value.split(/\n+/).map(s=>s.trim()).filter(Boolean).slice(0, MAX_POSTS);
  if (!urls.length) { $("importStatus").textContent = "Bạn hãy dán link Threads trước."; return; }
  $("importBtn").disabled = true;
  let imported = 0;
  const messages = [];
  for (const url of urls) {
    try {
      const response = await fetch("/api/threads/import", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({url})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không nhập được.");
      if (imported >= state.posts.length && state.posts.length < MAX_POSTS) addPost();
      const post = state.posts[imported];
      post.text = data.text || "";
      post.user = "threads_user_" + (imported+1);
      messages.push(`Post ${imported+1}: ${data.text ? "đã nhập nội dung" : "Meta không trả về văn bản"}. ${data.note}`);
      imported++;
    } catch (error) {
      messages.push(`Không nhập được ${url}: ${error.message}`);
    }
  }
  renderPosts();
  $("importStatus").textContent = messages.join("\n");
  $("importBtn").disabled = false;
});

function getStart(i) {
  if (state.voiceMode === "multi") {
    let t = 0;
    for (let n=0;n<i;n++) t += state.voices[n] ? awaitableDuration(state.voices[n]) : 5;
    return t;
  }
  return Number(state.starts[i] ?? i*5);
}
function awaitableDuration(file) {
  // Duration is resolved when the file is decoded for export; timing inputs are the fallback.
  return file?._duration || 5;
}

async function decode(file, ctx) {
  return ctx.decodeAudioData(await file.arrayBuffer());
}
function wrapText(ctx, text, maxWidth) {
  const words = String(text || "").split(/\s+/); const lines=[]; let line="";
  for (const word of words) {
    const test = line ? line+" "+word : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line=word; }
    else line=test;
  }
  if (line) lines.push(line);
  return lines;
}

const canvas = $("preview");
const ctx = canvas.getContext("2d");
function drawCard(index, timestamp=0) {
  const W=canvas.width,H=canvas.height,post=state.posts[index];
  ctx.fillStyle="#111827";ctx.fillRect(0,0,W,H);
  const file=state.media[index];
  const mediaEl=file?._element;
  if (mediaEl && mediaEl.readyState !== 0) {
    try {
      const iw=mediaEl.videoWidth||mediaEl.naturalWidth, ih=mediaEl.videoHeight||mediaEl.naturalHeight;
      if (iw&&ih) {
        const scale=Math.max(W/iw,H/ih),dw=iw*scale,dh=ih*scale;
        ctx.drawImage(mediaEl,(W-dw)/2,(H-dh)/2,dw,dh);
        ctx.fillStyle="rgba(0,0,0,.25)";ctx.fillRect(0,0,W,H);
      }
    } catch {}
  }
  const cardW=620, x=50, y=230, pad=34;
  ctx.fillStyle="#fff";ctx.shadowColor="rgba(0,0,0,.25)";ctx.shadowBlur=24;
  roundRect(ctx,x,y,cardW,700,28);ctx.fill();ctx.shadowBlur=0;
  ctx.fillStyle="#2563eb";ctx.beginPath();ctx.arc(x+pad+26,y+pad+26,26,0,Math.PI*2);ctx.fill();
  ctx.fillStyle="#fff";ctx.font="bold 26px system-ui";ctx.textAlign="center";ctx.fillText((post.user||"u").slice(0,1).toUpperCase(),x+pad+26,y+pad+35);
  ctx.textAlign="left";ctx.fillStyle="#111827";ctx.font="bold 27px system-ui";ctx.fillText(post.user||"threads_user",x+pad+70,y+pad+18);
  ctx.fillStyle="#89909b";ctx.font="22px system-ui";ctx.fillText("Threads",x+pad+70,y+pad+50);
  ctx.fillStyle="#111827";ctx.font="30px system-ui";
  const lines=wrapText(ctx,post.text,cardW-pad*2);
  lines.slice(0,12).forEach((line,i)=>ctx.fillText(line,x+pad,y+140+i*42));
  ctx.fillStyle="#747b86";ctx.font="24px system-ui";
  ctx.fillText(`♡ ${post.likes||"—"}     ◯ ${post.replies||"—"}     ⇄ ${post.reposts||"—"}`,x+pad,y+625);
  const caption=$("caption").value.trim();
  if(caption){ctx.textAlign="center";ctx.font="bold 48px system-ui";ctx.lineWidth=8;ctx.strokeStyle="#000";ctx.strokeText(caption,W/2,H-100);ctx.fillStyle="#fff";ctx.fillText(caption,W/2,H-100);ctx.textAlign="left";}
}
function roundRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}

function currentPostAt(t, starts) {
  let index=0;
  for(let i=0;i<starts.length;i++) if(t>=starts[i]) index=i;
  return Math.min(index,state.posts.length-1);
}
function buildTimeline(durations) {
  if (state.voiceMode === "multi") {
    let t=0; const starts=[];
    for(let i=0;i<state.posts.length;i++){starts.push(t);t+=durations[i]||5;}
    return {starts,total:t};
  }
  const starts=state.posts.map((_,i)=>i===0?0:Number(state.starts[i]??i*5));
  const last=starts[starts.length-1]||0;
  const total=Math.max(last+5,durations[0]||0);
  return {starts,total};
}

async function renderVideo() {
  if (!state.posts.length) throw new Error("Hãy thêm ít nhất một Post.");
  const ctxAudio = new (window.AudioContext||window.webkitAudioContext)();
  state.audioContext=ctxAudio;
  await ctxAudio.resume();

  const decodedVoices=[];
  if(state.voiceMode==="single" && state.singleVoice) decodedVoices[0]=await decode(state.singleVoice,ctxAudio);
  if(state.voiceMode==="multi"){
    for(let i=0;i<state.posts.length;i++) if(state.voices[i]) decodedVoices[i]=await decode(state.voices[i],ctxAudio);
  }
  const decodedMusic=[];
  for(let i=0;i<state.posts.length;i++) if(state.music[i]) decodedMusic[i]=await decode(state.music[i],ctxAudio);

  const multiDurations=decodedVoices.map(b=>b?.duration||5);
  const timeline=buildTimeline(state.voiceMode==="single"?[decodedVoices[0]?.duration||0]:multiDurations);
  const total=timeline.total;
  const dest=ctxAudio.createMediaStreamDestination();
  const gain=ctxAudio.createGain();gain.gain.value=1;gain.connect(dest);gain.connect(ctxAudio.destination);

  // Prepare media elements for canvas drawing.
  for(let i=0;i<state.posts.length;i++){
    const file=state.media[i]; if(!file) continue;
    if(file.type.startsWith("image/")){
      const img=new Image();img.src=URL.createObjectURL(file);await img.decode();file._element=img;
    } else if(file.type.startsWith("video/")){
      const video=document.createElement("video");video.src=URL.createObjectURL(file);video.muted=true;video.loop=true;video.playsInline=true;await video.play().catch(()=>{});file._element=video;
    }
  }

  const stream=new MediaStream([...canvas.captureStream(30).getVideoTracks(),...dest.stream.getAudioTracks()]);
  const mime=["video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(t=>MediaRecorder.isTypeSupported(t))||"";
  const recorder=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:5_000_000}:{videoBitsPerSecond:5_000_000});
  const chunks=[];
  const finished=new Promise((resolve,reject)=>{
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    recorder.onerror=()=>reject(new Error("MediaRecorder gặp lỗi khi xuất video."));
    recorder.onstop=()=>resolve(new Blob(chunks,{type:recorder.mimeType||"video/webm"}));
  });

  const now=ctxAudio.currentTime+0.15;
  if(state.voiceMode==="single" && decodedVoices[0]){
    const source=ctxAudio.createBufferSource();source.buffer=decodedVoices[0];source.connect(gain);source.start(now);
  }
  if(state.voiceMode==="multi"){
    let start=0;
    for(let i=0;i<state.posts.length;i++){
      if(decodedVoices[i]){
        const source=ctxAudio.createBufferSource();source.buffer=decodedVoices[i];source.connect(gain);source.start(now+start);
      }
      start+=decodedVoices[i]?.duration||5;
    }
  }
  for(let i=0;i<state.posts.length;i++){
    if(!decodedMusic[i])continue;
    const source=ctxAudio.createBufferSource();source.buffer=decodedMusic[i];
    const g=ctxAudio.createGain();g.gain.value=.30;source.connect(g);g.connect(gain);
    const start=timeline.starts[i]||0;
    const end=i+1<state.posts.length?timeline.starts[i+1]:total;
    if(end>start){source.start(now+start);source.stop(now+end);}
  }

  recorder.start();
  const wallStart=performance.now();
  await new Promise(resolve=>{
    function frame(){
      const t=(performance.now()-wallStart)/1000;
      if(t>=total){drawCard(state.posts.length-1,total);resolve();return;}
      const idx=currentPostAt(t,timeline.starts);
      drawCard(idx,t-(timeline.starts[idx]||0));
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  recorder.stop();
  const blob=await finished;
  ctxAudio.close();
  return blob;
}

$("previewBtn").addEventListener("click",()=>{
  const starts=state.posts.map((_,i)=>Number(state.starts[i]??i*5));
  drawCard(currentPostAt(0,starts),0);
});
$("exportBtn").addEventListener("click",async()=>{
  $("exportBtn").disabled=true;$("exportStatus").textContent="Đang dựng video… Giữ trình duyệt mở.";
  try{
    const blob=await renderVideo();
    const url=URL.createObjectURL(blob);
    $("download").href=url;$("download").hidden=false;
    $("exportStatus").textContent=`Đã xuất video (${(blob.size/1024/1024).toFixed(1)} MB). Nhấn Tải video đã xuất.`;
  }catch(error){$("exportStatus").textContent=error.message||"Không thể xuất video."}
  finally{$("exportBtn").disabled=false}
});
drawCard(0,0);
