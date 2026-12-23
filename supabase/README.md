# Dữ liệu học viên EmpowerFit

Dự án `mcp_empower_fitness` đã có bảng `student_profiles` trước khi Supabase
ghi nhận migration đầu tiên. Migration `20261223150140_student_meal_plans_and_diary.sql`
đã được áp dụng trên dự án này. **Không chạy lại lệnh tạo bảng hồ sơ.**
Khi dùng CLI với dự án đã có sẵn, đối chiếu lịch sử và xác nhận bản
`202612080001` đã có cấu trúc và quyền tương ứng trước khi đánh dấu nó đã áp dụng
bằng CLI 3.8.0 với đúng dự án đã liên kết
`supabase migration repair 202612080001 --status applied --remote`.
Migration `20261223151911_student_api_writes.sql` bổ sung hai hàm ghi của API v1
và đã được áp dụng. Với dự án mới, áp dụng cả ba file trong `migrations/`
theo thứ tự tăng dần.

## Quy ước cho ứng dụng

Mỗi tài khoản đăng nhập có một hồ sơ. Tạo hồ sơ trước khi lưu thực đơn hay
nhật ký. Khi thêm bản ghi, bỏ qua `user_id` để cơ sở dữ liệu lấy từ
`auth.uid()`. Mã bản nháp trên thiết bị không xác định chủ sở hữu.

| Bảng | Dữ liệu | Cách sử dụng |
| --- | --- | --- |
| `student_profiles` | Hồ sơ theo `user_id` | Bổ sung `age`, `sex`, `notes` tùy chọn cho các trường hiện hữu. |
| `student_meal_plans` | Một thực đơn, công thức và hệ số | `day` để trống cho mẫu dùng lại. Bốn hệ số cùng trống hoặc cùng có giá trị. |
| `student_meal_plan_items` | Món dự kiến theo `plan_id` | Sắp theo `position, item_id` trong từng bữa. Xóa thực đơn sẽ xóa các món dự kiến thuộc thực đơn đó. |
| `student_diary_entries` | Một món đã ăn theo ngày địa phương | Dùng `day` dạng YYYY-MM-DD, sắp theo `created_at, entry_id`. Không tự sao chép từ thực đơn. |

Giữ sáu mã bữa của planner và MCP gồm `breakfast`, `snack1`, `lunch`,
`snack2`, `dinner`, `snack3`. Trong planner, chuyển `grams` sang `quantity`
và lấy `unit` theo món (`g` hoặc `serving`). Chuẩn hóa `cookingMethod`
thành `fresh`, `moderate` hoặc `intense` trước khi lưu vào `cooking_method`.
Nhật ký dùng `amount` dạng chữ. Để trống `calories` hoặc `protein_g` khi chưa biết.

Tạo UUID ở client cho `plan_id`, `item_id`, `entry_id` và dùng lại khi gửi lại
cùng thao tác. Nếu trùng khóa, đọc lại bản ghi và đối chiếu nội dung trước
khi xác nhận thành công. Sửa dữ liệu bằng PATCH đúng khóa, không ghi đè ID.
Mỗi học viên chỉ truy cập dữ liệu của mình. Kho MCP của coach và bản nháp
trên trình duyệt vẫn độc lập với các bảng này.

## Kiểm tra

Chạy `tests/student_access.sql` và `tests/student_writes.sql` bằng vai trò postgres
trong cơ sở dữ liệu thử đã có ba migration và Supabase Auth. Bài kiểm tra tạo hai người dùng tạm,
giả lập vai trò authenticated và anon, kiểm tra quyền giữa hai tài khoản,
khóa ngoại, dữ liệu trùng và việc xóa thực đơn. Giao dịch con hoàn tác dữ
liệu thử kể cả khi mọi kiểm tra đều đạt. Bài kiểm tra không đăng nhập qua HTTP.
