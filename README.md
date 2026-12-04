# Threads → Video (Frontend + Backend)

Ứng dụng web chạy trên Node.js, có thể triển khai trên Render, Railway hoặc VPS.

## Yêu cầu
- Node.js 20 trở lên
- Trình duyệt hiện đại hỗ trợ Canvas captureStream và MediaRecorder
- HTTPS khi triển khai thực tế (cần cho một số API trình duyệt)

## Chạy trên máy tính
```bash
npm install
cp .env.example .env
npm start
```
Mở http://localhost:3000

## Cấu hình Meta oEmbed
Backend gọi Meta Graph API:
`GET https://graph.facebook.com/{META_GRAPH_VERSION}/oembed_post?url=...&omitscript=true`

Tài liệu: https://developers.facebook.com/docs/graph-api/reference/oembed-post/

Từ 15/06/2026, Meta công bố bỏ yêu cầu access token cho các API oEmbed, với giới hạn tokenless được nêu trong tài liệu Meta. Có thể đặt `META_APP_ACCESS_TOKEN` nếu ứng dụng của bạn có token phù hợp. Không đưa token vào frontend.

**Giới hạn quan trọng:** oEmbed trả về HTML nhúng, không phải API tải xuống toàn bộ nội dung media hay số liệu tương tác. Meta có thể không trả về URL ảnh/video gốc, lượt thích, bình luận hoặc repost. Khi thiếu media, hãy tải ảnh/video lên thủ công ở từng Post. Backend không dùng scraping đăng nhập, cookie hay mật khẩu Threads.

## Chức năng hiện có
- Tối đa 5 Post.
- Nhập link công khai bằng Meta oEmbed.
- Sửa văn bản từng Post.
- Tải ảnh/video riêng cho từng Post.
- Một file giọng đọc dài hoặc file giọng riêng từng Post.
- Nhạc riêng từng Post, tự giới hạn trong mốc thời gian của Post.
- Đặt mốc chuyển Post thủ công cho chế độ một file giọng dài.
- Xuất video WebM 9:16 bằng MediaRecorder.

## Giới hạn hiện tại / phần cần nâng cấp tiếp
- Chưa có nhận dạng giọng nói (speech-to-text) cho file âm thanh tải lên. Việc tự chia một file dài theo nội dung lời nói cần tích hợp dịch vụ STT và đồng bộ timestamp; hiện tại người dùng nhập mốc chuyển Post.
- Khi dùng 5 file giọng riêng, Post tiếp theo được xếp sau thời lượng file giọng tương ứng; Post không có file giọng dùng mặc định 5 giây.
- Nhập link Threads chỉ lấy được văn bản mà Meta đưa vào HTML oEmbed. Không cam kết lấy được ảnh/video gốc hoặc số liệu tương tác.
- Xuất video WebM; MP4 cần bước chuyển mã phía server hoặc thư viện tương thích riêng.
- Video nền và tuỳ chỉnh số liệu tương tác chưa có trong bản khởi tạo này.

## Triển khai
1. Đưa toàn bộ thư mục lên GitHub.
2. Tạo Web Service trên Render hoặc Railway, chọn Node.
3. Build command: `npm install`
4. Start command: `npm start`
5. Thêm biến môi trường nếu cần.
6. Mở URL HTTPS do nền tảng cấp.

## Bảo mật
- Không commit `.env`.
- Không nhập mật khẩu Threads hoặc cookie.
- Backend chỉ chấp nhận URL HTTPS thuộc threads.net / threads.com.
- Endpoint import có giới hạn tần suất.
