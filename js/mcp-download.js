'use strict';

const ticket = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
const button = document.getElementById('download');
const status = document.getElementById('status');

if (!ticket) {
  button.disabled = true;
  status.textContent = 'Hãy mở lại đường dẫn tải từ cuộc trò chuyện.';
}

button.addEventListener('click', async () => {
  button.disabled = true;
  status.textContent = 'Đang tạo PDF…';
  try {
    const response = await fetch(location.pathname, {
      method: 'POST',
      body: ticket,
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!response.ok) {
      status.textContent = response.status === 403
        ? 'Đường dẫn đã hết hạn hoặc không hợp lệ. Hãy yêu cầu một đường dẫn mới.'
        : 'Chưa tải được báo cáo.';
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]
      || 'EmpowerFit.pdf';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'PDF đã sẵn sàng.';
  } catch {
    status.textContent = 'Không thể kết nối. Hãy thử tải lại.';
  } finally {
    button.disabled = false;
  }
});
