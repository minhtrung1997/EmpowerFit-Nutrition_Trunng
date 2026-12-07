// The browser uses the project's publishable key and the signed-in student's access token.
const projectUrl = "https://begsqdvnwyvbzkbrkelf.supabase.co";
const publishableKey = "sb_publishable_D_m2P1jl2ZBtK6oa7tjkBw_pv-MWDqs";
const login = document.querySelector("#login");
const profile = document.querySelector("#profile");
const account = document.querySelector("#account");
const statusLine = document.querySelector("#status");
const retry = document.querySelector("#retry");
const logout = document.querySelector("#logout");
let session;
let exists;

async function request(path, { method = "GET", body, token, prefer } = {}) {
  const headers = { apikey: publishableKey };
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(projectUrl + path, {
    method, headers, body: body && JSON.stringify(body), cache: "no-store",
    redirect: "error", credentials: "omit"
  });
  if (!res.ok) throw Object.assign(new Error(), { status: res.status });
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function clearSession() {
  session = null;
  profile.reset();
  login.reset();
  profile.elements[0].disabled = true;
  document.querySelector("#identity").textContent = "";
  account.hidden = true;
  login.hidden = false;
  retry.hidden = true;
}

function ownRow() {
  return "/rest/v1/student_profiles?user_id=eq." + encodeURIComponent(session.user.id);
}

async function loadProfile() {
  retry.hidden = true;
  profile.elements[0].disabled = true;
  logout.disabled = true;
  try {
    const rows = await request(ownRow() + "&select=name,height,weight,activity,goal", { token: session.access_token });
    exists = rows.length > 0;
    for (const input of profile.querySelectorAll("input")) input.value = rows[0]?.[input.name] ?? "";
    profile.elements[0].disabled = false;
    statusLine.textContent = exists ? "Đã tải hồ sơ." : "Điền thông tin để tạo hồ sơ.";
  } catch (error) {
    if (error.status === 401) clearSession();
    else retry.hidden = false;
    statusLine.textContent = error.status === 401 ? "Phiên đã hết hạn. Hãy đăng nhập lại." : "Chưa tải được hồ sơ.";
  } finally {
    logout.disabled = false;
  }
}

login.addEventListener("submit", async (event) => {
  event.preventDefault();
  login.elements[0].disabled = true;
  try {
    session = await request("/auth/v1/token?grant_type=password", {
      method: "POST", body: { email: login.querySelector("#email").value.trim(), password: login.querySelector("#password").value }
    });
    login.reset();
    login.hidden = true;
    account.hidden = false;
    document.querySelector("#identity").textContent = session.user.email;
    await loadProfile();
  } catch {
    statusLine.textContent = "Chưa đăng nhập được. Kiểm tra email, mật khẩu và kết nối.";
  } finally {
    login.elements[0].disabled = false;
  }
});

profile.addEventListener("submit", async (event) => {
  event.preventDefault();
  retry.hidden = true;
  const body = Object.fromEntries(new FormData(profile));
  for (const k of ["height", "weight"]) body[k] = body[k] ? Number(body[k]) : null;
  profile.elements[0].disabled = true;
  logout.disabled = true;
  try {
    const rows = await request(exists ? ownRow() : "/rest/v1/student_profiles", {
      method: exists ? "PATCH" : "POST", body, token: session.access_token, prefer: "return=representation"
    });
    if (rows.length !== 1) throw new Error();
    exists = true;
    statusLine.textContent = "Đã lưu hồ sơ.";
  } catch (error) {
    if (error.status === 401) clearSession();
    if (error.status === 409) retry.hidden = false;
    statusLine.textContent = error.status === 401 ? "Phiên đã hết hạn. Hãy đăng nhập lại." : "Chưa xác nhận lưu thành công. Hãy thử lại hoặc tải lại hồ sơ.";
  } finally {
    profile.elements[0].disabled = !session;
    logout.disabled = false;
  }
});

retry.addEventListener("click", loadProfile);
logout.addEventListener("click", async () => {
  const token = session.access_token;
  clearSession();
  login.elements[0].disabled = true;
  try {
    await request("/auth/v1/logout?scope=local", { method: "POST", token });
    statusLine.textContent = "Đã đăng xuất.";
  } catch {
    statusLine.textContent = "Đã đóng phiên trên thiết bị. Chưa xác nhận đăng xuất trên máy chủ.";
  } finally {
    login.elements[0].disabled = false;
  }
});
window.addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });
