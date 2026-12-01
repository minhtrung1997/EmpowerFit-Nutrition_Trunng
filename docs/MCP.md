# EmpowerFit MCP

Bản pilot cho một coach quản lý nhiều hồ sơ. Agent quản lý hồ sơ, ghi nhật ký
theo ngày và xuất PDF qua MCP. Giữ khóa MCP trong cấu hình riêng của agent.

| Công cụ | Dùng để |
| --- | --- |
| `list_profiles`, `get_profile` | Chọn đúng hồ sơ và xem thông tin đã lưu |
| `save_profile` | Tạo hoặc cập nhật hồ sơ theo UUID |
| `add_diary_entry` | Ghi một món theo hồ sơ, ngày và bữa |
| `get_diary` | Đọc nhật ký của một ngày |
| `export_diary_pdf` | Lấy link tải PDF tiếng Việt hiệu lực 10 phút và URL có xác thực cho agent |

Ngày do người gọi chỉ định theo lịch địa phương, ví dụ `2026-12-01` tại Việt Nam.
Khi retry một lượt ghi, gửi lại cùng `entry_id` và nội dung. Calo và đạm là tùy
chọn. Báo cáo hiển thị số món đã có số liệu trong tổng cộng.

## Chạy thử

Dùng Python 3.13 theo cấu hình repo.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
export EMPOWERFIT_MCP_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
export EMPOWERFIT_SQLITE_PATH="$HOME/.empowerfit-diary.sqlite3"
python server.py
```

Windows có thể dùng PowerShell và đặt cùng các biến môi trường trong phiên chạy
`python server.py`. Mở `http://127.0.0.1:8000` để dùng web. Dùng cùng host đó
khi cấu hình MCP hoặc đặt `EMPOWERFIT_PUBLIC_URL` theo origin cụ thể.

## Kết nối agent

Endpoint dùng Streamable HTTP. Lưu khóa MCP dưới dạng secret của client, áp dụng
cho mọi request đến `/mcp`.

Ví dụ cấu hình Codex trong `~/.codex/config.toml`:

```toml
[mcp_servers.empowerfit]
url = "http://127.0.0.1:8000/mcp"
bearer_token_env_var = "EMPOWERFIT_MCP_TOKEN"
```

Khởi động Codex từ môi trường có biến `EMPOWERFIT_MCP_TOKEN`. Sau khi deploy, đổi
URL thành `https://house-of-health-pro-cd6810a2c6c4.herokuapp.com/mcp`. Với
OpenAI Responses API, dùng tool `type: "mcp"`, `server_label: "empowerfit"`,
`server_url` và truyền khóa qua `authorization`.

> Tạo hồ sơ thử cho Nguyễn An, ghi bữa trưa 01/12/2026 gồm cơm 150 g và cá lóc
> 120 g. Để trống calo và đạm rồi gửi link PDF.

Planner lưu một bản nháp riêng cho mỗi **Mã học viên** trong trình duyệt. Nhập
mã rồi chọn **Mở bản nháp theo mã** để tạo hoặc mở thực đơn của học viên đó.
Mã phân biệt chữ hoa và chữ thường. Dữ liệu planner đã lưu trước đây vẫn mở
được bằng **Mở bản nháp chưa gán mã**.

Hồ sơ tạo qua MCP được xem và cập nhật từ agent bằng `get_profile` và
`save_profile`. Nhập UUID hồ sơ MCP làm mã học viên nếu muốn dùng cùng một
mã trong cả hai nơi. Bản nháp planner và nhật ký MCP lưu độc lập.

URL `authenticated_pdf_url` trả tệp với `Authorization: Bearer …`. URL
`download_url` mở trang tải cho người dùng và cấp quyền tải báo cáo đó cho người
có link trong 10 phút. Gửi link qua kênh riêng.

## Bật trên Heroku

1. Gắn PostgreSQL vào app hoặc dùng PostgreSQL tương thích. Đặt `DATABASE_URL`
   và dùng kết nối TLS. Các bảng được tạo lúc khởi động.
2. Đặt `EMPOWERFIT_PUBLIC_URL=https://house-of-health-pro-cd6810a2c6c4.herokuapp.com`
   và tạo một `EMPOWERFIT_MCP_TOKEN` ngẫu nhiên riêng cho môi trường này. Đặt
   khóa qua Heroku Config Vars.
3. Sau khi review, deploy theo [hướng dẫn của repo](DEPLOYMENT_HEROKU.md).
   Kiểm tra nhật ký startup, kết nối agent rồi thử ghi và tải PDF bằng hồ sơ giả.

Khi chưa đặt khóa, `python server.py` chạy ở chế độ web hiện tại. Khi đã bật MCP,
khóa cấp quyền vào toàn bộ hồ sơ thuộc workspace của coach. ChatGPT web qua mục
Plugins cần bổ sung OAuth cho workspace có đăng nhập. Bản pilot hỗ trợ các
client gửi Bearer token, như Codex và ứng dụng dùng Responses API.
