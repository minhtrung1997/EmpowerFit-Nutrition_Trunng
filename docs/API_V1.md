# EmpowerFit API v1 · Hướng dẫn chạy thử

Cần Python 3.10 trở lên và trình duyệt hiện đại. Chạy từ thư mục chứa
`server.py`. Bản thử dùng thư viện chuẩn Python, không cần khóa MCP hay
cài thêm gói. Đóng cửa sổ máy chủ hoặc nhấn Ctrl+C để dừng.

## Bản nháp trên máy và cổng cố định

| Lệnh | Planner | Biến môi trường |
|---|---|---|
| `python3 demo.py` | http://127.0.0.1:8011/ | `EMPOWERFIT_DEMO_PORT` |
| `python3 live.py` | http://127.0.0.1:8012/ | `EMPOWERFIT_LIVE_PORT` |

Hai lệnh tự mở `/profile.html`. Để thử bản nháp, mở **Planner** theo bảng
trên trong cùng hồ sơ trình duyệt, dùng cửa sổ thường. Nhập mã `TEST30`,
chọn **Mở bản nháp theo mã**, nhập tên giả vào Client Name rồi đóng tab.
Dừng máy chủ, chạy lại cùng lệnh và mở lại đúng mã. Tên phải còn.
Thử mã đó ở chế độ kia để kiểm tra hai bản nháp độc lập. Không cần đăng nhập.

Trình duyệt lưu bản nháp trong `localStorage` theo giao thức, tên máy và
cổng. Tab mới có thể quên mã đang mở vì mã này ở `sessionStorage`.
Nếu cổng bận, dừng tiến trình cũ rồi chạy lại. Ứng dụng không tự đổi cổng.
Dùng hai cổng khác nhau từ 1 đến 65535 và giữ nguyên cấu hình giữa các lần
chạy. Tránh dùng lại cổng của chế độ kia, kể cả khi đã tắt máy chủ đó.

**Tìm bản nháp cũ**. Xem lịch sử trình duyệt để tìm địa chỉ đúng chế độ.
Ví dụ, nếu demo từng chạy ở `http://127.0.0.1:54321`, trên Linux chạy
`EMPOWERFIT_DEMO_PORT=54321 python3 demo.py` rồi mở http://127.0.0.1:54321/
và chọn lại mã cũ hoặc **Mở bản nháp chưa gán mã**. Với live, dùng
`EMPOWERFIT_LIVE_PORT=54321 python3 live.py` nếu đó là cổng live cũ.
Dùng đúng tên máy cũ (`localhost` khác `127.0.0.1`). Cấu hình trên chỉ áp dụng
cho lần chạy đó. Bản nháp không tự chuyển cổng hay đồng bộ lên Supabase.
Nếu đã xóa dữ liệu trang, quay lại cổng cũ cũng không khôi phục được.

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

## 3.1 · Kiểm tra bản nháp tại chỗ

Chạy `python3 demo.py`. Trong Planner http://127.0.0.1:8011/ mở mã TEST30,
điền Client Name, thêm hai món tính bằng gram vào cùng bữa và một món vào
bữa khác. Chờ lưu xong rồi đóng tab Planner. Dùng cùng hồ sơ trình duyệt
để mở http://127.0.0.1:8011/profile.html và tải lại trang. Không cần đăng nhập.

Sau khi trang tải xong, mở DevTools → Network, xóa danh sách yêu cầu.
Ở Console, dùng dữ liệu thử và chạy:

```js
{
  const key = 'empowerfit_draft:TEST30';
  const before = localStorage.getItem(key);
  const preview = EmpowerFitDrafts.read('TEST30');
  console.log(preview.profile.name, preview.mealCounts);
  console.table(preview.plan?.items);
  console.log('Bản gốc nguyên vẹn', before === localStorage.getItem(key));
}
```

Kết quả đúng có sáu ô đếm, thứ tự position 0, 1 rồi bắt đầu lại ở 0 cho
bữa khác. Bản gốc nguyên vẹn trả về true. Lệnh đọc không phát sinh request.
Dùng `EmpowerFitDrafts.read()` cho bản chưa gán mã. Thử JSON lỗi bằng kho
giả, không sửa localStorage thật:

```js
EmpowerFitDrafts.read('TEST30', {getItem: () => '{'})
```

Cần tên học viên hợp lệ. Bản chỉ có hồ sơ trả về plan bằng null. Đơn vị
lấy từ món, danh mục Planner hoặc cache món Việt. Nếu thiếu đơn vị hoặc
gặp ml, dừng và báo lỗi để tránh đổi sai định lượng. API v1 nhận g và
serving, tối đa 100 món. Chỉ profile và plan là dữ liệu cho API, mealCounts
dùng cho giao diện. Mỗi lần đọc tạo UUID mới. Khi triển khai gửi lại, giữ
nguyên kết quả lần đọc đầu cho cùng lần nhập. Chưa có thao tác gửi ở bước này.

Kiểm thử tự động dùng Node.js 18+ và Python:
`python3 -m unittest discover -s tests -p test_draft_import.py -v`.

## 3.2 và 3.3 · Chọn và so sánh bản nháp

Chạy `python3 demo.py`. Dùng cửa sổ thường, cùng hồ sơ trình duyệt và cổng
8011 cho cả [Planner](http://127.0.0.1:8011/) và
[Góc học viên](http://127.0.0.1:8011/profile.html). Tải lại trang sau khi cập nhật.

1. Tạo bản nháp TEST30, đặt tên Trung Demo, cân nặng 68 kg, để trống ghi chú.
   Thêm hai món tính bằng gram. Đóng tab Planner.
2. Đăng nhập học viên A. Lưu hồ sơ thử với tên A, cân nặng 70 kg và ghi chú
   “Giữ lại”. Bản nháp không tự nhập khi đăng nhập.
3. Trong Hồ sơ, chọn **Nhập từ bản nháp trên thiết bị này**, chọn TEST30,
   xác nhận tài khoản A và bấm **Xem trước**. Kiểm tra mã và tài khoản đích.
   Đổi mã phải ẩn bản so sánh và yêu cầu xác nhận lại.
4. Mở **Hồ sơ sau khi ghép**. Ban đầu phải thấy 70 kg. Chọn cân nặng từ
   bản nháp để xem 68 kg. Tên A và ghi chú cũ phải còn. Bỏ chọn để trở về
   70 kg. Kiểm tra thứ tự, lượng và cách chế biến trong thực đơn.
5. Bấm **Hủy nhập**. Hồ sơ vẫn là 70 kg. Kiểm tra lịch sử API không có
   PUT hoặc POST mới từ lúc mở trình chọn. Mở lại TEST30 ở Planner để
   xác nhận bản nháp vẫn là 68 kg.
6. Mở lại xem trước, đăng xuất, vào B. Không còn lựa chọn, xác nhận hay
   thông tin hồ sơ của A. Các mã vẫn có thể xuất hiện trên cùng trình duyệt
   vì bản nháp dùng chung bộ nhớ của trang. Dùng hồ sơ trình duyệt riêng
   nếu nhiều người dùng chung máy.
7. Dùng cửa sổ riêng tư mới chưa mở Planner để thử trạng thái chưa có bản nháp.

Bản so sánh dùng hồ sơ đã tải hoặc lưu thành công gần nhất. Các thay đổi chưa
lưu trên biểu mẫu không tham gia so sánh. Trường còn thiếu trên tài khoản
được chọn sẵn nếu bản nháp có dữ liệu. Trường đã có chỉ đổi khi người dùng
chọn. Nếu bản nháp thiếu tên, cần có tên trên tài khoản để xem trước.
Bước này chưa ghi hồ sơ hay thực đơn. Chạy `node tests/draft_preview.cjs`
để kiểm tra logic với bộ nhớ chỉ đọc và giao diện mô phỏng.
