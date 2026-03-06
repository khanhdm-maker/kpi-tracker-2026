# KPI Tracker 2026 — Hướng Dẫn Deploy Từng Bước

## Cấu trúc repo

```
kpi-tracker-2026/
├── public/
│   └── index.html              ← Toàn bộ giao diện (React + Auth + UI)
├── functions/
│   └── api/
│       └── [[route]].js        ← Backend API (tự động chạy trên Cloudflare)
├── schema.sql                  ← Khởi tạo database
├── wrangler.toml               ← Cấu hình Cloudflare
└── HUONG_DAN.md                ← File này
```

---

## BƯỚC 1 — Cài Node.js (nếu chưa có)

Tải tại: https://nodejs.org → chọn bản **LTS**

Kiểm tra sau khi cài:
```bash
node --version   # phải ra v18 trở lên
npm --version
```

---

## BƯỚC 2 — Cài Wrangler CLI

```bash
npm install -g wrangler
```

Kiểm tra:
```bash
wrangler --version
```

---

## BƯỚC 3 — Đăng nhập Cloudflare

```bash
wrangler login
```
→ Trình duyệt tự mở → đăng nhập Cloudflare → bấm **Allow**

---

## BƯỚC 4 — Tạo D1 Database

```bash
wrangler d1 create kpi-db
```

Output trông như này:
```
✅ Successfully created DB 'kpi-db'

[[d1_databases]]
binding = "DB"
database_name = "kpi-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

**Copy cái `database_id`** rồi mở file `wrangler.toml`, thay `PASTE_DATABASE_ID_HERE` bằng ID đó.

---

## BƯỚC 5 — Tạo bảng trong database

```bash
wrangler d1 execute kpi-db --file=schema.sql --remote
```

Kết quả:
```
✅ Executed 7 queries
```

---

## BƯỚC 6 — Tạo GitHub repo mới

1. Vào https://github.com/new
2. Đặt tên repo (vd: `kpi-tracker-2026`)
3. Chọn **Private** (nếu muốn)
4. **KHÔNG** tick README hay .gitignore
5. Bấm **Create repository**

---

## BƯỚC 7 — Push code lên GitHub

Mở Terminal/Command Prompt trong folder `kpi-tracker-2026`:

```bash
git init
git add .
git commit -m "Initial: KPI Tracker 2026 with auth + teams"
git branch -M main
git remote add origin https://github.com/TEN_BAN/kpi-tracker-2026.git
git push -u origin main
```
*(Thay `TEN_BAN` bằng username GitHub của bạn)*

---

## BƯỚC 8 — Kết nối GitHub với Cloudflare Pages

1. Vào **Cloudflare Dashboard** → **Workers & Pages**
2. Bấm **Create application** → **Pages** → **Connect to Git**
3. Chọn repo `kpi-tracker-2026`
4. **Build settings:**
   - Framework preset: `None`
   - Build command: *(để trống)*
   - Build output directory: `public`
5. Bấm **Save and Deploy**

---

## BƯỚC 9 — Thêm D1 binding

> ⚠️ Bước này BẮT BUỘC — nếu bỏ qua, đăng nhập sẽ không hoạt động

1. Vào **Cloudflare Dashboard** → **Workers & Pages** → chọn project vừa tạo
2. Mở tab **Settings** → **Functions**
3. Kéo xuống mục **D1 database bindings**
4. Bấm **Add binding**
5. **Variable name:** `DB` ← phải đúng chữ hoa, không dấu cách
6. **D1 database:** chọn `kpi-db`
7. Bấm **Save**

---

## BƯỚC 10 — Redeploy sau khi thêm binding

1. Vào tab **Deployments**
2. Bấm **Retry deployment** trên lần deploy mới nhất
3. Đợi khoảng 1 phút

---

## BƯỚC 11 — Truy cập

Vào URL Pages của bạn (dạng `https://kpi-tracker-2026.pages.dev`)

**Đăng nhập lần đầu:**
- Email: `admin@kpi.com`
- Password: `Admin@2026`

---

## Tính năng

| Tính năng | Admin | Manager | Member |
|-----------|-------|---------|--------|
| KPI của mình | ✅ | ✅ | ✅ |
| Dashboard (xem KPI của user khác) | ✅ tất cả | ✅ team mình | ❌ |
| Quản lý teams | ✅ | ✅ | ❌ |
| Gán KPI riêng cho member | ✅ | ✅ | ❌ |
| Export CSV báo cáo team | ✅ | ✅ | ❌ |
| Quản lý users / đổi role | ✅ | ❌ | ❌ |

---

## Troubleshooting

**Lỗi "D1 database not bound"**
→ Chưa add D1 binding. Làm lại Bước 9.

**Lỗi 500 khi đăng nhập**
→ Schema chưa được chạy. Làm lại Bước 5.

**Trang trắng / 404 khi mở app**
→ Build output directory sai. Vào Settings → Builds → sửa thành `public`.

**Functions không chạy (API 404)**
→ Cấu trúc `functions/api/[[route]].js` phải đúng. Kiểm tra không có typo trong tên folder/file.

---

## Cập nhật code sau này

Mỗi khi sửa code, chỉ cần:
```bash
git add .
git commit -m "Mô tả thay đổi"
git push
```
→ Cloudflare tự động deploy lại trong ~1 phút.
