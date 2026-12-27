"use strict";

// Only enumerate Planner keys on explicit request. Never enumerate profile data.
function localDraftCodes(storage) {
  const codes = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === "empowerfit_state") codes.push("");
    else if (/^empowerfit_draft:[A-Za-z0-9_-]{1,64}$/.test(key)) codes.push(key.split(":")[1]);
  }
  return codes.sort();
}

const draftLabels = {
  name:"Họ tên", age:"Tuổi", sex:"Giới tính", height:"Chiều cao (cm)",
  weight:"Cân nặng (kg)", activity:"Mức vận động", goal:"Mục tiêu", notes:"Ghi chú"
};

function mergeDraftProfile(current, incoming, selected) {
  const merged = {};
  for (const key of Object.keys(draftLabels)) {
    const value = incoming[key];
    merged[key] = selected.has(key) && value != null && value !== "" ? value : current[key] ?? null;
  }
  return merged;
}

function createDraftPreview($, meals, onSave) {
  const save = $("#saveDraft"), outcome = $("#draftOutcome");
  let selection;

  function updateSave() {
    const {profile, fields, items} = selection;
    save.disabled = !profile.name || (!fields && !items.size);
    save.textContent = "Xác nhận nhập · " + fields + " trường · " + items.size + " món";
  }

  save.onclick = () => {
    if (!selection || save.disabled || review.hidden || !confirm.checked ||
        selection.code !== code.value || !target) return;
    const {profile, fields, plan, items} = selection;
    const chosen = items.size ? {...plan, items:plan.items.filter(item => items.has(item))} : null;
    return onSave(current, fields ? profile : null, chosen, {
      savedProfile(value) {
        current = value;
        selection.fields = 0;
      },
      retryPlan(text) {
        for (const input of review.querySelectorAll("input")) input.disabled = true;
        save.textContent = "Thử lại thực đơn";
        $("#cancelDraft").textContent = "Đóng";
        outcome.classList.add("error");
        outcome.textContent = text;
      },
      close
    });
  };
  const panel = $("#draftPanel"), box = $("#draftBox"), open = $("#openDraft");
  const code = $("#draftCode"), confirm = $("#confirmTarget"), preview = $("#previewDraft");
  const review = $("#draftReview"), message = $("#draftMessage");
  let current = {}, target = "";

  function node(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }

  function clearReview() {
    selection = null;
    save.disabled = true;
    outcome.textContent = "";
    outcome.classList.remove("error");
    $("#cancelDraft").textContent = "Hủy nhập";
    review.hidden = true;
    message.textContent = "";
    message.classList.remove("error");
    for (const id of ["draftFields", "draftResult", "draftMeals", "draftSummary", "draftMealTitle"]) {
      $("#" + id).replaceChildren();
    }
    $("#draftResult").parentElement.open = false;
    preview.disabled = !(code.value && confirm.checked);
  }

  function close() {
    code.replaceChildren();
    confirm.checked = false;
    clearReview();
    $("#draftTarget").textContent = "";
    box.hidden = true;
    open.hidden = false;
    open.setAttribute("aria-expanded", "false");
    $("#profile").hidden = false;
  }

  function reset() {
    close();
    panel.hidden = true;
    current = {};
    target = "";
  }

  function attach(profile, identity) {
    reset();
    current = profile ?? {};
    target = identity;
    panel.hidden = false;
  }

  function format(key, value) {
    if (value == null || value === "") return "—";
    if (key === "sex") return value === "male" ? "Nam" : "Nữ";
    return String(value);
  }

  function compare(incoming) {
    const selected = new Set();
    const result = $("#draftResult");
    function update() {
      const merged = mergeDraftProfile(current, incoming, selected);
      selection.profile = merged;
      selection.fields = selected.size;
      updateSave();
      result.replaceChildren();
      for (const [key, label] of Object.entries(draftLabels)) {
        result.append(node("dt", label), node("dd", format(key, merged[key])));
      }
      $("#draftSummary").textContent = "Đã chọn " + selected.size + " trường từ bản nháp." +
        (merged.name ? "" : " Cần chọn họ tên để tạo hồ sơ.");
    }
    for (const [key, label] of Object.entries(draftLabels)) {
      const old = current[key], value = incoming[key];
      const changed = value != null && value !== "" && value !== old;
      const row = node("div", "");
      row.className = changed ? "comparison changed" : "comparison";
      const left = node("div", "");
      left.append(node("small", label), format(key, old));
      const right = node("div", "");
      if (changed) {
        const tick = node("label", "");
        tick.className = "tick";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.setAttribute("aria-label", "Dùng " + label + " từ bản nháp");
        // Fill missing values by default. Replacements require an explicit choice.
        input.checked = old == null || old === "";
        input.onchange = () => {
          if (input.checked) selected.add(key);
          else selected.delete(key);
          row.classList.toggle("picked", input.checked);
          update();
        };
        if (input.checked) selected.add(key);
        row.classList.toggle("picked", input.checked);
        tick.append(input, format(key, value));
        right.append(node("small", input.checked ? "Bổ sung" : "Khác giá trị đã lưu"), tick);
      } else {
        right.append(node("small", value == null ? "Trống · giữ nguyên" : "Trùng khớp"), format(key, value));
      }
      row.append(left, right);
      $("#draftFields").append(row);
    }
    update();
  }

  function listMeals(plan) {
    const items = plan?.items ?? [];
    $("#draftMealTitle").textContent = items.length ? "Thực đơn dự kiến · " + items.length + " món" :
      "Bản nháp chỉ có hồ sơ";
    const methods = {fresh:"Tươi", moderate:"Nấu vừa", intense:"Nấu kỹ"};
    for (const [id, label] of Object.entries(meals)) {
      const rows = items.filter(item => item.meal === id);
      if (!rows.length) continue;
      const group = node("article", "");
      group.append(node("strong", label));
      for (const item of rows) {
        const unit = item.unit === "g" ? "g" : "khẩu phần";
        const label = node("label", item.food + " · " + item.quantity + " " + unit + " · " + methods[item.cooking_method]);
        label.className = "tick";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = true;
        input.onchange = () => {
          if (input.checked) selection.items.add(item);
          else selection.items.delete(item);
          updateSave();
        };
        label.append(input);
        group.append(label);
      }
      $("#draftMeals").append(group);
    }
  }

  open.onclick = () => {
    if (!target) return;
    close();
    open.hidden = true;
    open.setAttribute("aria-expanded", "true");
    $("#profile").hidden = true;
    box.hidden = false;
    $("#draftTarget").textContent = target;
    $("#draftPicker").hidden = true;
    $("#cancelDraft").focus();
    try {
      const codes = localDraftCodes(localStorage);
      if (!codes.length) {
        message.textContent = "Chưa có bản nháp tại địa chỉ này. Hãy mở Planner trong cùng trình duyệt và cổng để tạo bản nháp.";
        return;
      }
      code.add(new Option("Chọn mã bản nháp…", ""));
      for (const id of codes) code.add(new Option(id || "Chưa gán mã", id || "@legacy"));
      $("#draftPicker").hidden = false;
      code.focus();
    } catch {
      message.textContent = "Không đọc được bộ nhớ trình duyệt. Hãy kiểm tra quyền lưu dữ liệu của trang.";
      message.classList.add("error");
    }
  };

  $("#cancelDraft").onclick = () => { close(); open.focus(); };
  code.onchange = () => { confirm.checked = false; clearReview(); };
  confirm.onchange = clearReview;
  preview.onclick = () => {
    clearReview();
    if (preview.disabled || !target || box.hidden) return;
    try {
      const id = code.value === "@legacy" ? "" : code.value;
      const draft = EmpowerFitDrafts.read(id, localStorage, {allowBlankName: Boolean(current.name)});
      selection = {code: code.value, plan:draft.plan, items:new Set(draft.plan?.items ?? [])};
      compare(draft.profile);
      listMeals(draft.plan);
      review.hidden = false;
      message.textContent = "Đang xem " + code.selectedOptions[0].text + " → " + target;
    } catch (error) {
      clearReview();
      message.classList.add("error");
      message.textContent = error.message;
    }
  };
  return {attach, reset};
}
