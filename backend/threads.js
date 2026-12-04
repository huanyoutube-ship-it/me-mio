const ALLOWED_HOSTS = new Set([
  "threads.net",
  "www.threads.net",
  "threads.com",
  "www.threads.com"
]);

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

  // Reject credentials, unusual ports and local/private targets.
  if (url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Link Threads không hợp lệ.");
  }

  return url;
}

function stripHtml(html = "") {
  return String(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>|<\/div>|<\/blockquote>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export async function importThread(input) {
  const original = validateThreadsUrl(input);

  // Resolve share links, while ensuring every redirect stays on Threads.
  const resolvedResponse = await fetch(original, {
    method: "GET",
    redirect: "manual",
    headers: { "User-Agent": "ThreadsVideo/1.0 (+public-post-import)" },
    signal: AbortSignal.timeout(12000)
  }).catch(() => null);

  let resolved = original;
  if (resolvedResponse && [301, 302, 303, 307, 308].includes(resolvedResponse.status)) {
    const location = resolvedResponse.headers.get("location");
    if (location) {
      const next = new URL(location, original);
      if (!ALLOWED_HOSTS.has(next.hostname.toLowerCase()) || next.protocol !== "https:") {
        throw new Error("Threads chuyển hướng tới địa chỉ không được hỗ trợ.");
      }
      resolved = next;
    }
  }

  const version = process.env.META_GRAPH_VERSION || "v27.0";
  const endpoint = new URL(`https://graph.facebook.com/${version}/oembed_post`);
  endpoint.searchParams.set("url", resolved.toString());
  endpoint.searchParams.set("omitscript", "true");
  endpoint.searchParams.set("maxwidth", "640");
  if (process.env.META_APP_ACCESS_TOKEN) {
    endpoint.searchParams.set("access_token", process.env.META_APP_ACCESS_TOKEN);
  }

  const response = await fetch(endpoint, {
    headers: { "Accept": "application/json" },
    signal: AbortSignal.timeout(15000)
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload?.error?.message || `Meta trả về HTTP ${response.status}`;
    throw new Error(`Không nhập được bài đăng: ${detail}`);
  }

  const text = stripHtml(payload.html || "");
  return {
    url: resolved.toString(),
    text,
    embedHtml: payload.html || "",
    provider: payload.provider_name || "Threads",
    width: payload.width || null,
    height: payload.height || null,
    note: "oEmbed chỉ trả về nội dung nhúng được Meta cho phép. Ảnh/video gốc và số liệu tương tác có thể không có trong phản hồi."
  };
}
