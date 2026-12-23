# EmpowerFit API v1 · Hướng dẫn chạy thử

Cần Python 3.10 trở lên và trình duyệt hiện đại. Chạy từ thư mục chứa
`server.py`. Bản thử dùng thư viện chuẩn Python, không cần khóa MCP hay
cài thêm gói. Đóng cửa sổ máy chủ hoặc nhấn Ctrl+C để dừng.

## Thử trước với dữ liệu mô phỏng

Trên Windows, mở `1-DEMO.cmd` trong gói đã giải nén. Trên macOS hoặc Linux,
chạy `python3 demo.py`. Trình duyệt mở trang có dòng **Thử API trên máy**.
Nếu trình duyệt không tự mở, dùng đường dẫn in trong cửa sổ máy chủ.

1. Chọn **Học viên A**, nhập tên thử rồi lưu hồ sơ. Tải lại để kiểm tra dữ liệu.
2. Vào **Thực đơn**, nhập tên, thêm món (ví dụ F1, 1 khẩu phần) rồi lưu.
3. Mở **Nhật ký**. Thực đơn vừa lưu chưa xuất hiện trong danh sách món đã ăn.
4. Ghi F1, 90 kcal và 9 g đạm. Chọn ngày khác rồi quay lại để kiểm tra.
5. Mở **Kiểm tra API v1** dưới trang. Mã 200 cho biết đã đọc hoặc cập nhật thành công, 201 cho biết đã tạo mới.
6. Đăng xuất, chọn **Học viên B**. Kiểm tra hồ sơ, thực đơn và nhật ký đều trống. Quay lại A để xem dữ liệu cũ.

Demo chạy cùng mã xử lý API Python, thay Supabase Auth và kho dữ liệu bằng
hai tài khoản mô phỏng trong bộ nhớ. Tắt máy chủ sẽ xóa dữ liệu demo.
Planner trên thiết bị vẫn dùng localStorage riêng theo địa chỉ và cổng.

## Thử với Supabase

Trên Windows, mở `2-SUPABASE.cmd` trong gói thử. Trên macOS hoặc Linux
chạy `python3 live.py`. Trong repo cũng có thể chạy `python3 server.py` rồi
mở [trang học viên](http://127.0.0.1:8000/profile.html) nếu dùng cổng mặc định.

**Chế độ này ghi vào dự án Supabase thật.** Dùng tài khoản kiểm thử đã có.
Muốn chỉ đọc, đăng nhập rồi xem ba thẻ, không bấm các nút lưu. Lưu hồ sơ
sẽ thay thế các trường trong hồ sơ hiện tại. Lưu món và thực đơn sẽ tạo
bản ghi thật. Giao diện v1 chưa hỗ trợ xóa. Không chạy lại migration trên
dự án hiện tại. Chỉ dùng file cấu hình có khóa công khai của dự án.

Thử lại quy trình A/B bằng hai tài khoản kiểm thử riêng và mở cửa sổ ẩn
danh thứ hai để xác nhận A đọc lại được dữ liệu. Phiên chỉ nằm trong bộ
nhớ của trang. Tải lại trang cần đăng nhập lại. Không tự nhập bản nháp.

## Hợp đồng HTTP

Gửi `Authorization: Bearer <Supabase access token>` cho mọi yêu cầu.
PUT và POST nhận `application/json` tối đa 128 KiB. Không gửi `user_id`.
API xác minh phiên với Supabase Auth rồi chuyển token của học viên cho
PostgREST. RLS áp dụng cho cả hai hàm ghi với quyền của người gọi.

| Endpoint | Dữ liệu |
| --- | --- |
| GET /api/v1/me | Trả `id` và `email` của phiên. |
| GET /api/v1/profile | Trả `profile`, giá trị null khi chưa có hồ sơ. |
| PUT /api/v1/profile | Thay thế hồ sơ. Bắt buộc `name`. Các trường tùy chọn bị bỏ qua sẽ thành null. |
| GET /api/v1/meal-plans | Trả `plans` kèm `items` theo bữa và thứ tự. |
| POST /api/v1/meal-plans | Ghi `plan_id`, `title` và 1–100 `items` trong một giao dịch. |
| GET /api/v1/diary?day=YYYY-MM-DD | Trả `entries` theo ngày địa phương. |
| POST /api/v1/diary | Cần `entry_id`, `day`, `meal`, `food`. Có thể thêm `amount`, `calories`, `protein_g`, `notes`. |

Hai danh sách trả tối đa 100 bản ghi mỗi lần. Dùng `offset=100` cho trang
tiếp theo. Ví dụ nội dung POST thực đơn sau khi đã lưu hồ sơ

```json
{
  "plan_id": "43ad6d04-ea0a-48ca-afd1-509b6fe86470",
  "title": "Bữa sáng thử",
  "items": [
    {"item_id":"50fe7b00-1cbc-4b00-82bb-671d71306470","meal":"breakfast","food":"F1","quantity":1,"unit":"serving"}
  ]
}
```

Mỗi thao tác mới dùng UUID mới. Giữ nguyên UUID và nội dung khi thử gửi
lại. Lần đầu trả 201, gửi lại cùng nội dung trả 200 với `created=false`.
Nếu nội dung khác, API trả 409. Mã 409 cũng có thể báo `profile_required`
khi chưa tạo hồ sơ. Phiên thiếu hoặc hết hạn trả 401, dữ liệu sai trả
400 hoặc 422. Xem [quy ước dữ liệu](../supabase/README.md).

## Kiểm thử dành cho developer

Trong repo đầy đủ, cài các gói từ `requirements.txt` rồi chạy
`python -m unittest discover -s tests`. Bộ test HTTP dùng Starlette
TestClient và dữ liệu mô phỏng. Hai bài SQL chạy trên cơ sở dữ liệu
thử biệt lập. Không tạo tài khoản giả trên dự án thật để chạy bài SQL.
