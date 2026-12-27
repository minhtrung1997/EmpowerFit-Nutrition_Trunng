// Supabase handles sign-in. All student data goes through the same-origin API.
"use strict";
const $ = selector => document.querySelector(selector);
const meals = {breakfast:"Sáng", snack1:"Giữa sáng", lunch:"Trưa", snack2:"Chiều", dinner:"Tối", snack3:"Bữa khuya"};
const messages = {
  profile_required: "Hãy lưu hồ sơ trước khi thêm món.",
  id_conflict: "Mã đã có dữ liệu khác. Hãy tải lại để kiểm tra.",
  invalid_session: "Phiên đã hết hạn. Hãy đăng nhập lại.",
  invalid_query: "Hãy chọn ngày hợp lệ.",
  invalid_items: "Mỗi thực đơn cần từ 1 đến 100 món."
};
let config, token, ownerId, active = "profile", busy = false, loaded = false;
const pending = new Map();

function status(text, error = false) {
  $("#status").classList.toggle("error", error);
  $("#status").textContent = text;
}

function clearSession() {
  draftPreview.reset();
  ownerId = null;
  token = null;
  loaded = false;
  pending.clear();
  for (const form of document.forms) form.reset();
  for (const id of ["identity", "calls", "items", "planList", "entryList"]) $("#"+id).replaceChildren();
  $("#day").value = "";
  $("#account").hidden = true;
  $("#signin").hidden = false;
}

async function run(action) {
  if (busy) return;
  busy = true;
  const main = $("main");
  main.inert = true;
  status("Đang xử lý…");
  try {
    await action();
  } catch (error) {
    if (error.status === 401 && token) clearSession();
    status((error.progress || "") + (messages[error.code] || (error.status === 422 ? "Kiểm tra dữ liệu nhập. " + error.code :
      "Chưa xác nhận được kết quả. Kiểm tra kết nối và tải lại dữ liệu trước khi thử lại.")), true);
  } finally {
    busy = false;
    main.inert = false;
    $("#profile button").disabled = !loaded;
  }
}

async function request(path, method = "GET", body) {
  const auth = path.startsWith("/auth/");
  const headers = auth ? {apikey:config.key} : {};
  if (token) headers.Authorization = "Bearer " + token;
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(auth ? config.url + path : "/api/v1/" + path, {
    method, headers, body: body && JSON.stringify(body), cache:"no-store",
    credentials:"omit", redirect:"error", signal: AbortSignal.timeout(35000)
  });
  if (!auth) {
    const line = document.createElement("li");
    line.textContent = method + " /api/v1/" + path + " → " + res.status;
    $("#calls").prepend(line);
    if ($("#calls").children.length > 30) $("#calls").lastChild.remove();
  }
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw Object.assign(new Error(), {status:res.status, code:data?.error});
  return data;
}

function addItem() {
  const item = $("#item").content.firstElementChild.cloneNode(true);
  fillMeals(item.querySelector("select"));
  item.querySelector("button").onclick = () => {
    if ($("#items").childElementCount > 1) item.remove();
    else status("Cần giữ ít nhất một món trong thực đơn.", true);
  };
  $("#items").append(item);
}

function fillMeals(select) {
  for (const [key, title] of Object.entries(meals)) select.add(new Option(title, key));
}

function values(parent) {
  const result = {};
  for (const field of parent.querySelectorAll("[name]")) {
    result[field.name] = field.value.trim() === "" ? null :
      (field.type === "number" ? field.valueAsNumber : field.value.trim());
  }
  return result;
}

function displayList(container, rows, emptyText) {
  container.replaceChildren();
  if (!rows.length) container.textContent = emptyText;
  for (const [heading, ...lines] of rows) {
    const row = document.createElement("article");
    const title = document.createElement("strong");
    title.textContent = heading;
    row.append(title);
    for (const line of lines) {
      const p = document.createElement("p");
      p.textContent = line;
      row.append(p);
    }
    container.append(row);
  }
}

async function listAll(path, key) {
  const rows = [];
  while (true) {
    const suffix = rows.length ? (path.includes("?") ? "&" : "?") + "offset=" + rows.length : "";
    const page = (await request(path + suffix))[key];
    rows.push(...page);
    if (page.length < 100) return rows;
  }
}

async function show(page) {
  draftPreview.reset();
  active = page;
  for (const el of document.querySelectorAll(".page")) el.hidden = el.id !== page;
  for (const button of document.querySelectorAll("nav button")) {
    button.setAttribute("aria-pressed", String(page === button.dataset.page));
  }
  if (page === "profile") {
    loaded = false;
    $("#profile").hidden = true;
    const {profile} = await request("profile");
    fillProfile(profile);
    draftPreview.attach(profile, $("#identity").textContent);
    loaded = true;
    $("#profile").hidden = false;
    status(profile ? "Đã tải hồ sơ." : "Tạo hồ sơ trước khi lưu thực đơn và nhật ký.");
  } else if (page === "plans") {
    const plans = await listAll("meal-plans", "plans");
    displayList($("#planList"), plans.reverse().map(p => [
      p.title + (p.day ? " · " + p.day : ""),
      ...p.items.map(i => meals[i.meal] + " · " + i.food + " · " + i.quantity + (i.unit === "g" ? " g" : " khẩu phần"))
    ]), "Chưa có thực đơn.");
    status("Đã tải " + plans.length + " thực đơn.");
  } else {
    $("#entryList").replaceChildren();
    if (!$("#day").value) return status("Chọn ngày ghi nhận.", true);
    const entries = await listAll("diary?day=" + $("#day").value, "entries");
    displayList($("#entryList"), entries.map(e => [
      meals[e.meal] + " · " + e.food + (e.amount ? " · " + e.amount : ""),
      (e.calories ?? "—") + " kcal · " + (e.protein_g ?? "—") + " g đạm", ...(e.notes ? [e.notes] : [])
    ]), "Chưa ghi món nào trong ngày này.");
    status("Đã tải " + entries.length + " món.");
  }
}

$("#login").onsubmit = event => {
  event.preventDefault();
  run(async () => {
    config = await (await fetch("/js/student-config.json", {cache:"no-store"})).json();
    try {
      const session = await request("/auth/v1/token?grant_type=password", "POST",
        {email:$("#email").value.trim(), password:$("#password").value});
      token = session.access_token;
    } catch {
      $("#password").value = "";
      return status("Đăng nhập chưa thành công. Kiểm tra tài khoản và kết nối.", true);
    }
    $("#login").reset();
    let me;
    try { me = await request("me"); }
    catch (error) { token = null; throw error; }
    ownerId = me.id;
    $("#identity").textContent = me.email || me.id;
    $("#signin").hidden = true;
    $("#account").hidden = false;
    const now = new Date();
    $("#day").value = new Date(now - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
    addItem();
    await show("profile");
  });
};

$("#profile").onsubmit = event => {
  event.preventDefault();
  if (loaded) run(async () => {
    const {profile} = await request("profile", "PUT", values($("#profile")));
    draftPreview.attach(profile, $("#identity").textContent);
    status("Đã lưu hồ sơ.");
  });
};

function saveNew(form, path, read, assignIds) {
  form.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const draft = read();
      const fingerprint = JSON.stringify(draft);
      let previous = pending.get(form);
      if (previous?.fingerprint !== fingerprint) {
        previous = {fingerprint, body:assignIds(draft)};
        pending.set(form, previous);
      }
      const {created} = await request(path, "POST", previous.body);
      pending.delete(form);
      form.reset();
      if (form.id === "plan") {
        $("#items").replaceChildren();
        addItem();
      }
      try { await show(active); }
      catch (error) {
        if (error.status === 401) throw error;
        return status("Đã lưu. Hãy tải lại để xem danh sách mới.", true);
      }
      status(created ? "Đã lưu thành công." : "Dữ liệu đã có, không tạo bản sao.");
    });
  };
}

saveNew($("#plan"), "meal-plans", () => ({
  title:$("#plan").elements.title.value.trim(), day:$("#plan").elements.day.value || null,
  items:Array.from($("#items").children, values)
}), draft => ({...draft, plan_id:crypto.randomUUID(),
  items:draft.items.map(item => ({...item, item_id:crypto.randomUUID()}))}));
saveNew($("#entry"), "diary", () => {
  if (!$("#day").value) throw {code:"invalid_query"};
  return {...values($("#entry")), day:$("#day").value};
}, draft => ({...draft, entry_id:crypto.randomUUID()}));

function fillProfile(profile) {
  for (const f of $("#profile").querySelectorAll("[name]")) f.value = profile?.[f.name] ?? "";
}

// The dialog sits outside the inert main element. Escape always cancels, even
// when a previous invocation ended with an explicit "create" decision.
function resolvePlanConflict(body, saved, uncertain, hasProfile) {
  const dialog = $("#draftConflict");
  dialog.returnValue = "cancel";
  $("#conflictTitle").textContent = uncertain ? "Lần nhập trước chưa được xác nhận" : "Thực đơn đã thay đổi";
  $("#conflictDetail").textContent = uncertain
    ? body.title + " có một lần nhập khác bị gián đoạn. Hãy kiểm tra mục Thực đơn trước khi tạo mới."
    : body.title + " đã có trên tài khoản. Lần lưu gần nhất có " + saved.items.length +
      " món. Lựa chọn hiện tại có " + body.items.length + " món và nội dung khác.";
  $("#keepPlan").textContent = saved ? "Giữ thực đơn đã lưu" : "Bỏ qua thực đơn";
  $("#conflictEffect").textContent = "Tạo mới vẫn giữ các thực đơn cũ. " +
    (hasProfile ? "Nếu tiếp tục, các trường hồ sơ đã chọn cũng sẽ được lưu. " : "") +
    "Hủy nhập để quay lại mà không ghi dữ liệu.";
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), {once:true});
    dialog.showModal();
  });
}

async function prepareImport(plan, hasProfile) {
  const body = await EmpowerFitDrafts.forAccount(plan, ownerId);
  const receipt = await EmpowerFitDrafts.pendingImport(ownerId, body.title);
  // Include imports made before receipts existed and on other devices.
  const saved = (await listAll("meal-plans", "plans")).filter(p => p.title === body.title);
  const previous = receipt.read();
  const known = saved.some(p => p.plan_id === body.plan_id);
  const uncertain = previous && previous !== body.plan_id && !saved.some(p => p.plan_id === previous);
  if (!known && (uncertain || (saved.length && previous !== body.plan_id))) {
    const choice = await resolvePlanConflict(body, saved.at(-1), uncertain, hasProfile);
    if (choice !== "create") return {choice};
  }
  return {choice:"create", body, receipt};
}

function importDraft(current, profile, plan, ui) {
  return run(async () => {
    // Resolve conflicts before the first PUT so cancellation is side-effect free.
    const prepared = plan ? await prepareImport(plan, Boolean(profile)) : null;
    if (prepared && !["create", "keep"].includes(prepared.choice)) {
      return status("Đã hủy lần nhập này. Không ghi dữ liệu mới.");
    }
    let result = "Giữ nguyên hồ sơ.";
    if (profile) {
      // PUT replaces the entire profile. Reject a stale comparison before overwriting.
      const {profile:latest} = await request("profile");
      if (Object.keys(draftLabels).some(k => (latest?.[k] ?? null) !== (current[k] ?? null))) {
        fillProfile(latest);
        draftPreview.attach(latest, $("#identity").textContent);
        return status("Hồ sơ đã thay đổi. Đã tải dữ liệu mới, hãy so sánh lại trước khi nhập.", true);
      }
      const {profile:saved} = await request("profile", "PUT", profile);
      fillProfile(saved);
      ui.savedProfile(saved);
      result = "Đã lưu hồ sơ.";
    }
    if (prepared?.choice === "keep") {
      result += " Không nhập thêm thực đơn.";
    } else if (prepared) {
      const {body, receipt} = prepared;
      const tracked = receipt.start(body.plan_id);
      try {
        const {created} = await request("meal-plans", "POST", body);
        receipt.finish(body.plan_id);
        result += created ? " Đã lưu thực đơn gồm " + plan.items.length + " món." :
          " Thực đơn đã có, không tạo bản sao.";
      } catch (error) {
        // A definitive rejection is not a lost acknowledgment.
        if ([400, 401, 403, 409, 413, 422].includes(error.status)) receipt.finish(body.plan_id);
        const progress = result + " Chưa xác nhận được việc lưu thực đơn. " +
          (tracked ? "Khi mở lại, chọn cùng bản nháp và các món cũ để thử lại. " :
            "Không lưu được dấu lần nhập trên máy. Hãy kiểm tra Thực đơn trước khi thử lại. ");
        if (error.status !== 401) ui.retryPlan(progress);
        throw Object.assign(error, {progress});
      }
    }
    ui.close();
    status(result);
  });
}

const draftPreview = createDraftPreview($, meals, importDraft);
fillMeals($("#entry select"));
$("#add").onclick = addItem;
$("#day").onchange = () => run(() => show("diary"));
$("#retry").onclick = () => run(() => show(active));
for (const button of document.querySelectorAll("nav button")) {
  button.onclick = () => run(() => show(button.dataset.page));
}
$("#logout").onclick = () => run(async () => {
  const closing = request("/auth/v1/logout?scope=local", "POST");
  clearSession();
  try { await closing; status("Đã đăng xuất."); }
  catch { status("Đã đóng phiên tại đây. Chưa xác nhận đăng xuất trên máy chủ.", true); }
});
window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
