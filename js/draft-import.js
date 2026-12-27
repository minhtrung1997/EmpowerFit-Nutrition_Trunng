// Explicit local preview only. Loading this script does not inspect any drafts.
const EmpowerFitDrafts = (() => {
  'use strict';

  function check(ok, message) {
    if (!ok) throw new Error(message);
  }

  function record(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function readJSON(storage, key) {
    const raw = storage.getItem(key);
    if (raw === null) return null;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error('JSON hỏng trong ' + key);
    }
    check(record(data), 'Sai cấu trúc dữ liệu trong ' + key);
    return data;
  }

  function text(value, field, limit = 120) {
    check(typeof value === 'string' && value.trim() && !value.includes('\0') &&
      [...value.trim()].length <= limit, 'Thiếu hoặc sai ' + field);
    return value.trim();
  }

  function number(value, field, max = Infinity, allowZero = false) {
    if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) value = Number(value);
    check(Number.isFinite(value) && (allowZero ? value >= 0 : value > 0) && value <= max,
      'Giá trị không hợp lệ cho ' + field);
    return value;
  }

  function choice(value, allowed, field) {
    check(allowed.includes(value), 'Giá trị không hợp lệ cho ' + field);
    return value;
  }

  function profileFrom(client, allowBlankName) {
    check(record(client), 'Thiếu hồ sơ bản nháp');
    const profile = {};
    const blank = client.name == null || (typeof client.name === 'string' && !client.name.trim());
    if (!allowBlankName || !blank) profile.name = text(client.name, 'Client Name');
    for (const [key, max] of Object.entries({age: 120, height: 300, weight: 600})) {
      if (client[key] != null && client[key] !== '') profile[key] = number(client[key], key, max);
    }
    if ('age' in profile) check(Number.isInteger(profile.age), 'Tuổi phải là số nguyên');
    if (client.sex) profile.sex = choice(client.sex, ['male', 'female'], 'sex');
    for (const key of ['activity', 'goal', 'notes']) {
      const value = client[key];
      if (value == null || (typeof value === 'string' && !value.trim())) continue;
      profile[key] = text(value, key, key === 'notes' ? 2000 : 120);
    }
    return profile;
  }

  function preparation(method) {
    // Match the Planner's legacy preparation names, rejecting unknown values.
    if (['raw', 'cooled'].includes(method)) return 'fresh';
    if (['boiled', 'steamed', 'pan_fried'].includes(method)) return 'moderate';
    if (['grilled', 'deep_fried'].includes(method)) return 'intense';
    return choice(method ?? 'fresh', ['fresh', 'moderate', 'intense'], 'cookingMethod');
  }

  function settings(draft) {
    const result = {
      target_formula: choice(draft.targetFormula ?? 'herbalife', ['herbalife', 'normal'], 'targetFormula'),
      calibration_mode: choice(draft.calibrationMode ?? 'coach', ['coach', 'raw'], 'calibrationMode'),
    };
    if (draft.customCalories != null) {
      result.custom_calories = number(draft.customCalories, 'customCalories', 20000);
    }
    if (draft.coachFactors != null) {
      for (const mode of ['moderate', 'intense']) {
        const factors = draft.coachFactors[mode];
        check(record(factors), 'Thiếu hệ số ' + mode);
        result[mode + '_calorie_factor'] = number(factors.calories, mode + '.calories', Infinity, true);
        result[mode + '_protein_factor'] = number(factors.protein, mode + '.protein', Infinity, true);
      }
    }
    return result;
  }

  function read(code = '', storage = localStorage, {allowBlankName = false} = {}) {
    check(typeof code === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(code), 'Mã học viên không hợp lệ');
    const key = code ? 'empowerfit_draft:' + code : 'empowerfit_state';
    const draft = readJSON(storage, key);
    check(draft, 'Không tìm thấy bản nháp ' + key);
    const profile = profileFrom(draft.client, allowBlankName);
    const meals = draft.meals;
    check(record(meals) && Object.keys(meals).every(k => MEAL_SLOTS.some(slot => slot.id === k)),
      'Cấu trúc bữa ăn không hợp lệ');

    // Planner stores the amount in "grams" even for a serving. Resolve its real unit.
    let cache;
    const items = [];
    const mealCounts = {};
    for (const {id} of MEAL_SLOTS) {
      const rows = Object.hasOwn(meals, id) ? meals[id] : [];
      check(Array.isArray(rows), 'Sai danh sách món ở ' + id);
      mealCounts[id] = rows.length;
      check(items.length + rows.length <= 100, 'API v1 chỉ nhận tối đa 100 món');
      rows.forEach((row, position) => {
        check(record(row), 'Sai dữ liệu món ở ' + id);
        const food = text(row.food, 'food', 300);
        let unit = row.unit;
        if (unit == null && Object.hasOwn(FOOD_DATABASE, food)) unit = FOOD_DATABASE[food].unit;
        if (unit == null) {
          cache ??= readJSON(storage, 'empowerfit_vn_cache') ?? {};
          if (Object.hasOwn(cache, food)) unit = cache[food]?.unit;
        }
        check(unit === 'g' || unit === 'serving',
          'API v1 cần g hoặc serving cho ' + food + ' (hiện có: ' + (unit ?? 'thiếu đơn vị') + ')');
        items.push({
          item_id: crypto.randomUUID(), meal: id, position, food,
          quantity: number(row.grams, food), unit, cooking_method: preparation(row.cookingMethod),
        });
      });
    }

    // Temporary preview IDs also account for the UUIDs in the API size limit.
    const plan = items.length ? {
      plan_id: crypto.randomUUID(), title: code ? 'Bản nháp ' + code : 'Bản nháp trên thiết bị',
      ...settings(draft), items,
    } : null;
    if (plan) check(new TextEncoder().encode(JSON.stringify(plan)).length <= 128 * 1024,
      "Thực đơn vượt giới hạn 128 KiB của API v1");
    return {profile, plan, mealCounts};
  }

  // Stable UUIDv8 values for the same account and selected content, even after reload.
  async function contentId(value) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
    const bytes = new Uint8Array(digest, 0, 16);
    bytes[6] = (bytes[6] & 15) | 128;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join("-");
  }

  async function forAccount({plan_id, items, ...settings}, owner) {
    check(owner, "Thiếu tài khoản đích");
    const positions = new Map();
    const rows = items.map(({item_id, ...row}) => {
      row.position = positions.get(row.meal) ?? 0;
      positions.set(row.meal, row.position + 1);
      return row;
    });
    const id = await contentId(["EmpowerFit/import/v1", owner, settings, rows]);
    return {...settings, plan_id:id, items:await Promise.all(rows.map(async (row, i) =>
      ({...row, item_id:await contentId([id, i])})))};
  }

  // A receipt is a hint only. Never use stored data to choose the owner or POST body.
  async function pendingImport(owner, title) {
    const key = "empowerfit_import:" + await contentId(["pending/v1", owner, title]);
    return {
      read() {
        try { return localStorage.getItem(key); }
        catch { return null; }
      },
      start(id) {
        try { localStorage.setItem(key, id); }
        catch { return false; }
        return true;
      },
      finish(id) {
        try {
          if (localStorage.getItem(key) === id) localStorage.removeItem(key);
        } catch { /* A server match also resolves a stale receipt. */ }
      }
    };
  }

  return Object.freeze({read, forAccount, pendingImport});
})();
