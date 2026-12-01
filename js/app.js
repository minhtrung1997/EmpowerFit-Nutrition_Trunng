// EmpowerFit Nutrition App - Main Application Logic

// ============================================================
// STATE
// ============================================================
const LEGACY_DRAFT_KEY = 'empowerfit_state';
const LEARNER_DRAFT_PREFIX = 'empowerfit_draft:';
const ACTIVE_DRAFT_KEY = 'empowerfit_active_draft';
const LEARNER_CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
let activeLearnerCode = '';
let state = createDraft();

function createDraft() {
  return {
    client: { name: '', age: '', sex: 'male', weight: '', height: '', activity: '', goal: '', notes: '' },
    meals: { breakfast: [], snack1: [], lunch: [], snack2: [], dinner: [], snack3: [] },
    targets: null,
    customCalories: null,
    calibrationMode: 'coach',
    coachFactors: null,
    targetFormula: 'herbalife',
  };
}

const DEFAULT_COACH_FACTORS = {
  moderate: { calories: 1.5, protein: 1 / 1.5 },
  intense: { calories: 2, protein: 0.5 }
};

const PREP_LABELS = {
  fresh: 'Tươi',
  moderate: 'Nấu vừa',
  intense: 'Nấu kỹ',
  raw: 'Tươi',
  boiled: 'Nấu vừa',
  steamed: 'Nấu vừa',
  pan_fried: 'Nấu vừa',
  cooled: 'Tươi',
  grilled: 'Nấu kỹ',
  deep_fried: 'Nấu kỹ'
};

function normalizePrepMethod(method) {
  if (method === 'boiled' || method === 'steamed' || method === 'pan_fried') return 'moderate';
  if (method === 'grilled' || method === 'deep_fried') return 'intense';
  return method === 'moderate' || method === 'intense' ? method : 'fresh';
}

function getCoachFactors() {
  if (!state.coachFactors || !state.coachFactors.moderate || !state.coachFactors.intense) {
    return DEFAULT_COACH_FACTORS;
  }
  return state.coachFactors;
}

function isHerbalifeFood(foodName, food) {
  return /^Herbalife\b/i.test(foodName) || food?.brand === 'Herbalife';
}

function getPrepLabel(method) {
  return PREP_LABELS[normalizePrepMethod(method)] || 'Tươi';
}

// ============================================================
// CALCULATIONS
// ============================================================
function calculateBMR(weight, height, age, sex) {
  // Mifflin-St Jeor Equation
  if (sex === "male") {
    return (10 * weight) + (6.25 * height) - (5 * age) + 5;
  } else {
    return (10 * weight) + (6.25 * height) - (5 * age) - 161;
  }
}

function calculateTDEE(bmr, activityKey) {
  return Math.round(bmr * ACTIVITY_MULTIPLIERS[activityKey]);
}

function calculateTargets(weight, tdee, goalKey, customCals = null) {
  const goal = GOALS[goalKey];
  let targetCals = customCals !== null ? customCals : (tdee + goal.adjustment);
  let protein = Math.round(weight * 2.2);
  let fat = Math.round(weight * 0.8);

  // Herbalife Coach formula: simple kcal/kg approach
  if (state.targetFormula === 'herbalife') {
    protein = Math.round(weight * 1.75);
    fat = Math.round(weight * 0.7);
    if (customCals === null) {
      // Base: 30 kcal/kg maintenance, adjust by goal
      const hblBase = { 
        'Fat Loss (Aggressive)': 26, 'Fat Loss (Moderate)': 28,
        'Maintenance': 30, 'Recomp': 30,
        'Lean Bulk': 34, 'Muscle Gain (Moderate)': 36,
        'Athletic Performance': 32, 'Endurance': 30,
        'Enhanced Athlete': 38
      };
      const kcalPerKg = hblBase[goalKey] || 30;
      targetCals = Math.round(weight * kcalPerKg);
    }
  }

  const proteinCals = protein * 4;
  const fatCals = fat * 9;
  const carbCals = targetCals - proteinCals - fatCals;
  const carbs = Math.max(0, Math.round(carbCals / 4));
  return { calories: Math.round(targetCals), protein, carbs, fat };
}

function calculateFoodMacros(foodName, grams, cookingMethod) {
  const food = FOOD_DATABASE[foodName] || VN_FOOD_CACHE[foodName];
  if (!food) return null;
  const ratio = food.unit === 'serving' ? grams : grams / 100;

  // Raw macros
  let protein = food.protein * ratio;
  let fat = food.fat * ratio;
  let carbs = food.carbs * ratio;
  let fibre = food.fibre * ratio;
  let sodium = food.sodium * ratio;

  let calories = food.calories * ratio;

  // Herbalife products are label-based and never adjusted.
  if (state.calibrationMode === 'coach' && !isHerbalifeFood(foodName, food)) {
    const prep = normalizePrepMethod(cookingMethod);
    const factors = getCoachFactors()[prep];
    if (factors) {
      calories *= factors.calories;
      protein *= factors.protein;
    }
  }

  // If raw mode, use original calorie value from DB
  if (state.calibrationMode === 'raw') {
    calories = food.calories * ratio;
  }

  return {
    calories: Math.round(calories * 10) / 10,
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    fibre: Math.round(fibre * 10) / 10,
    sodium: Math.round(sodium)
  };
}

// ============================================================
// CALIBRATION MODE CONTROLS
// ============================================================
function setCalibrationMode(mode, persist = true) {
  if (mode !== 'coach' && mode !== 'raw') mode = 'coach';
  state.calibrationMode = mode;
  // Show/hide cooking method dropdowns
  document.querySelectorAll('.cook-method-select').forEach(el => {
    el.style.display = mode === 'coach' ? 'inline-block' : 'none';
  });
  // Show/hide coach button
  document.getElementById('coachCalibBtn').style.display = mode === 'coach' ? 'inline-block' : 'none';
  // Recalculate targets + meals
  recalculate(persist);
  MEAL_SLOTS.forEach(slot => renderMealItems(slot.id));
}

function setTargetFormula(formula) {
  state.targetFormula = formula;
  recalculate();
  saveStateToCache();
}

function openCoachCalibModal() {
  const factors = getCoachFactors();
  document.getElementById('factor_moderate_cal').value = factors.moderate.calories;
  document.getElementById('factor_moderate_pro').value = Math.round(factors.moderate.protein * 1000) / 1000;
  document.getElementById('factor_intense_cal').value = factors.intense.calories;
  document.getElementById('factor_intense_pro').value = Math.round(factors.intense.protein * 1000) / 1000;
  document.getElementById('coachCalibModal').style.display = 'flex';
}

function closeCoachCalibModal() {
  document.getElementById('coachCalibModal').style.display = 'none';
}

function calculateCoachFactors() {
  saveCoachFactors();
}

function saveCoachFactors() {
  const moderateCal = parseFloat(document.getElementById('factor_moderate_cal').value);
  const moderatePro = parseFloat(document.getElementById('factor_moderate_pro').value);
  const intenseCal = parseFloat(document.getElementById('factor_intense_cal').value);
  const intensePro = parseFloat(document.getElementById('factor_intense_pro').value);
  if (![moderateCal, moderatePro, intenseCal, intensePro].every(v => Number.isFinite(v) && v >= 0)) {
    alert('Enter valid non-negative factors');
    return;
  }
  state.coachFactors = {
    moderate: { calories: moderateCal, protein: moderatePro },
    intense: { calories: intenseCal, protein: intensePro }
  };
  closeCoachCalibModal();
  recalculate();
  MEAL_SLOTS.forEach(slot => renderMealItems(slot.id));
  saveStateToCache();
}


function getMealTotals(mealId) {
  const items = state.meals[mealId];
  return items.reduce((acc, item) => {
    const macros = calculateFoodMacros(item.food, item.grams, item.cookingMethod);
    if (macros) {
      acc.calories += macros.calories;
      acc.protein += macros.protein;
      acc.carbs += macros.carbs;
      acc.fat += macros.fat;
      acc.fibre += macros.fibre;
      acc.sodium += macros.sodium;
    }
    return acc;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sodium: 0 });
}

function getDayTotals() {
  return Object.keys(state.meals).reduce((acc, mealId) => {
    const t = getMealTotals(mealId);
    acc.calories += t.calories;
    acc.protein += t.protein;
    acc.carbs += t.carbs;
    acc.fat += t.fat;
    acc.fibre += t.fibre;
    acc.sodium += t.sodium;
    return acc;
  }, { calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sodium: 0 });
}

// ============================================================
// VN LIVE FOOD LOOKUP (viendinhduong.vn)
// ============================================================
const VN_FOOD_CACHE = {};
let vnSearchTimeout = null;

async function searchVNFoods(query) {
  if (!query || query.length < 2) return [];
  try {
    const res = await fetch(`${window.location.origin}/api/vn-food?page=1&name=${encodeURIComponent(query)}`);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    return (data.data || []).map(f => {
      const nutrients = {};
      (f.nutritional_components || []).forEach(n => { nutrients[n.key] = parseFloat(n.amount) || 0; });
      const name = `${f.name_vi} - ${f.name_en}`;
      const isLiquid = /sữa|nước|trà|cà phê|sinh tố|juice|milk|tea|coffee|smoothie|drink/i.test(name);
      const entry = {
        protein: nutrients['chat-dam'] || 0,
        carbs: nutrients['chat-bot-duong'] || 0,
        fat: nutrients['chat-beo'] || 0,
        fibre: 0,
        sodium: nutrients['natri'] || 0,
        calories: nutrients['nang-luong'] || 0,
        category: 'VN Dish',
        unit: isLiquid ? 'ml' : 'g'
      };
      VN_FOOD_CACHE[name] = entry;
      return name;
    });
  } catch (e) { console.warn('VN food search failed:', e); return []; }
}

// ============================================================
// UI HELPERS
// ============================================================
function normalizeSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

function getFoodSuggestions(query) {
  if (!query || query.length < 2) return [];
  const q = normalizeSearchText(query);
  return Object.keys(FOOD_DATABASE)
    .filter(name => normalizeSearchText(name).includes(q))
    .slice(0, 8);
}

function formatMacro(val) {
  return Math.round(val * 10) / 10;
}

function updateClientState() {
  state.client.name = document.getElementById('clientName').value;
  state.client.age = parseFloat(document.getElementById('clientAge').value);
  state.client.sex = document.getElementById('clientSex').value;
  state.client.weight = parseFloat(document.getElementById('clientWeight').value);
  state.client.height = parseFloat(document.getElementById('clientHeight').value);
  state.client.activity = document.getElementById('clientActivity').value;
  state.client.goal = document.getElementById('clientGoal').value;
  state.client.notes = document.getElementById('clientNotes').value;
}

function recalculate(persist = true) {
  updateClientState();
  const { weight, height, age, sex, activity, goal } = state.client;
  if (!weight || !height || !age || !sex || !activity || !goal) {
    state.targets = null;
    for (const id of ['bmrDisplay', 'tdeeDisplay', 'targetCalDisplay', 'targetProteinDisplay', 'targetCarbsDisplay', 'targetFatDisplay']) {
      document.getElementById(id).textContent = '—';
    }
    for (const field of ['calories', 'protein', 'carbs', 'fat']) {
      document.getElementById('bar_' + field).style.width = '0%';
    }
    document.getElementById('hblProLabel').textContent = '1.75g/kg';
    document.getElementById('normalProLabel').textContent = '2.2g/kg';
    updateAllMealTotals();
    if (persist) saveStateToCache();
    return;
  }

  const bmr = calculateBMR(weight, height, age, sex);
  const tdee = calculateTDEE(bmr, activity);
  const customCals = state.customCalories;
  const targets = calculateTargets(weight, tdee, goal, customCals);
  state.targets = targets;

  document.getElementById('bmrDisplay').textContent = Math.round(bmr);
  document.getElementById('tdeeDisplay').textContent = tdee;
  document.getElementById('targetCalDisplay').textContent = targets.calories;
  document.getElementById('targetProteinDisplay').textContent = targets.protein + 'g';
  document.getElementById('targetCarbsDisplay').textContent = targets.carbs + 'g';
  document.getElementById('targetFatDisplay').textContent = targets.fat + 'g';

  if (!customCals) {
    document.getElementById('customCalories').value = targets.calories;
  }

  // Update dynamic formula labels
  if (weight) {
    var hblPro = Math.round(weight * 1.75);
    var normPro = Math.round(weight * 2.2);
    document.getElementById('hblProLabel').textContent = hblPro + 'g pro (' + (1.75).toFixed(2) + '/kg)';
    document.getElementById('normalProLabel').textContent = normPro + 'g pro (' + (2.2).toFixed(1) + '/kg)';
  }

  updateDayTotalsBar();
  updateAllMealTotals();
  if (persist) saveStateToCache();
}

function updateDayTotalsBar() {
  const totals = getDayTotals();
  const targets = state.targets;

  const fields = ['calories', 'protein', 'carbs', 'fat'];
  fields.forEach(field => {
    const el = document.getElementById(`total${field.charAt(0).toUpperCase() + field.slice(1)}`);
    if (el) el.textContent = formatMacro(totals[field]);
  });

  if (!targets) return;

  // Progress bars
  ['calories', 'protein', 'carbs', 'fat'].forEach(field => {
    const bar = document.getElementById(`bar_${field}`);
    if (bar) {
      const pct = Math.min(100, Math.round((totals[field] / targets[field]) * 100));
      bar.style.width = pct + '%';
      bar.style.backgroundColor = pct > 105 ? '#ff4444' : pct > 95 ? '#00ff88' : '#2e7d32';
    }
  });
}

function updateAllMealTotals() {
  MEAL_SLOTS.forEach(slot => updateMealTotals(slot.id));
}

function updateMealTotals(mealId) {
  const t = getMealTotals(mealId);
  const el = document.getElementById(`meal_totals_${mealId}`);
  if (el) {
    el.innerHTML = `
      <span>${formatMacro(t.calories)} kcal</span>
      <span>P: ${formatMacro(t.protein)}g</span>
      <span>C: ${formatMacro(t.carbs)}g</span>
      <span>F: ${formatMacro(t.fat)}g</span>
    `;
  }
  updateDayTotalsBar();
}

// ============================================================
// FOOD ITEM MANAGEMENT
// ============================================================
function addFoodItem(mealId) {
  const input = document.getElementById(`food_input_${mealId}`);
  const gramsInput = document.getElementById(`grams_input_${mealId}`);
  const foodName = input.value.trim();
  const grams = parseFloat(gramsInput.value);

  if (!FOOD_DATABASE[foodName] && !VN_FOOD_CACHE[foodName]) {
    input.style.borderColor = '#ff4444';
    setTimeout(() => input.style.borderColor = '', 1500);
    return;
  }
  if (!grams || grams <= 0) {
    gramsInput.style.borderColor = '#ff4444';
    setTimeout(() => gramsInput.style.borderColor = '', 1500);
    return;
  }

  const cookMethod = document.getElementById(`cook_method_${mealId}`).value || 'fresh';
  state.meals[mealId].push({ food: foodName, grams, cookingMethod: cookMethod });
  input.value = '';
  gramsInput.value = '';
  hideSuggestions(mealId);
  renderMealItems(mealId);
  updateMealTotals(mealId);
  saveStateToCache();
}

function removeFoodItem(mealId, index) {
  state.meals[mealId].splice(index, 1);
  renderMealItems(mealId);
  updateMealTotals(mealId);
  saveStateToCache();
}

function createTextElement(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function renderMealItems(mealId) {
  const container = document.getElementById(`meal_items_${mealId}`);
  if (!container) return;
  const items = state.meals[mealId];

  if (items.length === 0) {
    container.replaceChildren(createTextElement('div', 'empty-meal', 'No foods added yet'));
    return;
  }

  const rows = items.map((item, idx) => {
    const macros = calculateFoodMacros(item.food, item.grams, item.cookingMethod);
    const unit = FOOD_DATABASE[item.food]?.unit || VN_FOOD_CACHE[item.food]?.unit || 'g';

    const name = createTextElement('div', 'food-item-name', '');
    name.append(
      createTextElement('span', 'food-name', item.food),
      createTextElement('span', 'food-amount', `${item.grams} ${unit}`),
    );
    if (state.calibrationMode === 'coach') {
      name.append(createTextElement('span', 'food-amount', getPrepLabel(item.cookingMethod)));
    }

    const nutrients = createTextElement('div', 'food-item-macros', '');
    if (macros) {
      const labels = [`${formatMacro(macros.calories)} kcal`, `P: ${formatMacro(macros.protein)}g`,
        `C: ${formatMacro(macros.carbs)}g`, `F: ${formatMacro(macros.fat)}g`];
      nutrients.append(...labels.map(label => createTextElement('span', '', label)));
    } else {
      const warning = createTextElement('span', '', '⚠ Data unavailable (re-search food)');
      warning.style.color = 'var(--danger)';
      nutrients.append(warning);
    }

    const remove = createTextElement('button', 'remove-btn', '✕');
    remove.type = 'button';
    remove.addEventListener('click', () => removeFoodItem(mealId, idx));

    const row = createTextElement('div', 'food-item', '');
    row.append(name, nutrients, remove);
    return row;
  });
  container.replaceChildren(...rows);
}

// ============================================================
// AUTOCOMPLETE
// ============================================================
function showSuggestions(mealId) {
  const input = document.getElementById(`food_input_${mealId}`);
  const dropdown = document.getElementById(`suggestions_${mealId}`);
  const query = input.value;
  const localSuggestions = getFoodSuggestions(query);

  if (localSuggestions.length > 0) {
    renderSuggestions(dropdown, mealId, localSuggestions);
  } else if (query && query.length >= 2) {
    dropdown.innerHTML = '<div class="suggestion-item" style="color:#888;pointer-events:none">Searching Vietnamese dishes...</div>';
    dropdown.style.display = 'block';
  } else {
    dropdown.style.display = 'none';
    return;
  }

  // VN API search - direct call with debounce
  if (query && query.length >= 2) {
    clearTimeout(vnSearchTimeout);
    const draft = state;
    vnSearchTimeout = setTimeout(function() {
      var q = input.value;
      fetch(window.location.origin + '/api/vn-food?page=1&name=' + encodeURIComponent(q))
        .then(function(res) { return res.json(); })
        .then(function(data) {
          if (state !== draft || input.value !== q) return;
          var vnResults = (data.data || []).map(function(f) {
            var nutrients = {};
            (f.nutritional_components || []).forEach(function(n) { nutrients[n.key] = parseFloat(n.amount) || 0; });
            var name = f.name_vi + ' - ' + f.name_en;
            var isLiquid = /sữa|nước|trà|cà phê|sinh tố|juice|milk|tea|coffee|smoothie|drink/i.test(name);
            VN_FOOD_CACHE[name] = {
              protein: nutrients['chat-dam'] || 0,
              carbs: nutrients['chat-bot-duong'] || 0,
              fat: nutrients['chat-beo'] || 0,
              fibre: 0,
              sodium: nutrients['natri'] || 0,
              calories: nutrients['nang-luong'] || 0,
              category: 'VN Dish',
              unit: isLiquid ? 'ml' : 'g'
            };
            return name;
          });
          if (vnResults.length > 0) {
            var local = getFoodSuggestions(q);
            var combined = local.concat(vnResults).slice(0, 12);
            renderSuggestions(dropdown, mealId, combined);
            saveStateToCache();
          }
        })
        .catch(function(e) { console.warn('VN search error:', e); });
    }, 400);
  }
}

function renderSuggestions(dropdown, mealId, suggestions) {
  const rows = suggestions.map(name => {
    const food = FOOD_DATABASE[name] || VN_FOOD_CACHE[name];
    const isLive = !!VN_FOOD_CACHE[name];
    const source = createTextElement(
      'span', isLive ? 'sug-tag sug-tag-live' : 'sug-tag sug-tag-local',
      isLive ? '🇻🇳 Online' : 'Local',
    );
    const label = createTextElement('span', 'sug-name', name + ' ');
    label.append(source);

    const perLabel = food.unit === 'serving' ? '/ serving' : '/ 100 ' + food.unit;
    const macros = createTextElement('span', 'sug-macros',
      `${food.calories} kcal | P:${food.protein}g C:${food.carbs}g F:${food.fat}g ${perLabel}`);
    const row = createTextElement('div', 'suggestion-item', '');
    row.append(label, macros);
    row.addEventListener('click', () => selectFood(mealId, name));
    return row;
  });
  dropdown.replaceChildren(...rows);
  dropdown.style.display = rows.length ? 'block' : 'none';
}

function selectFood(mealId, foodName) {
  const input = document.getElementById(`food_input_${mealId}`);
  const gramsInput = document.getElementById(`grams_input_${mealId}`);
  input.value = foodName;
  hideSuggestions(mealId);
  gramsInput.placeholder = 'g / ml';
  gramsInput.focus();
}

function hideSuggestions(mealId) {
  const dropdown = document.getElementById(`suggestions_${mealId}`);
  if (dropdown) dropdown.style.display = 'none';
}

// ============================================================
// CUSTOM CALORIES
// ============================================================
function applyCustomCalories() {
  const val = parseFloat(document.getElementById('customCalories').value);
  if (val && val > 0) {
    state.customCalories = val;
    recalculate();
  }
}

function resetToCalculated() {
  state.customCalories = null;
  recalculate();
}

// ============================================================
// PDF GENERATION
// ============================================================
function escapePrintText(value) {
  return String(value).replace(/[&<>]/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[character]);
}

function printDraftCode() {
  return activeLearnerCode ? '<p>Mã học viên: ' + escapePrintText(activeLearnerCode) + '</p>' : '';
}

function generatePDF() {
  updateClientState();
  const { name, age, sex, weight, height, activity, goal, notes } = state.client;

  if (!name || !state.targets) {
    alert('Please fill in client details and calculate targets before generating PDF.');
    return;
  }

  const totals = getDayTotals();
  const targets = state.targets;

  // Build meal sections — only include meals with food
  const mealSections = MEAL_SLOTS.map(slot => {
    const items = state.meals[slot.id];
    if (items.length === 0) return null;
    const t = getMealTotals(slot.id);
    const itemRows = items.map(item => {
      const m = calculateFoodMacros(item.food, item.grams, item.cookingMethod);
      const unit = FOOD_DATABASE[item.food]?.unit || VN_FOOD_CACHE[item.food]?.unit || 'g';
      const prep = state.calibrationMode === 'coach' ? ' (' + getPrepLabel(item.cookingMethod) + ')' : '';
      return `
        <tr>
          <td style="padding:6px 8px;border-bottom:1px solid #b0d4b0;">${escapePrintText(item.food)}${prep}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #b0d4b0;text-align:center;">${escapePrintText(item.grams + unit)}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #b0d4b0;text-align:center;">${formatMacro(m.calories)}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #b0d4b0;text-align:center;">${formatMacro(m.protein)}g</td>
          <td style="padding:6px 8px;border-bottom:1px solid #b0d4b0;text-align:center;">${formatMacro(m.carbs)}g</td>
          <td style="padding:6px 8px;border-bottom:1px solid #b0d4b0;text-align:center;">${formatMacro(m.fat)}g</td>
        </tr>
      `;
    }).join('');

    return `
      <div class="meal-section">
        <div class="meal-header-pdf">
          <span class="meal-title-pdf">${slot.label}</span>
          <span class="meal-total-pdf">${formatMacro(t.calories)} kcal &nbsp;|&nbsp; P: ${formatMacro(t.protein)}g &nbsp;|&nbsp; C: ${formatMacro(t.carbs)}g &nbsp;|&nbsp; F: ${formatMacro(t.fat)}g</span>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;color:#1a2e1a;">
          <thead>
            <tr style="background:#dceadc;">
              <th style="padding:6px 8px;text-align:left;color:#2e7d32;">Food</th>
              <th style="padding:6px 8px;color:#2e7d32;">Amount</th>
              <th style="padding:6px 8px;color:#2e7d32;">kcal</th>
              <th style="padding:6px 8px;color:#2e7d32;">Protein</th>
              <th style="padding:6px 8px;color:#2e7d32;">Carbs</th>
              <th style="padding:6px 8px;color:#2e7d32;">Fat</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>
      </div>
    `;
  }).filter(Boolean).join('');

  // Micronutrient totals
  const microTotals = Object.keys(state.meals).reduce((acc, mealId) => {
    state.meals[mealId].forEach(item => {
      const m = calculateFoodMacros(item.food, item.grams, item.cookingMethod);
      if (m) {
        acc.fibre += m.fibre;
        acc.sodium += m.sodium;
      }
    });
    return acc;
  }, { fibre: 0, sodium: 0 });

  const logoB64 = window.LOGO_BASE64 || '';

  const pdfContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <title>House of Health Well Pro - Nutrition Plan - ${escapePrintText(name)}</title>
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@400;600;700;800&family=Barlow:wght@300;400;500;600&display=swap');
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #f0f5f0; color: #1a2e1a; font-family: 'Barlow', sans-serif; font-size: 13px; }
        .page { max-width: 800px; margin: 0 auto; padding: 30px; }

        .header { display: flex; align-items: center; gap: 20px; padding-bottom: 20px; border-bottom: 2px solid #2e7d32; margin-bottom: 24px; }
        .logo { width: 90px; height: 90px; object-fit: contain; }
        .header-text h1 { font-family: 'Barlow Condensed', sans-serif; font-size: 28px; font-weight: 800; color: #1a2e1a; text-transform: uppercase; letter-spacing: 2px; }
        .header-text h2 { font-family: 'Barlow Condensed', sans-serif; font-size: 18px; font-weight: 600; color: #2e7d32; text-transform: uppercase; letter-spacing: 1px; margin-top: 2px; }
        .header-text p { font-size: 11px; color: #4a7a4a; margin-top: 4px; }

        .client-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 24px; }
        .client-card { background: #dceadc; border: 1px solid #a0c8a0; border-radius: 8px; padding: 12px 16px; }
        .client-card label { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #2e7d32; display: block; margin-bottom: 4px; }
        .client-card span { font-size: 15px; font-weight: 600; color: #1a2e1a; }

        .targets-box { background: #dceadc; border: 1px solid #2e7d32; border-radius: 10px; padding: 16px 20px; margin-bottom: 24px; }
        .targets-box h3 { font-family: 'Barlow Condensed', sans-serif; font-size: 16px; font-weight: 700; color: #2e7d32; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 14px; }
        .targets-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
        .target-item { text-align: center; }
        .target-item .val { font-family: 'Barlow Condensed', sans-serif; font-size: 26px; font-weight: 800; color: #1a2e1a; }
        .target-item .lbl { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #4a7a4a; margin-top: 2px; }
        .target-item.highlight .val { color: #2e7d32; }

        .meal-section { margin-bottom: 18px; background: #e4ede4; border-radius: 8px; overflow: hidden; border: 1px solid #b0d4b0; }
        .meal-header-pdf { display: flex; justify-content: space-between; align-items: center; background: #dceadc; padding: 10px 14px; border-bottom: 1px solid #a0c8a0; }
        .meal-title-pdf { font-family: 'Barlow Condensed', sans-serif; font-size: 15px; font-weight: 700; color: #1a2e1a; text-transform: uppercase; letter-spacing: 1px; }
        .meal-total-pdf { font-size: 11px; color: #2e7d32; }

        .day-totals-box { background: #d8e8d8; border: 2px solid #2e7d32; border-radius: 10px; padding: 16px 20px; margin: 24px 0 18px; }
        .day-totals-box h3 { font-family: 'Barlow Condensed', sans-serif; font-size: 16px; font-weight: 700; color: #2e7d32; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 14px; }
        .day-totals-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
        .dt-item { text-align: center; }
        .dt-item .val { font-family: 'Barlow Condensed', sans-serif; font-size: 22px; font-weight: 800; color: #1a2e1a; }
        .dt-item .lbl { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #4a7a4a; }
        .dt-item .diff { font-size: 11px; font-weight: 600; margin-top: 2px; }
        .diff-over { color: #1565c0; }
        .diff-under { color: #c62828; }
        .diff-ok { color: #2e7d32; }

        .micro-box { background: #e4ede4; border: 1px solid #a0c8a0; border-radius: 8px; padding: 14px 18px; margin-bottom: 18px; }
        .micro-box h3 { font-family: 'Barlow Condensed', sans-serif; font-size: 14px; font-weight: 700; color: #4a7a4a; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 10px; }
        .micro-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
        .micro-item { display: flex; justify-content: space-between; padding: 6px 10px; background: #d8e8d8; border-radius: 5px; }
        .micro-item span:first-child { color: #a0b8cc; font-size: 12px; }
        .micro-item span:last-child { color: #1a2e1a; font-weight: 600; font-size: 12px; }

        .notes-box { background: #e4ede4; border: 1px solid #a0c8a0; border-radius: 8px; padding: 14px 18px; margin-bottom: 18px; }
        .notes-box h3 { font-family: 'Barlow Condensed', sans-serif; font-size: 14px; font-weight: 700; color: #4a7a4a; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 8px; }
        .notes-box p { color: #c0d0e0; line-height: 1.6; font-size: 13px; white-space: pre-wrap; }

        .footer { border-top: 1px solid #a0c8a0; padding-top: 14px; display: flex; justify-content: space-between; align-items: center; color: #4a7a4a; font-size: 11px; }
        .footer-brand { color: #2e7d32; font-family: 'Barlow Condensed', sans-serif; font-weight: 700; font-size: 13px; text-transform: uppercase; letter-spacing: 1px; }

        @media print {
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .page { padding: 20px; }
        }
      </style>
    </head>
    <body>
      <div class="page">
        <div class="header">
          <img src="docs/images/logo.jpg" class="logo" alt="Logo">
          <div class="header-text">
            <h1>House of Health Well Pro</h1>
            <h2>Personalised Nutrition Plan</h2>
            <p>Stronger Mind. Stronger Body. Stronger You.</p>
          </div>
        </div>

        ${printDraftCode()}
        <div class="client-grid">
          <div class="client-card"><label>Client</label><span>${escapePrintText(name)}</span></div>
          <div class="client-card"><label>Goal</label><span>${goal}</span></div>
          <div class="client-card"><label>Weight</label><span>${weight} kg</span></div>
          <div class="client-card"><label>Activity Level</label><span>${activity}</span></div>
        </div>

        <div class="targets-box">
          <h3>Daily Targets</h3>
          <div class="targets-grid">
            <div class="target-item highlight"><div class="val">${targets.calories}</div><div class="lbl">Total kcal</div></div>
            <div class="target-item"><div class="val">${targets.protein}g</div><div class="lbl">Protein</div></div>
            <div class="target-item"><div class="val">${targets.carbs}g</div><div class="lbl">Carbohydrates</div></div>
            <div class="target-item"><div class="val">${targets.fat}g</div><div class="lbl">Fat</div></div>
          </div>
        </div>

        <div style="font-family:'Barlow Condensed',sans-serif;font-size:15px;font-weight:700;color:#fff;text-transform:uppercase;letter-spacing:2px;margin-bottom:12px;">Meal Plan</div>

        ${mealSections}

        <div class="day-totals-box">
          <h3>Day Totals vs Targets</h3>
          <div class="day-totals-grid">
            ${['calories', 'protein', 'carbs', 'fat'].map(field => {
              const actual = Math.round(totals[field] * 10) / 10;
              const target = targets[field];
              const diff = Math.round((actual - target) * 10) / 10;
              const diffClass = Math.abs(diff) <= (target * 0.05) ? 'diff-ok' : diff > 0 ? 'diff-over' : 'diff-under';
              const diffText = diff > 0 ? `+${diff}` : `${diff}`;
              const unit = field === 'calories' ? 'kcal' : 'g';
              return `
                <div class="dt-item">
                  <div class="val">${actual}${unit}</div>
                  <div class="lbl">${field.charAt(0).toUpperCase() + field.slice(1)}</div>
                  <div class="diff ${diffClass}">${diffText}${unit} vs target</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="micro-box">
          <h3>Micronutrient Summary</h3>
          <div class="micro-grid">
            <div class="micro-item"><span>Dietary Fibre</span><span>${formatMacro(microTotals.fibre)}g ${microTotals.fibre >= 25 ? '✓' : '(aim 25-38g)'}</span></div>
            <div class="micro-item"><span>Sodium</span><span>${Math.round(microTotals.sodium)}mg ${microTotals.sodium <= 2300 ? '✓' : '⚠ check'}</span></div>
          </div>
          <p style="font-size:10px;color:#4a7a4a;margin-top:10px;">Reference values based on Vietnamese Nutrition Institute guidelines. Individual requirements may vary.</p>
        </div>

        ${notes ? `
          <div class="notes-box">
            <h3>Coach Notes</h3>
            <p>${escapePrintText(notes)}</p>
          </div>
        ` : ''}

        <div class="footer">
          <div>
            <div class="footer-brand">House of Health Well Pro — 85 Tan Cang St</div>
            <div style="margin-top:3px;">📞 0400 074 078 &nbsp;|&nbsp; ✉ Empowerfit77@gmail.com &nbsp;|&nbsp; Instagram: @Empower_FitPT</div>
          </div>
          <div style="text-align:right;">
            <div>Generated ${new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
            <div style="color:#2e7d32;margin-top:2px;">Stronger Mind. Stronger Body. Stronger You.</div>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;

  const win = window.open('', '_blank');
  win.document.write(pdfContent);
  win.document.close();
  setTimeout(() => win.print(), 500);
}

// ============================================================
// INIT
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  // Populate activity dropdown
  const activitySelect = document.getElementById('clientActivity');
  Object.keys(ACTIVITY_MULTIPLIERS).forEach(key => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = key;
    activitySelect.appendChild(opt);
  });

  // Populate goal dropdown
  const goalSelect = document.getElementById('clientGoal');
  Object.keys(GOALS).forEach(key => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = key;
    goalSelect.appendChild(opt);
  });

  // Close suggestions on outside click
  document.addEventListener('click', (e) => {
    MEAL_SLOTS.forEach(slot => {
      const dropdown = document.getElementById(`suggestions_${slot.id}`);
      const input = document.getElementById(`food_input_${slot.id}`);
      if (dropdown && input && !input.contains(e.target) && !dropdown.contains(e.target)) {
        dropdown.style.display = 'none';
      }
    });
  });

  setupDraftSelector();
  loadStateFromCache();
});

// ============================================================
// CACHE (localStorage)
// ============================================================
function draftKey(code) {
  return code ? LEARNER_DRAFT_PREFIX + code : LEGACY_DRAFT_KEY;
}

function saveStateToCache() {
  try {
    localStorage.setItem(draftKey(activeLearnerCode), JSON.stringify(state));
  } catch {
    showDraftStatus('Không thể lưu bản nháp vào trình duyệt.');
    return false;
  }
  try {
    localStorage.setItem('empowerfit_vn_cache', JSON.stringify(VN_FOOD_CACHE));
  } catch {
    // The current draft is already saved.
  }
  return true;
}

function readDraft(code) {
  const draft = createDraft();
  const cached = localStorage.getItem(draftKey(code));
  if (cached === null) return draft;

  const saved = JSON.parse(cached);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('Invalid saved draft');
  }
  Object.assign(draft.client, saved.client);
  MEAL_SLOTS.forEach(({id}) => {
    if (Array.isArray(saved.meals?.[id])) {
      draft.meals[id] = saved.meals[id].map(item => ({
        ...item, cookingMethod: normalizePrepMethod(item.cookingMethod),
      }));
    }
  });
  draft.customCalories = saved.customCalories ?? null;
  draft.coachFactors = saved.coachFactors ?? null;
  draft.calibrationMode = saved.calibrationMode === 'raw' ? 'raw' : 'coach';
  draft.targetFormula = saved.targetFormula === 'normal' ? 'normal' : 'herbalife';
  return draft;
}

function displayDraft() {
  for (const [key, value] of Object.entries(state.client)) {
    const input = document.getElementById('client' + key[0].toUpperCase() + key.slice(1));
    input.value = value ?? '';
  }
  document.getElementById('customCalories').value = state.customCalories ?? '';
  document.querySelector(`input[name="targetFormula"][value="${state.targetFormula}"]`).checked = true;
  document.querySelector(`input[name="calibMode"][value="${state.calibrationMode}"]`).checked = true;

  clearTimeout(vnSearchTimeout);
  closeCoachCalibModal();
  MEAL_SLOTS.forEach(({id}) => {
    document.getElementById(`food_input_${id}`).value = '';
    document.getElementById(`grams_input_${id}`).value = '';
    document.getElementById(`cook_method_${id}`).value = 'fresh';
    hideSuggestions(id);
  });
  setCalibrationMode(state.calibrationMode, false);
  document.getElementById('activeDraftLabel').textContent = activeLearnerCode
    ? 'Đang soạn cho mã ' + activeLearnerCode
    : 'Đang soạn bản nháp chưa gán mã';
  document.getElementById('learnerCode').value = activeLearnerCode;
}

function loadStateFromCache() {
  try {
    Object.assign(VN_FOOD_CACHE, JSON.parse(localStorage.getItem('empowerfit_vn_cache')));
  } catch {
    // A damaged food cache does not prevent loading a learner draft.
  }
  try {
    const code = sessionStorage.getItem(ACTIVE_DRAFT_KEY) || '';
    if (LEARNER_CODE_PATTERN.test(code)) activeLearnerCode = code;
  } catch {
    // Drafts can still be opened by code without session storage.
  }
  try {
    state = readDraft(activeLearnerCode);
  } catch {
    showDraftStatus('Không đọc được bản nháp đã lưu.');
  }
  displayDraft();
}

function showDraftStatus(message) {
  document.getElementById('draftStatus').textContent = message;
}

function setupDraftSelector() {
  const input = document.getElementById('learnerCode');
  document.getElementById('learnerDraftForm').addEventListener('submit', event => {
    event.preventDefault();
    const code = input.value.trim();
    if (!LEARNER_CODE_PATTERN.test(code)) {
      showDraftStatus('Nhập mã gồm 1–64 chữ cái, số, dấu gạch ngang hoặc dấu gạch dưới.');
      return;
    }
    switchDraft(code);
  });
  document.getElementById('openUnassignedDraft').addEventListener('click', () => switchDraft(''));
}

function switchDraft(code) {
  if (code === activeLearnerCode) {
    showDraftStatus('');
    return;
  }

  let nextDraft;
  try {
    nextDraft = readDraft(code);
  } catch {
    showDraftStatus('Không đọc được bản nháp của mã này. Bản nháp hiện tại vẫn đang mở.');
    return;
  }
  updateClientState();
  if (!saveStateToCache()) return;

  activeLearnerCode = code;
  state = nextDraft;
  try {
    sessionStorage.setItem(ACTIVE_DRAFT_KEY, code);
  } catch {
    // The selected draft is still stored by code in local storage.
  }
  displayDraft();
  showDraftStatus('');
}

function clearAppCache() {
  const name = activeLearnerCode ? 'của mã ' + activeLearnerCode : 'chưa gán mã';
  if (!window.confirm('Xóa bản nháp ' + name + '?')) return;
  try {
    localStorage.removeItem(draftKey(activeLearnerCode));
  } catch {
    showDraftStatus('Không thể xóa bản nháp trong trình duyệt.');
    return;
  }
  state = createDraft();
  displayDraft();
  showDraftStatus('Đã xóa bản nháp đang mở.');
}

// Theme toggle
function toggleTheme() {
  const html = document.documentElement;
  const isDark = html.getAttribute('data-theme') === 'dark';
  html.setAttribute('data-theme', isDark ? '' : 'dark');
  document.querySelector('.btn-theme-toggle').textContent = isDark ? '🌙' : '☀️';
  localStorage.setItem('empowerfit_theme', isDark ? 'light' : 'dark');
}
// Restore theme on load
(function() {
  var t = localStorage.getItem('empowerfit_theme');
  if (t === 'dark') { document.documentElement.setAttribute('data-theme', 'dark'); }
})();

// ============================================================
// PRINT DIARY (full meal record)
// ============================================================
function printDiary() {
  if (!state.client.name || !state.targets) { alert('Fill client details first.'); return; }
  const { name, weight, height, age, sex, activity, goal } = state.client;
  const targets = state.targets;
  const mode = state.targetFormula === 'herbalife' ? 'Herbalife Coach' : 'Normal';
  const calibMode = state.calibrationMode === 'coach' ? 'Coach Prep' : 'Raw/Label';
  const date = new Date().toLocaleDateString('vi-VN');

  let mealsHtml = '';
  MEAL_SLOTS.forEach(slot => {
    const items = state.meals[slot.id];
    if (items.length === 0) return;
    const t = getMealTotals(slot.id);
    let rows = items.map(item => {
      const m = calculateFoodMacros(item.food, item.grams, item.cookingMethod);
      const unit = FOOD_DATABASE[item.food]?.unit || VN_FOOD_CACHE[item.food]?.unit || 'g';
      const cook = state.calibrationMode === 'coach' ? ' (' + getPrepLabel(item.cookingMethod) + ')' : '';
      return '<tr><td>' + escapePrintText(item.food) + cook + '</td><td style="text-align:center">' + escapePrintText(item.grams + ' ' + unit) + '</td><td style="text-align:center">' + formatMacro(m.calories) + '</td><td style="text-align:center">' + formatMacro(m.protein) + 'g</td><td style="text-align:center">' + formatMacro(m.carbs) + 'g</td><td style="text-align:center">' + formatMacro(m.fat) + 'g</td></tr>';
    }).join('');
    mealsHtml += '<h3 style="margin:12px 0 4px;color:#2e7d32;">' + slot.label + ' — ' + formatMacro(t.calories) + ' kcal</h3>';
    mealsHtml += '<table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr style="background:#dceadc;"><th style="padding:4px 6px;text-align:left">Food</th><th>Amount</th><th>kcal</th><th>Pro</th><th>Carbs</th><th>Fat</th></tr></thead><tbody>' + rows + '</tbody></table>';
  });

  const totals = getDayTotals();
  const cf = getCoachFactors();
  const factors = 'Nấu vừa Cal×' + cf.moderate.calories + ' Pro×' + cf.moderate.protein + ' | Nấu kỹ Cal×' + cf.intense.calories + ' Pro×' + cf.intense.protein;

  const html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Diary - ' + escapePrintText(name) + '</title><style>body{font-family:Arial,sans-serif;font-size:13px;padding:30px;max-width:800px;margin:auto}h1{color:#2e7d32;font-size:20px}h2{font-size:14px;margin:16px 0 6px;color:#1a2e1a}table{margin-bottom:8px}td,th{padding:4px 6px;border-bottom:1px solid #ccc}@media print{body{-webkit-print-color-adjust:exact}}</style></head><body>' +
    '<h1>🇻🇳 Nutrition Diary — ' + escapePrintText(name) + '</h1>' + printDraftCode() +
    '<p><strong>Date:</strong> ' + date + ' | <strong>Weight:</strong> ' + weight + 'kg | <strong>Height:</strong> ' + height + 'cm | <strong>Age:</strong> ' + age + ' | <strong>Sex:</strong> ' + sex + '</p>' +
    '<p><strong>Activity:</strong> ' + activity + ' | <strong>Goal:</strong> ' + goal + '</p>' +
    '<p><strong>Target Formula:</strong> ' + mode + ' | <strong>Food Mode:</strong> ' + calibMode + ' | <strong>Coach Factors:</strong> ' + factors + '</p>' +
    '<h2>Targets: ' + targets.calories + ' kcal | Pro: ' + targets.protein + 'g | Carbs: ' + targets.carbs + 'g | Fat: ' + targets.fat + 'g</h2>' +
    '<hr>' + mealsHtml +
    '<hr><h2>Day Total: ' + formatMacro(totals.calories) + ' kcal | Pro: ' + formatMacro(totals.protein) + 'g | Carbs: ' + formatMacro(totals.carbs) + 'g | Fat: ' + formatMacro(totals.fat) + 'g</h2>' +
    '<p style="font-size:10px;color:#888;margin-top:20px">Generated by House of Health Well Pro — Nutrition Planner</p></body></html>';

  var win = window.open('', '_blank');
  win.document.write(html);
  win.document.close();
  setTimeout(function() { win.print(); }, 400);
}

// ============================================================
// PRINT CALCULATION LOG (formulae breakdown)
// ============================================================
function printCalcLog() {
  if (!state.client.weight || !state.targets) { alert('Fill client details first.'); return; }
  const { name, weight, height, age, sex, activity, goal } = state.client;
  const bmr = calculateBMR(weight, height, age, sex);
  const tdee = calculateTDEE(bmr, activity);
  const mult = ACTIVITY_MULTIPLIERS[activity];
  const targets = state.targets;
  const mode = state.targetFormula;
  const calibMode = state.calibrationMode;

  let log = '<h1>📐 Calculation Log — ' + escapePrintText(name || 'Client') + '</h1>' + printDraftCode();
  log += '<h2>Step 1: BMR (Mifflin-St Jeor)</h2>';
  if (sex === 'male') {
    log += '<p>BMR = 10 × ' + weight + ' + 6.25 × ' + height + ' - 5 × ' + age + ' + 5 = <strong>' + Math.round(bmr) + ' kcal</strong></p>';
  } else {
    log += '<p>BMR = 10 × ' + weight + ' + 6.25 × ' + height + ' - 5 × ' + age + ' - 161 = <strong>' + Math.round(bmr) + ' kcal</strong></p>';
  }

  log += '<h2>Step 2: TDEE</h2>';
  log += '<p>TDEE = BMR × ' + mult + ' (' + activity + ') = <strong>' + tdee + ' kcal</strong></p>';

  log += '<h2>Step 3: Target Calculation (' + (mode === 'herbalife' ? 'Herbalife Coach' : 'Normal') + ')</h2>';
  if (mode === 'herbalife') {
    var goalMap = {'Fat Loss (Aggressive)':26,'Fat Loss (Moderate)':28,'Maintenance':30,'Recomp':30,'Lean Bulk':34,'Muscle Gain (Moderate)':36,'Athletic Performance':32,'Endurance':30,'Enhanced Athlete':38};
    var kcalKg = goalMap[goal] || 30;
    log += '<p>Calories = ' + weight + ' kg × ' + kcalKg + ' kcal/kg = <strong>' + Math.round(weight * kcalKg) + ' kcal</strong></p>';
    log += '<p>Protein = ' + weight + ' kg × 1.75 g/kg = <strong>' + Math.round(weight * 1.75) + 'g</strong></p>';
    log += '<p>Fat = ' + weight + ' kg × 0.7 g/kg = <strong>' + Math.round(weight * 0.7) + 'g</strong></p>';
  } else {
    var goalAdj = GOALS[goal] ? GOALS[goal].adjustment : 0;
    log += '<p>Calories = TDEE + goal adjustment (' + goalAdj + ') = ' + tdee + ' + ' + goalAdj + ' = <strong>' + (tdee + goalAdj) + ' kcal</strong></p>';
    log += '<p>Protein = ' + weight + ' kg × 2.2 g/kg = <strong>' + Math.round(weight * 2.2) + 'g</strong></p>';
    log += '<p>Fat = ' + weight + ' kg × 0.8 g/kg = <strong>' + Math.round(weight * 0.8) + 'g</strong></p>';
  }
  log += '<p>Carbs = (Target kcal - Protein×4 - Fat×9) ÷ 4 = <strong>' + targets.carbs + 'g</strong></p>';

  if (calibMode === 'coach') {
    log += '<h2>Step 4: Coach Prep Calibration Applied</h2>';
    var cf = getCoachFactors();
    log += '<p>Targets are not coach-adjusted. Food items use prep factors unless they are Herbalife products.</p>';
    log += '<p>Nấu vừa: calories ×' + cf.moderate.calories + ', protein ×' + cf.moderate.protein + '</p>';
    log += '<p>Nấu kỹ: calories ×' + cf.intense.calories + ', protein ×' + cf.intense.protein + '</p>';
  }

  // Per-meal breakdown
  log += '<h2>Meal Breakdown</h2>';
  MEAL_SLOTS.forEach(function(slot) {
    var items = state.meals[slot.id];
    if (items.length === 0) return;
    var t = getMealTotals(slot.id);
    log += '<h3>' + slot.label + ': ' + formatMacro(t.calories) + ' kcal (P:' + formatMacro(t.protein) + 'g C:' + formatMacro(t.carbs) + 'g F:' + formatMacro(t.fat) + 'g)</h3>';
    if (calibMode === 'coach') {
      items.forEach(function(item) {
        if (normalizePrepMethod(item.cookingMethod) !== 'fresh') {
          var food = FOOD_DATABASE[item.food] || VN_FOOD_CACHE[item.food];
          var prep = normalizePrepMethod(item.cookingMethod);
          var factors = getCoachFactors()[prep] || {};
          var note = isHerbalifeFood(item.food, food) ? 'Herbalife product: no adjustment' : 'calories×' + factors.calories + ', protein×' + factors.protein;
          log += '<p style="font-size:11px;color:#555">  → ' + escapePrintText(item.food) + ': ' + getPrepLabel(prep) + ', ' + note + '</p>';
        }
      });
    }
  });

  log += '<p style="margin-top:20px;font-size:10px;color:#888">Calibration mode: ' + calibMode + ' | Target formula: ' + (mode === 'herbalife' ? 'Herbalife Coach' : 'Normal') + '</p>';

  var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Calculation Log</title><style>body{font-family:Arial,sans-serif;font-size:13px;padding:30px;max-width:800px;margin:auto}h1{color:#2e7d32}h2{color:#1b5e20;font-size:14px;margin:16px 0 6px;border-bottom:1px solid #ccc;padding-bottom:4px}h3{font-size:13px;margin:8px 0 2px}p{margin:4px 0}@media print{body{-webkit-print-color-adjust:exact}}</style></head><body>' + log + '</body></html>';

  var win = window.open('', '_blank');
  win.document.write(html);
  win.document.close();
  setTimeout(function() { win.print(); }, 400);
}
