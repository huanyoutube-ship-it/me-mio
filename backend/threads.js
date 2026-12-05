const ALLOWED_HOSTS = new Set([
  "threads.net",
  "www.threads.net",
  "threads.com",
  "www.threads.com"
]);

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none"
};

const CRAWLER_HEADERS = {
  "User-Agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Accept": "text/html,application/xhtml+xml"
};

export function validateThreadsUrl(input) {
  let url;
  try {
    url = new URL(String(input || "").trim());
  } catch {
    throw new Error("Link không hợp lệ.");
  }

  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error("Chỉ hỗ trợ link HTTPS từ threads.net hoặc threads.com.");
  }

  if (url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Link Threads không hợp lệ.");
  }

  return url;
}

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripHtml(html = "") {
  return decodeHtmlEntities(
    String(html)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>|<\/div>|<\/blockquote>/gi, "\n")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function extractMeta(html = "", key = "") {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`, "i")
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match && match[1]) return decodeHtmlEntities(match[1]).trim();
  }
  return "";
}

function extractCanonicalUrl(html = "") {
  const ogUrl = extractMeta(html, "og:url");
  if (ogUrl) return ogUrl;
  const linkMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  return linkMatch ? decodeHtmlEntities(linkMatch[1]).trim() : "";
}

function cleanThreadsUrl(urlObj) {
  const clean = new URL(urlObj.toString());
  clean.hostname = "www.threads.com";
  if (/^\/(@[^/]+\/post\/[^/]+|t\/[^/]+)/i.test(clean.pathname)) {
    clean.search = "";
    clean.hash = "";
    clean.pathname = clean.pathname.replace(/\/+$/, "");
  }
  return clean;
}

function formatCompactCount(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "").replace(".", ",")}K`;
  return String(n);
}

function formatRelativeTime(unixSec) {
  const ts = Number(unixSec);
  if (!Number.isFinite(ts) || ts <= 0) return "";
  const diffSec = Math.max(60, Math.floor(Date.now() / 1000 - ts));
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} ngày`;
  return `${Math.floor(diffSec / (86400 * 7))} tuần`;
}

function findThreadPostInJson(node, targetCode = "", depth = 0) {
  if (!node || typeof node !== "object" || depth > 18) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findThreadPostInJson(item, targetCode, depth + 1);
      if (found) return found;
    }
    return null;
  }

  if (node.post && typeof node.post === "object" && (node.post.caption !== undefined || node.post.user)) {
    if (!targetCode || node.post.code === targetCode) return node.post;
  }
  if (node.code && (node.caption !== undefined || node.image_versions2) && node.user?.username) {
    if (!targetCode || node.code === targetCode) return node;
  }

  for (const key of Object.keys(node)) {
    const val = node[key];
    if (val && typeof val === "object") {
      const found = findThreadPostInJson(val, targetCode, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function parseEmbeddedJsonPost(html = "", shortcode = "") {
  const scriptRegex = /<script[^>]+type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  let fallbackPost = null;

  while ((match = scriptRegex.exec(html)) !== null) {
    const raw = match[1];
    if (!raw || (!raw.includes("thread_items") && !raw.includes("text_post_app_info") && !raw.includes("caption"))) {
      continue;
    }
    try {
      const json = JSON.parse(raw);
      const exact = findThreadPostInJson(json, shortcode);
      if (exact) return exact;
      if (!fallbackPost) fallbackPost = findThreadPostInJson(json, "");
    } catch {
      // ignore non-matching json blocks
    }
  }
  return fallbackPost;
}

function extractPostImageFromJson(post) {
  if (!post || typeof post !== "object") return "";
  const fromCandidates = (obj) => {
    const list = obj?.image_versions2?.candidates;
    if (Array.isArray(list) && list.length && list[0]?.url) return list[0].url;
    return "";
  };
  const direct = fromCandidates(post);
  if (direct) return direct;
  if (Array.isArray(post.carousel_media) && post.carousel_media.length) {
    for (const item of post.carousel_media) {
      const u = fromCandidates(item);
      if (u) return u;
    }
  }
  return "";
}

async function fetchWithRedirects(startUrl, headers) {
  let current = startUrl;
  let html = "";

  for (let hop = 0; hop < 6; hop += 1) {
    const res = await fetch(current, {
      method: "GET",
      redirect: "manual",
      headers,
      signal: AbortSignal.timeout(12000)
    }).catch(() => null);

    if (!res) break;

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get("location");
      if (!location) break;
      const next = new URL(location, current);
      if (!ALLOWED_HOSTS.has(next.hostname.toLowerCase()) || next.protocol !== "https:") {
        break;
      }
      current = next;
      continue;
    }

    if (res.ok) {
      html = await res.text().catch(() => "");
      const canonical = extractCanonicalUrl(html);
      if (canonical) {
        try {
          const parsed = validateThreadsUrl(canonical);
          current = parsed;
        } catch {}
      }
    }
    break;
  }

  return { resolved: cleanThreadsUrl(current), html };
}

async function fetchThreadsOembed(targetUrl) {
  const endpoint = new URL("https://graph.threads.net/v1.0/oembed");
  endpoint.searchParams.set("url", targetUrl);
  endpoint.searchParams.set("maxwidth", "640");
  if (process.env.META_APP_ACCESS_TOKEN) {
    endpoint.searchParams.set("access_token", process.env.META_APP_ACCESS_TOKEN);
  }

  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);

  if (!response) return { ok: false, error: "Không kết nối được Meta oEmbed." };
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { ok: false, error: payload?.error?.message || `HTTP ${response.status}` };
  }
  return { ok: true, payload };
}

export async function importThread(input) {
  const original = validateThreadsUrl(input);

  // 1. Thử lấy trang bằng User-Agent trình duyệt; nếu là /share/ chưa đổi được link thì thử thêm Crawler UA
  let { resolved, html } = await fetchWithRedirects(original, BROWSER_HEADERS);
  if (/\/share\//i.test(resolved.pathname) || !html) {
    const crawlerRes = await fetchWithRedirects(original, CRAWLER_HEADERS);
    if (!/\/share\//i.test(crawlerRes.resolved.pathname)) {
      resolved = crawlerRes.resolved;
    }
    if (crawlerRes.html && crawlerRes.html.length > html.length) {
      html = crawlerRes.html;
    }
  }

  // Nếu vẫn đang thiếu dữ liệu và đã có link gốc, thử lấy thêm trang /embed công khai
  let embedPageHtml = "";
  if (/^\/@[^/]+\/post\/[^/]+/i.test(resolved.pathname)) {
    const embedUrl = `${resolved.origin}${resolved.pathname}/embed`;
    const embedRes = await fetch(embedUrl, {
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(10000)
    }).catch(() => null);
    if (embedRes?.ok) {
      embedPageHtml = await embedRes.text().catch(() => "");
    }
  }

  const codeMatch = resolved.pathname.match(/\/(?:post|t)\/([^/?#]+)/i);
  const shortcode = codeMatch ? codeMatch[1] : "";
  const urlUserMatch = resolved.pathname.match(/\/@([^/?#]+)/i);
  const urlUsername = urlUserMatch ? urlUserMatch[1] : "";

  // 2. Bóc tách dữ liệu cấu trúc từ JSON nhúng trong HTML (nếu Meta trả về)
  const postJson = parseEmbeddedJsonPost(html, shortcode) || parseEmbeddedJsonPost(embedPageHtml, shortcode);

  const jsonUser = postJson?.user?.username || "";
  const jsonAvatar = postJson?.user?.profile_pic_url || "";
  const fragmentsText = Array.isArray(postJson?.text_post_app_info?.text_fragments?.fragments)
    ? postJson.text_post_app_info.text_fragments.fragments.map((f) => f?.plaintext || "").join("").trim()
    : "";
  const captionText = postJson?.caption?.text || "";
  const jsonText = fragmentsText.length > captionText.length ? fragmentsText : captionText;
  const jsonImage = extractPostImageFromJson(postJson);
  const jsonLikes = formatCompactCount(postJson?.like_count);
  const jsonReplies = formatCompactCount(postJson?.text_post_app_info?.direct_reply_count);
  const jsonReposts = formatCompactCount(postJson?.text_post_app_info?.repost_count);
  const jsonTimeAgo = formatRelativeTime(postJson?.taken_at);

  // 3. Bóc tách thẻ OpenGraph dự phòng
  const ogDescription = extractMeta(html, "og:description") || extractMeta(embedPageHtml, "og:description");
  const ogTitle = extractMeta(html, "og:title") || extractMeta(embedPageHtml, "og:title");
  const ogImage = extractMeta(html, "og:image") || extractMeta(embedPageHtml, "og:image");

  // 4. Gọi thêm cổng Threads oEmbed chính thức
  const oembedResult = await fetchThreadsOembed(resolved.toString());
  const payload = oembedResult.ok ? oembedResult.payload : {};
  const oembedText = stripHtml(payload.html || "");

  const text = jsonText || ogDescription || oembedText || ogTitle || "";
  const user = jsonUser || urlUsername || "";
  const isLikelyAvatarOrLogo = (u = "") =>
    !u ||
    /threads-logo|static\.cdninstagram\.com\/rsrc|t51\.2885-19/i.test(u) ||
    (jsonAvatar && u.split("?")[0] === jsonAvatar.split("?")[0]);
  // Nếu đã đọc được postJson mà bài không có ảnh đính kèm thì KHÔNG lấy og:image (vì Meta hay nhét avatar vào og:image)
  const fallbackOgPostImg = !postJson && !isLikelyAvatarOrLogo(ogImage) ? ogImage : "";
  const imageUrl = jsonImage || fallbackOgPostImg;
  const avatarUrl = jsonAvatar || (ogImage && /t51\.2885-19/i.test(ogImage) ? ogImage : "");

  if (!text && !imageUrl && !oembedResult.ok) {
    throw new Error(
      `Không đọc được bài đăng (${oembedResult.error}). Nếu là link /share/, hãy mở bài đăng trên Chrome rồi dán link dạng threads.com/@ten/post/...`
    );
  }

  const fetchedParts = [];
  if (user) fetchedParts.push("tên");
  if (avatarUrl) fetchedParts.push("avatar");
  if (text) fetchedParts.push("chữ");
  if (imageUrl) fetchedParts.push("ảnh");
  if (jsonLikes || jsonReplies) fetchedParts.push("số tương tác");

  return {
    url: resolved.toString(),
    user,
    timeAgo: jsonTimeAgo || "",
    text,
    imageUrl,
    avatarUrl,
    likes: jsonLikes,
    replies: jsonReplies,
    reposts: jsonReposts,
    embedHtml: payload.html || "",
    provider: payload.provider_name || "Threads",
    note: fetchedParts.length
      ? `Đã tự động lấy: ${fetchedParts.join(", ")}.`
      : "Đã nhập từ Threads."
  };
}
