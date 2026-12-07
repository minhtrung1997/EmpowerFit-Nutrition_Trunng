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
khóa cấp quyền vào toàn bộ hồ sơ thuộc workspace của coach. Codex và Responses API vẫn có thể dùng khóa này.

## Kết nối ChatGPT bằng OAuth

EmpowerFit là resource server cho một workspace của một coach. Dùng nhà cung cấp
OAuth hỗ trợ Authorization Code + PKCE S256, discovery và access token JWT ký
RS256. Đăng ký một confidential client cho ChatGPT tại nhà cung cấp. Chép chính
xác redirect URI mà ChatGPT hiển thị vào danh sách callback của client.

1. Tại nhà cung cấp, đăng ký API với resource/audience bằng chính xác
   `https://house-of-health-pro-cd6810a2c6c4.herokuapp.com/mcp`. Cấu hình để
   yêu cầu có tham số `resource` cho API này nhận access token có audience đó.
   Tạo scope `empowerfit.coach` và cấp cho tài khoản coach.
2. Trên Heroku, giữ các biến MCP hiện có. Thêm `EMPOWERFIT_OAUTH_ISSUER`
   (khớp chính xác claim `iss`, kể cả dấu / cuối nếu có),
   `EMPOWERFIT_OAUTH_JWKS_URL` (giá trị `jwks_uri` từ discovery của issuer)
   và `EMPOWERFIT_OAUTH_COACH_SUB` (claim `sub` của coach **trong access token**).
3. Sau khi deploy, mở `/.well-known/oauth-protected-resource/mcp` trên host
   EmpowerFit để kiểm tra resource, issuer và scope.
4. Trong ChatGPT web, mở **Plugins → + → Add custom MCP server**. Nhập URL
   resource ở bước 1, chọn OAuth, nhập client ID và client secret đã đăng ký,
   rồi cài plugin và đăng nhập bằng tài khoản coach.
5. Chọn plugin trong chat và thử “Liệt kê hồ sơ”. Tài khoản coach được quyền
   đọc và ghi toàn bộ hồ sơ trong workspace. Chỉ gửi thông tin học viên thật
   sau khi đã thử luồng với hồ sơ giả.

## Mốc 1 · Hồ sơ riêng của học viên

Áp dụng `supabase/migrations/202612080001_student_profiles.sql` trong project
`begsqdvnwyvbzkbrkelf` trước khi thử trang `/profile.html`. Bật đăng nhập
email/mật khẩu trong Supabase Auth và chuẩn bị hai tài khoản thử đã xác nhận
email. Mỗi tài khoản có thể tạo và sửa một hồ sơ. Trang này chỉ giữ phiên
trong bộ nhớ của tab; tải lại trang sẽ yêu cầu đăng nhập lại.

Từ planner, chọn **Đăng nhập hồ sơ học viên**. Đăng nhập A, lưu hồ sơ rồi
đăng xuất. Đăng nhập B trên cùng trình duyệt và kiểm tra hồ sơ của B.
Đăng nhập lại A để kiểm tra dữ liệu đã lưu. Bản nháp local và kho dữ liệu
MCP coach ở bản pilot độc lập với bảng học viên này.
