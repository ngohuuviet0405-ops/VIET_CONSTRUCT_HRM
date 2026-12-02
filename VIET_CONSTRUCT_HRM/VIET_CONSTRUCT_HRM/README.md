# VIET CONSTRUCT HRM

Ứng dụng quản lý nhân sự và chấm công cho doanh nghiệp xây dựng vừa và nhỏ.

## 1. Cấu trúc
- `frontend/`: giao diện HTML/CSS/JS, có thể triển khai GitHub Pages.
- `backend/`: Flask API, JWT, SQLAlchemy, PostgreSQL.
- `database/`: ghi chú schema.

## 2. Chạy backend tại máy cá nhân (Windows PowerShell)
```powershell
cd backend
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```
Sửa `backend/.env` nếu muốn dùng PostgreSQL. Mặc định SQLite để kiểm tra nhanh.
```powershell
$env:FLASK_APP="app.py"
flask init-db
flask create-admin
python app.py
```
Backend chạy tại `http://127.0.0.1:5000/api/health`.

Tài khoản mặc định: `admin` / `ChangeMe123!` (đổi ngay sau khi đăng nhập; không dùng mật khẩu này trên môi trường thật). Với tài khoản mới, đặt `ADMIN_PASSWORD` trong `.env` trước khi chạy `flask create-admin`.

## 3. Chạy frontend
Mở thư mục `frontend` bằng VS Code và dùng extension Live Server, sau đó mở `index.html`.
Frontend mặc định gọi API `http://127.0.0.1:5000`. Khi deploy, sửa `frontend/config.js` thành URL Render thật.

## 4. PostgreSQL
Tạo database tên `viet_construct_hrm`, rồi sửa `DATABASE_URL` trong `backend/.env`:
`postgresql+psycopg://postgres:MAT_KHAU@localhost:5432/viet_construct_hrm`
Không commit file `.env` hoặc mật khẩu lên GitHub.

## 5. Triển khai
- Backend: deploy thư mục `backend` lên Render; Build command `pip install -r requirements.txt`; Start command `gunicorn app:app`.
- Frontend: deploy thư mục `frontend` lên GitHub Pages. Có thể dùng GitHub Actions để publish thư mục frontend.
- Đặt `CORS_ORIGINS` ở Render thành đúng URL GitHub Pages.
- Đặt `DATABASE_URL` và `JWT_SECRET_KEY` trong Environment của Render.
- Trước khi public, thay mật khẩu admin, secret, cấu hình CORS, bật HTTPS và kiểm thử quyền truy cập.

## 6. Phạm vi phiên bản khởi đầu
Có đăng nhập JWT, dashboard, CRUD cơ bản nhân viên/bộ phận/công trường, chấm công, quản lý yêu cầu nghỉ phép và xuất Excel. Đây là bộ khung học tập; cần kiểm thử, bổ sung chức năng sửa hồ sơ, quản lý người dùng/phân quyền chi tiết, audit log, sao lưu và chính sách bảo mật trước khi sử dụng với dữ liệu nhân sự thật.

## Khắc phục lỗi đăng nhập/API HTTP 422

1. Cập nhật mã nguồn từ gói ZIP mới nhưng giữ nguyên `backend/.env` để không mất cấu hình Supabase.
2. Cài thư viện trong môi trường ảo: `python -m pip install -r requirements.txt`.
3. Khởi động lại Flask: `python app.py`.
4. Trên website, đăng xuất rồi đăng nhập lại. Nếu không vào được màn hình đăng xuất, mở DevTools Console và chạy `localStorage.removeItem('vchr_token')`, sau đó tải lại trang và đăng nhập.
5. Mở `/api/health` để kiểm tra Flask. Lỗi xác thực JWT hiện trả 401 với thông báo rõ ràng; frontend cũng xử lý token cũ và lỗi API cụ thể hơn.

Lưu ý: Không chép đè file `backend/.env` bằng `.env.example`. Không đưa mật khẩu Supabase hoặc JWT secret lên GitHub.
