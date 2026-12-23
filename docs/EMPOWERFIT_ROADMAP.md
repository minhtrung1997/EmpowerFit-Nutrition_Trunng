# EmpowerFit · Lộ trình phát triển API dùng chung

Cập nhật ngày 23/12/2026

**Bước 2 đã có bản chạy thử.** [Hướng dẫn kiểm tra API v1](API_V1.md).
Bảy endpoint đã có trong backend Python, hai hàm ghi đã được áp dụng lên
Supabase. Chưa phát hành bản Python này lên Heroku. Việc tiếp theo là thử
đăng nhập và đọc ghi qua HTTP bằng hai tài khoản Supabase kiểm thử thực
trước khi chuyển sang bước 3.

## Lộ trình 5 bước

| Bước | Phạm vi | Trạng thái |
| --- | --- | --- |
| 1 | Thiết kế schema Supabase cho hồ sơ, thực đơn và nhật ký | Hoàn thành |
| 2 | Xây dựng EmpowerFit API v1 dùng chung | Đã có bản thử cục bộ |
| 3 | Nhập bản nháp trên thiết bị vào tài khoản học viên | Chưa triển khai |
| 4 | Chuyển MCP sang backend chung | Chưa triển khai |
| 5 | Hoàn thiện OAuth cho chatbot và CLI | Chưa triển khai cho tài khoản học viên |

## Kiến trúc mục tiêu

```mermaid
flowchart TD
    Web[EmpowerFit Web] -->|Local Mode| Local[(localStorage)]
    Web -->|Login Mode| API[EmpowerFit API v1]
    CLI[EmpowerFit CLI] --> API
    Bots[ChatGPT / Claude / Gemini] --> MCP[MCP Server]
    MCP --> API
    API -->|Xác thực| Auth[Supabase Auth]
    API -->|Quyền của học viên| DB[(Supabase PostgreSQL + RLS)]
```

**Local Mode** tiếp tục cho phép soạn và lưu bản nháp trên trình duyệt mà
không cần đăng nhập. **Login Mode** dùng API chung để đọc và ghi dữ liệu
theo tài khoản. Đăng nhập không tự động tải bản nháp lên máy chủ.

Trong mã hiện tại, [planner](../js/app.js) dùng `localStorage`,
[trang hồ sơ](../js/student-profile.js) dùng Supabase Auth và API v1 cho dữ liệu, còn
[MCP của coach](../empowerfit_mcp/store.py) dùng kho dữ liệu riêng.
Sơ đồ trên mô tả đích đến sau khi hoàn tất các bước tích hợp.

## Bước 1 · Schema Supabase

- [x] Mở rộng `student_profiles` với tuổi, giới tính và ghi chú.
- [x] Lưu thực đơn dự kiến trong `student_meal_plans` và món ăn trong `student_meal_plan_items`.
- [x] Lưu món đã ăn theo ngày trong `student_diary_entries`, độc lập với thực đơn.
- [x] Bật Row Level Security (RLS) cho cả bốn bảng và kiểm thử quyền bằng hai tài khoản giả ở tầng SQL.

Tham khảo [quy ước dữ liệu và lịch sử migration](../supabase/README.md)
và [bài kiểm thử quyền truy cập](../tests/student_access.sql). Dự án hiện
tại đã có bảng hồ sơ. Không chạy lại lệnh tạo bảng này.

## Bước 2 · EmpowerFit API v1

Tận dụng [backend Python hiện có](../empowerfit_mcp/web.py) trên Heroku.
Đặt quy tắc xác thực, kiểm tra dữ liệu và xử lý ghi trùng ở một nơi để
Web, MCP và CLI có cùng hành vi. Các endpoint dưới đây có trong bản thử v1.

| Thứ tự | Endpoint | Kết quả mong đợi |
| --- | --- | --- |
| 2.1 | `GET /api/v1/me` | Xác định tài khoản từ phiên đăng nhập hợp lệ. |
| 2.2 | `GET /api/v1/profile` | Đọc hồ sơ của tài khoản hiện tại, phân biệt chưa có hồ sơ với lỗi kết nối. |
| 2.2 | `PUT /api/v1/profile` | Tạo hoặc cập nhật một hồ sơ duy nhất cho tài khoản đó. |
| 2.3 | `GET /api/v1/meal-plans` | Lấy danh sách thực đơn kèm các món theo bữa và thứ tự. |
| 2.3 | `POST /api/v1/meal-plans` | Lưu thực đơn và toàn bộ món trong cùng một giao dịch. |
| 2.4 | `GET /api/v1/diary?day=YYYY-MM-DD` | Đọc nhật ký theo ngày địa phương của học viên. |
| 2.4 | `POST /api/v1/diary` | Ghi một món đã ăn với ngày, bữa và mã bản ghi. |

### Điều kiện chuyển sang bước 3

Kiểm thử HTTP với hai tài khoản mô phỏng, kiểm thử trình duyệt và kiểm thử
SQL trên PostgreSQL tách biệt đã đạt. Những mục chưa đánh dấu cần xác nhận
với Supabase thật qua HTTP.

- [ ] Kiểm thử qua HTTP với hai tài khoản A và B. Phiên thiếu hoặc hết hạn nhận `401`. B không đọc hay sửa được dữ liệu của A, kể cả khi biết mã thực đơn.
- [x] API xác định chủ sở hữu từ phiên đã xác thực và giữ hiệu lực RLS. Từ chối trường `user_id` do client tự gửi để chọn chủ sở hữu.
- [ ] A tạo, cập nhật và đọc lại hồ sơ trên thiết bị khác. Kiểm tra đủ các trường, kể cả `age`, `sex` và `notes`.
- [ ] Nếu một món không hợp lệ, giao dịch không để lại thực đơn dang dở. Gửi lại cùng UUID và nội dung không tạo bản ghi trùng. Cùng UUID nhưng khác nội dung phải báo xung đột.
- [ ] Lưu thực đơn không tự tạo nhật ký. Nhật ký trả đúng ngày và giữ trống calo hoặc đạm khi chưa có số liệu.
- [x] Planner vẫn mở, lưu và in bản nháp ở Local Mode khi chưa đăng nhập.

## Bước 3 · Nhập từ bản nháp trên thiết bị này

1. Học viên đăng nhập, kiểm tra tài khoản đích và chọn bản nháp, ví dụ `HV001`.
2. Hiển thị hồ sơ hiện tại cạnh thông tin sắp nhập. Đánh dấu những trường có thể bị ghi đè và liệt kê các món dự kiến nếu có.
3. Chỉ gửi dữ liệu đã chọn qua API v1 sau khi học viên xác nhận. Lưu hồ sơ trước thực đơn và báo rõ kết quả từng phần nếu kết nối bị gián đoạn.
4. Giữ nguyên bản nháp gốc. Dùng lại mã của lần nhập khi thử lại để tránh tạo thêm thực đơn hoặc món trùng.

**Hoàn thành khi** hủy nhập không làm thay đổi dữ liệu, nhập lại không tạo
bản sao và học viên có thể đăng nhập trên thiết bị khác để xem dữ liệu đã lưu.
Mã `HV001` chỉ giúp chọn bản nháp trên thiết bị.

## Bước 4 · Chuyển MCP sang backend chung

- [ ] Đối chiếu [các công cụ MCP hiện có](MCP.md) với API v1 cho hồ sơ, nhật ký và xuất PDF.
- [ ] Tách quyền của coach khỏi quyền của học viên. Xác định cơ chế cấp quyền trước khi cho coach truy cập hồ sơ học viên.
- [ ] Giữ kho dữ liệu pilot riêng cho đến khi có phương án đối chiếu chủ sở hữu. Không tự ghép tài khoản theo tên hoặc mã bản nháp.

**Hoàn thành khi** một món ghi qua MCP xuất hiện đúng một lần trên Web
và trong PDF của cùng tài khoản, cùng ngày. Kiểm thử cả trường hợp không có quyền.

## Bước 5 · OAuth cho chatbot và CLI

- [ ] Rà soát OAuth hiện có của coach và thiết kế quyền đọc, ghi theo từng tài khoản học viên.
- [ ] Kiểm thử đăng nhập, cấp quyền, hết hạn và thu hồi quyền trên chatbot và CLI.

**Hoàn thành khi** mỗi ứng dụng chỉ thực hiện được các thao tác đã được cấp
quyền và mất quyền truy cập khi việc thu hồi có hiệu lực.
