const ALLOWED_HOSTS = new Set([
  "threads.net",
  "www.threads.net",
  "threads.com",
  "www.threads.com"
]);

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7"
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
    if (match && match[1]) {
      return decodeHtmlEntities(match[1]).trim();
    }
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

async function resolveShareLink(startUrl) {
  let current = startUrl;
  let pageHtml = "";

  for (let hop = 0; hop < 6; hop += 1) {
    const res = await fetch(current, {
      method: "GET",
      redirect: "manual",
      headers: BROWSER_HEADERS,
      signal: AbortSignal.timeout(12000)
    }).catch(() => null);

    if (!res) break;

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get("location");
      if (!location) break;
      const next = new URL(location, current);
      if (!ALLOWED_HOSTS.has(next.hostname.toLowerCase()) || next.protocol !== "https:") {
        throw new Error("Threads chuyển hướng tới địa chỉ không được hỗ trợ.");
      }
      current = next;
      continue;
    }

    if (res.ok) {
      pageHtml = await res.text().catch(() => "");
      const canonical = extractCanonicalUrl(pageHtml);
      if (canonical) {
        try {
          const parsed = validateThreadsUrl(canonical);
          current = parsed;
        } catch {
          // Keep current URL if canonical is outside allowed hosts.
        }
      }
    }
    break;
  }

  return {
    resolved: cleanThreadsUrl(current),
    pageHtml
  };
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

  if (!response) {
    return { ok: false, error: "Không kết nối được tới Meta Threads oEmbed." };
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.error?.message || `Meta trả về HTTP ${response.status}`;
    return { ok: false, error: detail };
  }

  return { ok: true, payload };
}

export async function importThread(input) {
  const original = validateThreadsUrl(input);
  const { resolved, pageHtml } = await resolveShareLink(original);

  const ogDescription = extractMeta(pageHtml, "og:description");
  const ogTitle = extractMeta(pageHtml, "og:title");

  const oembedResult = await fetchThreadsOembed(resolved.toString());
  const payload = oembedResult.ok ? oembedResult.payload : {};
  const oembedText = stripHtml(payload.html || "");

  const text = ogDescription || oembedText || ogTitle || "";

  if (!oembedResult.ok && !text) {
    throw new Error(
      `Không nhập được bài đăng (${oembedResult.error}). Nếu link là dạng /share/, hãy mở bài đăng trên trình duyệt rồi sao chép link gốc dạng threads.com/@ten/post/...`
    );
  }

  return {
    url: resolved.toString(),
    text,
    embedHtml: payload.html || "",
    provider: payload.provider_name || "Threads",
    width: payload.width || null,
    height: payload.height || null,
    note: oembedResult.ok
      ? "Đã lấy nội dung từ Threads. Ảnh/video gốc và số liệu tương tác có thể cần tải thêm thủ công."
      : "Đã lấy nội dung chữ từ trang công khai Threads (oEmbed chưa phản hồi)."
  };
       }
