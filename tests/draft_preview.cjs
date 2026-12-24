// Exercise the controller without fetch or a writable storage API.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
class Element {
  constructor() {
    this.children = [];
    this.classList = {remove() {}, toggle() {}, add() {}};
    this.value = this.textContent = "";
  }
  append(...children) { this.children.push(...children); }
  replaceChildren() { this.children = []; this.textContent = this.value = ""; }
  add(option) { this.append(option); }
  get selectedOptions() { return this.children.filter(child => child.value === this.value); }
  setAttribute(name, value) { this[name] = value; }
  focus() {}
}
const elements = new Map();
for (const [, id] of fs.readFileSync("profile.html", "utf8").matchAll(/ id="([^"]+)"/g)) {
  elements.set("#" + id, new Element());
}
const $ = key => elements.get(key);
$("#draftResult").parentElement = new Element();
const data = new Map([["empowerfit_active_draft", "ignored"], ["empowerfit_draft:!", "invalid"]]);
const reads = [];
const localStorage = {
  get length() { return data.size; },
  key: i => [...data.keys()][i],
  getItem(key) { reads.push(key); return data.get(key) ?? null; }
};
const context = vm.createContext({
  localStorage, crypto:require("node:crypto").webcrypto, TextEncoder,
  document:{createElement:() => new Element()},
  Option:class { constructor(text, value) { Object.assign(this, {text, value}); } }
});
for (const file of ["foods", "draft-import", "draft-preview"]) {
  vm.runInContext(fs.readFileSync("js/" + file + ".js", "utf8"), context);
}
const ui = context.createDraftPreview($, {lunch:"Trưa"});
const saved = Object.freeze({name:"A", age:29, notes:"Giữ lại"});
ui.attach(saved, "account-A");
assert.equal(reads.length, 0);
$("#openDraft").onclick();
assert.match($("#draftMessage").textContent, /Chưa có/);
$("#cancelDraft").onclick();
const draft = {client:{name:"Test", notes:"", age:30, weight:68}, meals:{
  lunch:[{food:"<b>Test</b>", grams:20, unit:"g"}]
}};
data.set("empowerfit_draft:TEST30", JSON.stringify(draft));
data.set("empowerfit_state", JSON.stringify({client:{name:""}, meals:{}}));
data.set("empowerfit_draft:bad", "{");
$("#openDraft").onclick();
const code = $("#draftCode"), confirm = $("#confirmTarget"), preview = $("#previewDraft");
assert.equal(code.children.length, 4);
function choose(id) {
  code.value = id;
  code.onchange();
  assert.equal(preview.disabled, true);
  assert.equal($("#draftReview").hidden, true);
  confirm.checked = true;
  confirm.onchange();
  preview.onclick();
}
assert.equal(reads.length, 0);
choose("TEST30");
assert.deepEqual(reads, ["empowerfit_draft:TEST30"]);
assert.match($("#draftMessage").textContent, /TEST30.*account-A/);
assert.equal($("#draftReview").hidden, false);
const result = () => $("#draftResult").children.filter((_, i) => i % 2).map(el => el.textContent);
assert.deepEqual(result(), ["A", "29", "—", "—", "68", "—", "—", "Giữ lại"]);
const name = $("#draftFields").children[0].children[1].children[1].children[0];
name.checked = true;
name.onchange();
assert.equal(result()[0], "Test");
assert.equal(saved.name, "A");
assert.match($("#draftMeals").children[0].children[1].textContent, /<b>Test<\/b> · 20 g/);
choose("bad");
assert.match($("#draftMessage").textContent, /JSON hỏng/);
assert.equal($("#draftMeals").children.length, 0);
choose("@legacy");
assert.equal(result()[0], "A");
$("#cancelDraft").onclick();
assert.equal(code.children.length, 0);
assert.equal($("#draftResult").children.length, 0);
$("#openDraft").onclick();
choose("TEST30");
ui.reset();
assert.equal($("#draftPanel").hidden, true);
assert.equal($("#draftTarget").textContent, "");
ui.attach(null, "account-B");
$("#openDraft").onclick();
assert.equal($("#draftTarget").textContent, "account-B");
assert.equal($("#draftReview").hidden, true);
assert.equal(confirm.checked, false);
assert.equal(code.value, "");
choose("TEST30");
assert.equal(result()[0], "Test");
assert.equal(result()[7], "—");
assert.equal(data.get("empowerfit_draft:TEST30"), JSON.stringify(draft));
