// A browser-like JS scope without network, document or writable storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({crypto: require('node:crypto').webcrypto, TextEncoder});
for (const file of ['js/foods.js', 'js/draft-import.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, {filename: file});
}
const read = vm.runInContext('EmpowerFitDrafts.read', context);
const slots = ['breakfast', 'snack1', 'lunch', 'snack2', 'dinner', 'snack3'];
const fish = {food:'Salmon Fillet (Raw)', grams:125, cookingMethod:'grilled'};
const draft = {
  client:{name:'  Demo  ', age:'30', height:'183', weight:68, sex:'male', notes:' ', user_id:'ignore'},
  meals:Object.fromEntries(slots.map(k => [k, [fish]])),
  targetFormula:'normal', calibrationMode:'raw', customCalories:2600,
  coachFactors:{moderate:{calories:1.4,protein:0.7}, intense:{calories:2,protein:0}},
};
draft.meals.breakfast.push({food:'Món thử', grams:1.5, cookingMethod:'boiled'});
const raw = JSON.stringify(draft);
const data = Object.freeze({
  'empowerfit_draft:TEST30':raw,
  empowerfit_state:JSON.stringify({client:{name:'Legacy'}, meals:{lunch:[fish]}}),
  empowerfit_vn_cache:JSON.stringify({'Món thử':{unit:'serving'}}),
});
const storage = Object.freeze({getItem:key => data[key] ?? null});
const result = read('TEST30', storage);
const {profile, plan, mealCounts} = result;
assert.equal(profile.name, 'Demo');
assert.equal(profile.age, 30);
assert.ok(!('user_id' in profile || 'notes' in profile));
assert.deepEqual(Object.keys(mealCounts), slots);
assert.equal(plan.items.map(x => x.meal).join(), ['breakfast', ...slots].join());
assert.equal(plan.items.map(x => x.position).join(), '0,1,0,0,0,0,0');
assert.equal(plan.items[0].quantity,125);
assert.equal(plan.items[0].unit,'g');
assert.equal(plan.items[0].cooking_method,'intense');
assert.equal(plan.items[1].unit,'serving');
assert.equal(plan.items[1].quantity,1.5);
assert.equal(plan.items[1].cooking_method,'moderate');
assert.equal(plan.calibration_mode,'raw');
assert.equal(plan.target_formula,'normal');
assert.equal(plan.custom_calories,2600);
assert.equal(plan.moderate_calorie_factor,1.4);
assert.equal(plan.moderate_protein_factor,0.7);
assert.equal(plan.intense_calorie_factor,2);
assert.equal(plan.intense_protein_factor,0);
const legacy = read('', storage);
assert.equal(legacy.profile.name,'Legacy');
assert.equal(legacy.plan.target_formula,'herbalife');
assert.equal(legacy.mealCounts.dinner,0);
assert.equal(legacy.plan.items.length,1);
assert.throws(() => read('missing',storage), /Không tìm thấy/);
assert.throws(() => read('../',storage), /Mã học viên/);
assert.throws(() => read('',{getItem:()=>'{'}), /JSON hỏng/);
function preview(changes) {
  return read('', {getItem:key => key === 'empowerfit_state' ? JSON.stringify({...draft,...changes}) : storage.getItem(key)});
}
assert.equal(preview({meals:{}}).plan,null);
assert.throws(() => preview({coachFactors:{}}), /hệ số/);
assert.throws(() => preview({meals:{lunch:Array(101).fill(fish)}}), /100 món/);
assert.throws(() => preview({meals:{lunch:[{...fish, grams:0}]}}), /không hợp lệ/);
assert.throws(() => preview({meals:{lunch:[{food:'Olive Oil (Extra Virgin)', grams:10}]}}), /ml/);
assert.throws(() => preview({meals:{lunch:[{food:'unknown', grams:10}]}}), /thiếu đơn vị/);
assert.equal(storage.getItem('empowerfit_draft:TEST30'),raw);
process.stdout.write(JSON.stringify([result,legacy]));
