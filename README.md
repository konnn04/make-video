# TemplateStudio

<p>
  <a href="../../actions/workflows/ci.yml"><img alt="CI" src="../../actions/workflows/ci.yml/badge.svg"></a>
  <a href="../../actions/workflows/deploy.yml"><img alt="Deploy" src="../../actions/workflows/deploy.yml/badge.svg"></a>
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green">
  <img alt="Made with Gemini" src="https://img.shields.io/badge/Made%20with-Gemini-4285F4?logo=googlegemini&logoColor=white">
  <img alt="Made with Claude" src="https://img.shields.io/badge/Made%20with-Claude-D97757?logo=anthropic&logoColor=white">
</p>

Trình dựng video theo template chạy **100% trên trình duyệt** — làm teaser, TVC, slideshow nhanh, rẻ, không cần server. Media nằm trong IndexedDB, không upload.

## Tính năng

- **Nhiều template** 2D (PixiJS) và 3D (Three.js): Urban Opener, Stomp Opener, Orange Toggle, Event Teaser, Free Canvas, Split Grid, Kinetic Typography, Mosaic Wall, Cinematic Card Wall…
- **Trộn section** từ nhiều template trong một dự án, có kiểm tra xung đột và ràng buộc giữa các section.
- **Chỉnh chi tiết**: mỗi section hiển thị các "ô" thành phần (ảnh, chữ, màu, nền, chuyển cảnh); font tìm kiếm; bộ màu thương hiệu; preset lưu lại.
- **Free Canvas**: tự đặt lớp chữ/ảnh/hình, kéo thả trực tiếp trên preview.
- **Nhạc & nhịp**: thêm nhạc, dò BPM, snap theo beat.
- **Xuất MP4** bằng WebCodecs (kèm âm thanh).
- Thao tác nhanh: chuột phải, cuộn chuột, Ctrl/Shift.

## Chạy thử

Yêu cầu Node.js ≥ 20 và trình duyệt Chromium (WebCodecs).

```bash
npm install
npm run dev        # http://localhost:3000
```

| Lệnh | Việc |
| --- | --- |
| `npm run typecheck` | Kiểm tra TypeScript |
| `npm run lint` | ESLint |
| `npm test` | Vitest |
| `npm run build` | Typecheck + build ra `dist/` |
| `npm run preview` | Chạy bản build |

## Deploy (GitHub Pages)

1. Đẩy code lên nhánh `main`.
2. Workflow tự đẩy bản build lên nhánh `gh-pages`. Lần đầu: **Settings → Pages → Source: Deploy from a branch → `gh-pages` / `(root)`**.
3. [`deploy.yml`](.github/workflows/deploy.yml) build và publish tại `https://<user>.github.io/<repo>/`.

[`ci.yml`](.github/workflows/ci.yml) chạy typecheck, lint, test, build cho mỗi push/PR. Khi build ở thư mục con, đặt biến `VITE_BASE=/<repo>/` (workflow đã làm sẵn).

## Cấu trúc

```
src/
  engine/      timeline, renderer, audio, export, 3D
  templates/   mỗi template một thư mục (registry.ts đăng ký)
  features/    UI: preview, timeline, inspector, media, export
  store/       Zustand
```

Thêm template mới: tạo thư mục trong `src/templates/`, export `TemplateDefinition`, thêm 1 dòng vào `registry.ts`. Chi tiết kiến trúc: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), tinh chỉnh hiệu năng: [TUNING.md](TUNING.md).

## Ghi chú về AI

Dự án được tạo với sự hỗ trợ của **Google Gemini** (khởi tạo ban đầu) và **Anthropic Claude** (phát triển, kiểm thử, tài liệu).

## Giấy phép

MIT
