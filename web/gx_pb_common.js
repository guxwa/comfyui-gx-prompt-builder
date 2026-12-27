// ComfyUI Prompt Builder - 共通部品
// 欄(項目リスト)の画面、送り先、ドラッグ、プリセット、リアルタイムプレビュー、試し展開
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

export const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
};

export const DRAG_TYPE = "application/x-gx-prompt-builder"; // サイドバーからのドラッグ
export const NODE_TYPES = ["GxPromptSection", "GxPromptBuilder"];

const CSS = `
.pbs-wrap{display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--fg-color,#ddd);box-sizing:border-box;padding:2px;overflow:hidden}
.pbs-scroll{flex:1 1 auto;overflow:auto;display:flex;flex-direction:column;gap:6px;min-height:0}
.pbs{display:flex;flex-direction:column;gap:3px;padding:4px;border-radius:6px;border:2px solid rgba(127,127,127,.25)}
.pbs.neg{border-color:rgba(220,110,110,.45)}
.pbs.target{border-color:#4caf50}
.pbs-head{display:flex;gap:3px;align-items:center}
.pbs-name{flex:1;font-weight:bold;outline:none;padding:0 3px;border-radius:3px;min-width:30px}
.pbs-name:focus{background:rgba(127,127,127,.2)}
.pbs.neg .pbs-name{color:#e8a0a0}
.pbs-badge{opacity:.65;font-size:11px}
.pbs.target .pbs-badge{opacity:1;color:#4caf50;font-weight:bold}
.pbs-btn{cursor:pointer;border:1px solid var(--border-color,#555);background:var(--comfy-input-bg,#2a2a2a);color:inherit;border-radius:4px;padding:1px 5px;font-size:11px;white-space:nowrap}
.pbs-btn:hover{filter:brightness(1.3)}
.pbs-list{min-height:26px;max-height:220px;overflow:auto;border:1px dashed rgba(127,127,127,.3);border-radius:4px;padding:2px}
.pbs-list.drop{background:rgba(76,175,80,.18)}
.pbs-item{display:flex;gap:4px;align-items:flex-start;padding:2px;border-bottom:1px solid rgba(127,127,127,.15)}
.pbs-item.off .pbs-text{opacity:.35;text-decoration:line-through}
.pbs-item.drag-over{border-top:2px solid #4caf50}
.pbs-grip{cursor:grab;opacity:.5;padding:0 2px;user-select:none}
.pbs-text{flex:1;outline:none;word-break:break-word;min-height:16px;padding:1px 3px;border-radius:3px}
.pbs-text:focus{background:rgba(127,127,127,.18)}
.pbs-text.ref{color:#c4a7ff}
.pbs-del{cursor:pointer;opacity:.5}.pbs-del:hover{opacity:1;color:#f88}
.pbs-star{cursor:pointer;opacity:.5}.pbs-star:hover{opacity:1;color:#fc6}
.pbs-empty{opacity:.45;padding:4px;text-align:center}
.pbs-foot{display:flex;gap:4px;flex-wrap:wrap;align-items:center;padding:4px 6px;border:1px solid rgba(127,127,127,.35);border-radius:6px;flex:none}
.pbs-foot .lbl{opacity:.7}
.pbs-prev{border-top:1px solid rgba(127,127,127,.35);padding-top:4px;display:flex;flex-direction:column;gap:3px;max-height:150px;flex:none;overflow:auto}
.pbs-prev .lbl{font-weight:bold;opacity:.75}
.pbs-prev .pos{word-break:break-word}
.pbs-prev .neg{word-break:break-word;color:#e8a0a0}
.pbs-prev .ref{color:#c4a7ff}
.pbs-prev .up{opacity:.5}
.pbs-samples{background:rgba(127,127,127,.12);border-radius:4px;padding:4px}
.pbs-samples div{padding:2px 0;border-bottom:1px dotted rgba(127,127,127,.3);word-break:break-word}
.pbs-samples .head{display:flex;gap:4px;align-items:center;position:sticky;top:0}.pbs-samples .head span{flex:1;opacity:.6}
.pbs-pop{position:fixed;z-index:10000;background:var(--comfy-menu-bg,#222);border:1px solid var(--border-color,#555);border-radius:6px;padding:6px;max-height:320px;overflow:auto;min-width:240px;font-size:12px;color:var(--fg-color,#ddd);box-shadow:0 4px 16px rgba(0,0,0,.5)}
.pbs-pop .row{display:flex;gap:4px;align-items:center;padding:3px 0;border-bottom:1px solid rgba(127,127,127,.2)}
.pbs-pop .row span{flex:1}
.pbs-pop .note{max-width:340px;padding:4px 0;opacity:.7;word-break:break-word;max-height:80px;overflow:auto}
.pbs-pop .pick{cursor:pointer;padding:6px;margin-top:4px;border-radius:4px;border:1px solid var(--border-color,#555);max-width:340px}
.pbs-pop .pick:hover{background:rgba(127,127,127,.2)}
.pbs-pop .pick div{opacity:.7;font-size:11px;margin-top:2px}
.pbs-pop label{width:32px;flex:none}
.pbs-input{flex:1;min-width:170px;padding:3px 6px;border-radius:4px;border:1px solid var(--border-color,#555);background:var(--comfy-input-bg,#222);color:inherit;font-size:12px}
`;
if (!document.getElementById("pbs-style")) document.head.append(h("style", { id: "pbs-style" }, CSS));

export const clean = (t) => (t || "").trim().replace(/^,+|,+$/g, "").trim();
export const joinParts = (parts) => parts.map(clean).filter(Boolean).join(", ");
export const itemsText = (items) => joinParts((items || []).filter((x) => x.on !== false).map((x) => x.text));

const PB = (window.GxPromptBuilder = window.GxPromptBuilder || {});

// ---------- 確認・入力・お知らせ（ComfyUI標準のもの。無い版ではブラウザ標準で代用） ----------
// type："overwrite"=上書きボタン / "delete"=削除ボタン
export async function askConfirm(title, message, type, items) {
  const d = app.extensionManager?.dialog;
  if (!d?.confirm) return confirm([message, ...(items || [])].join("\n"));
  return (await d.confirm({ title, message, type, itemList: items })) === true;
}
export async function askText(title, message, value) {
  const d = app.extensionManager?.dialog;
  return d?.prompt ? d.prompt({ title, message, defaultValue: value }) : prompt(message, value);
}
// severity："success" / "warn" / "error"
export function notify(msg, severity = "success") {
  const t = app.extensionManager?.toast;
  if (t?.add) t.add({ severity, summary: "gx Prompt Builder", detail: msg, life: severity === "error" ? 8000 : 3000 });
  else alert(msg);
}
Object.assign(PB, { askConfirm, notify });

// ---------- 送り先 ----------
PB.target = null;
PB.setTarget = (t) => {
  // すでに送り先になっている欄なら何もしない（画面を作り直すと、クリックが効かなくなるため）
  if (t && PB.target?.el === t.el) return;
  if (PB.target?.el) PB.target.el.classList.remove("target");
  PB.target = t;
  if (t?.el) t.el.classList.add("target");
  PB.refreshAll?.();
};
PB.addToTarget = (text) => {
  if (!PB.target || !app.graph.getNodeById(PB.target.node.id) || !PB.target.el.isConnected) return false;
  PB.target.add(text);
  return true;
};

// ---------- 完成文の呼び出し ----------
// 送り先の欄があるまとめノードに入れる。なければ、1つだけ置いてあるまとめノードに入れる
// 戻り値："ok"=入れた / "cancel"=やめた / "none"=ノードがない / "many"=複数あって決められない
PB.loadPrompt = async (sections, meta) => {
  const t = PB.target;
  let node = t?.node?._pbLoad && t.el.isConnected && app.graph.getNodeById(t.node.id) === t.node ? t.node : null;
  if (!node) {
    const all = (app.graph?._nodes || []).filter((n) => n._pbLoad);
    if (all.length !== 1) return all.length ? "many" : "none";
    node = all[0];
  }
  return (await node._pbLoad(sections, meta)) ? "ok" : "cancel";
};

// ---------- 変更の通知(リアルタイムプレビュー用) ----------
PB.refreshAll = () => {
  for (const n of app.graph?._nodes || []) if (NODE_TYPES.includes(n.type)) n._pbRefresh?.();
};
export const notifyChanged = (node) => {
  node.setDirtyCanvas?.(true, true);
  clearTimeout(PB._tm);
  PB._tm = setTimeout(PB.refreshAll, 50);
};

// 上流(前につないだノード)の出力を、画面上で計算する
export function upstreamText(node, inputName, depth = 0) {
  if (depth > 30) return null;
  const inp = node.inputs?.find((i) => i.name === inputName);
  if (!inp || inp.link == null) return "";
  const link = app.graph.links?.[inp.link] ?? app.graph.links?.get?.(inp.link);
  if (!link) return "";
  const src = app.graph.getNodeById(link.origin_id);
  if (!src) return "";
  if (src._pbOutput) return src._pbOutput(link.origin_slot, depth + 1);
  // ほかのノード:文字の入力欄があれば、その値を使う
  const w = src.widgets?.find((w) => typeof w.value === "string" && ["value", "text", "string"].includes(w.name));
  return w ? w.value : null; // null = 計算できない
}

// 文の中のワイルドカード・ネガティブを色分け
export function rich(text) {
  const span = h("span");
  const re = /(<!.*?!>)|(__[^\s]+?__)|(\{[^{}]*\})/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) span.append(text.slice(last, m.index));
    span.append(h("span", { class: m[1] ? "neg" : "ref" }, m[0]));
    last = re.lastIndex;
  }
  span.append(text.slice(last));
  return span;
}

// ---------- ノードの大きさに合わせる(中身が多いときはスクロール) ----------
export function fitToNode(node, wrap, offset) {
  let last = -1;
  const fit = () => {
    const hgt = Math.max(160, Math.round((node.size?.[1] || 400) - offset));
    if (hgt !== last) { last = hgt; wrap.style.height = hgt + "px"; wrap.style.maxHeight = hgt + "px"; }
  };
  const onResize = node.onResize;
  node.onResize = function () { onResize?.apply(this, arguments); fit(); };
  // 新しいノード表示でも追いつくよう、ときどき大きさを確かめる
  const tm = setInterval(() => { if (!app.graph?.getNodeById(node.id)) clearInterval(tm); else fit(); }, 400);
  fit();
}

// ---------- 中身に合わせた高さ(最大 max まで。超えたら欄の部分だけスクロール) ----------
export function autoFit(node, wrap, scroll, max) {
  let cur = 0;
  const apply = () => {
    const gap = 6, pad = 4;
    let need = pad;
    // 欄の部分は引き伸ばされていることがあるので、中の要素の高さを足して測る
    const inner = () => { let t = 0; for (const k of scroll.children) t += k.offsetHeight + gap; return t; };
    for (const c of wrap.children) need += (c === scroll ? inner() : c.offsetHeight) + gap;
    const hgt = Math.min(max, Math.max(120, Math.ceil(need)));
    if (Math.abs(hgt - cur) < 2) return;
    cur = hgt;
    // Nodes 2.0は子要素を伸ばそうとするので、高さを固定する
    Object.assign(wrap.style, { height: hgt + "px", flex: `0 0 ${hgt}px`, minHeight: "0", maxHeight: hgt + "px" });
    // ノードの枠も合わせる(縮める・伸ばす)
    try {
      const minSize = node.computeSize?.();
      if (minSize && node.size) node.setSize([node.size[0], minSize[1]]);
    } catch { }
    node.setDirtyCanvas?.(true, true);
  };
  const schedule = () => requestAnimationFrame(() => requestAnimationFrame(apply));
  return { schedule, height: () => cur || max };
}

// ---------- 試し展開 ----------
export async function expandSamples(text, n = 3) {
  const r = await api.fetchApi("/gx_prompt_builder/expand", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, n }) });
  return (await r.json()).samples || [];
}
// <! !> をネガティブ側へ移した形にする
export function splitNeg(text) {
  const negs = [];
  const pos = text.replace(/<!(.*?)!>/g, (_, x) => { negs.push(x); return ""; });
  return { pos: joinParts(pos.split(/,\s*,/)), neg: joinParts(negs) };
}

// ---------- プリセット ----------
async function presetList() { return (await (await api.fetchApi("/gx_prompt_builder/presets")).json()).presets || []; }
async function presetGet(name) { return (await (await api.fetchApi(`/gx_prompt_builder/preset?name=${encodeURIComponent(name)}`)).json()).items || []; }
async function presetSave(name, items) { await api.fetchApi("/gx_prompt_builder/preset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, items }) }); }
async function presetDelete(name) { await api.fetchApi("/gx_prompt_builder/preset_delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }); }

function closePops() { document.querySelectorAll(".pbs-pop").forEach((p) => p.remove()); }
document.addEventListener("pointerdown", (e) => { // 確認ダイアログを押したときは、入力途中の小窓を閉じない
  if (!e.target.closest?.(".pbs-pop, [role=dialog], [role=alertdialog], .p-dialog-mask") && !PB._asking) closePops(); }, true);
// 小窓が確認ダイアログの上に重ならないよう、確認中は隠す
async function askOverPop(pop, ...args) {
  PB._asking = true; pop.style.visibility = "hidden";
  try { return await askConfirm(...args); } finally { PB._asking = false; pop.style.visibility = ""; }
}

// 同じ名前があるときは、上書きしてよいか確認してから保存する
async function savePreset(name, items) {
  try {
    if ((await presetList()).some((p) => p.name === name) &&
      !(await askConfirm("プリセットの上書き", "同じ名前のプリセットがあります。上書きしますか？（前の内容は残りません）", "overwrite", [name]))) return;
    await presetSave(name, items); notify(`保存しました：${name}`);
  } catch (e) { notify(`保存できませんでした：${e.message}`, "error"); }
}

async function openPresetMenu(anchor, onLoad) {
  closePops();
  const pop = h("div", { class: "pbs-pop" }, "読み込み中…");
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(r.left, innerWidth - 260) + "px"; pop.style.top = (r.bottom + 4) + "px";
  document.body.append(pop);
  const list = await presetList();
  pop.innerHTML = "";
  if (!list.length) { pop.append(h("div", {}, "保存されたプリセットはありません")); return; }
  for (const p of list) {
    pop.append(h("div", { class: "row" }, h("span", { title: p.preview }, `${p.name}（${p.count}）`),
      h("button", { class: "pbs-btn", onclick: async () => { onLoad(await presetGet(p.name), "replace"); closePops(); } }, "置き換え"),
      h("button", { class: "pbs-btn", onclick: async () => { onLoad(await presetGet(p.name), "append"); closePops(); } }, "追加"),
      h("button", { class: "pbs-btn", title: "このプリセットを削除", onclick: async () => { if (await askOverPop(pop, "プリセットの削除", "このプリセットを削除しますか？（元に戻せません）", "delete", [p.name])) { await presetDelete(p.name); openPresetMenu(anchor, onLoad); } } }, "✕")));
  }
}

// ---------- 名前と分類を付けて保存する小窓（完成文・タグ・ワイルドカード共通） ----------
const postJSON = async (url, body) => (await api.fetchApi(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
const KIND_LABEL = { prompt: "完成文", tag: "タグ", wildcard: "ワイルドカード" };

function placePop(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  document.body.append(pop);
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
  pop.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - pop.offsetHeight - 8)) + "px";
}

// o: {kind, value, name, category, example, note, onSaved}
async function openSaveForm(anchor, o) {
  closePops();
  const label = KIND_LABEL[o.kind];
  const field = (value, placeholder) => h("input", { class: "pbs-input", value: value || "", placeholder });
  const name = field(o.name, `例：${o.example}`), cat = field(o.category, "空欄なら「未分類」");
  const sel = h("select", { class: "pbs-btn", title: "今ある分類から選ぶ" }, h("option", { value: "" }, "今ある分類…"));
  sel.addEventListener("change", () => { if (sel.value) cat.value = sel.value; sel.value = ""; });
  const save = h("button", { class: "pbs-btn" }, "保存");
  const pop = h("div", { class: "pbs-pop" },
    h("div", { class: "row" }, h("b", {}, `${label}として保存`)),
    o.note ? h("div", { class: "note" }, o.note) : null,
    h("div", { class: "row" }, h("label", {}, "名前"), name),
    h("div", { class: "row" }, h("label", {}, "分類"), cat, sel),
    h("div", { class: "row", style: "justify-content:flex-end" }, h("button", { class: "pbs-btn", onclick: closePops }, "やめる"), save));
  const run = async () => {
    if (save.disabled) return; // 二重に保存しない
    const body = { kind: o.kind, name: name.value.trim(), category: cat.value.trim(), value: o.value };
    if (!body.name) { notify("名前を入力してください", "warn"); name.focus(); return; }
    save.disabled = true;
    try {
      let res = await postJSON("/gx_prompt_builder/own_save", body);
      if (res.exists) {
        if (!(await askOverPop(pop, `${label}の上書き`, `同じ名前の${label}があります。上書きしますか？（前の内容は残りません）`, "overwrite", [`${res.category} / ${res.name}`]))) return;
        res = await postJSON("/gx_prompt_builder/own_save", { ...body, overwrite: true });
      }
      if (!res.ok) { notify(`保存できませんでした：${res.error || "原因不明"}`, "error"); return; }
      closePops(); o.onSaved?.(res); notify(`${label}を保存しました：${res.ref || res.name}`);
      // 新しいファイルは、LoRA Managerで有効にするまで展開されない
      if (o.kind === "wildcard" && res.created) notify("最初の1回だけ、LoRA Managerのワイルドカード一覧を更新し、gx-wildcards を有効にしてください", "warn");
      PB.promptsChanged?.();
    } catch (e) { notify(`保存できませんでした：${e.message}`, "error"); } finally { save.disabled = false; }
  };
  save.addEventListener("click", run);
  // 入力中の文字で、ComfyUIのショートカットが動かないようにする（日本語変換中のEnterでは保存しない）
  pop.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") closePops();
    if (e.key === "Enter" && !e.isComposing && (e.target === name || e.target === cat)) run();
  });
  placePop(pop, anchor);
  name.focus(); name.select();
  const list = await (await api.fetchApi(`/gx_prompt_builder/own_categories?kind=${o.kind}`)).json();
  for (const c of list.categories || []) sel.append(h("option", { value: c }, c));
}

// meta: 前に呼び出した・保存した {name, category}（同じ名前で更新しやすいよう、最初から入れておく）
export function openSavePrompt(anchor, sections, meta, onSaved) {
  if (!sections.some((s) => s.items.some((i) => i.text.trim()))) { notify("保存する中身がありません", "warn"); return; }
  openSaveForm(anchor, { kind: "prompt", value: sections, name: meta?.name, category: meta?.category, example: "窓辺の男性", onSaved: (r) => onSaved({ name: r.name, category: r.category }) });
}

const lastCat = {}; // 種類ごとに、最後に使った分類を覚えておく（続けて保存しやすいように）
function openSaveTag(anchor, text) {
  if (!text.trim()) { notify("この行は空です", "warn"); return; }
  openSaveForm(anchor, { kind: "tag", value: text, category: lastCat.tag, example: "青い光", note: text, onSaved: (r) => { lastCat.tag = r.category; } });
}

// 欄の「保存」：プリセットかワイルドカードかを選ぶ
function openSaveMenu(anchor, sec) {
  closePops();
  const lines = sec.items.filter((x) => x.on !== false && x.text.trim()).map((x) => x.text);
  const choice = (title, desc, run) => h("div", { class: "pick", onclick: run }, h("b", {}, title), h("div", {}, desc));
  placePop(h("div", { class: "pbs-pop" }, h("div", { class: "row" }, h("b", {}, `「${sec.name || "欄"}」の保存方法`)),
    choice("プリセット", "欄の中身をまとめて保存し、同じ組み合わせを使い回す", async () => {
      closePops();
      const n = await askText("プリセットとして保存", "プリセットの名前", sec.name || "");
      if (n && n.trim()) await savePreset(n.trim(), sec.items);
    }),
    choice("ワイルドカード", `オンの${lines.length}行を候補にして、どれか1行をランダムで使う`, () => {
      if (!lines.length) { closePops(); notify("オンの行がありません", "warn"); return; }
      openSaveForm(anchor, { kind: "wildcard", value: lines, name: sec.name, category: lastCat.wildcard, example: "照明", note: `オンの${lines.length}行が候補になります。空白は _ に変わります`, onSaved: (r) => { lastCat.wildcard = r.category; } });
    })), anchor);
}

// ---------- 欄(1つ分)の画面 ----------
// sec: {name, items:[{text,on}], neg:boolean}
export function sectionBox(node, sec, opts = {}) {
  const box = h("div", { class: "pbs" + (sec.neg ? " neg" : "") });
  const name = h("div", { class: "pbs-name", contenteditable: opts.fixedName ? "false" : "true", spellcheck: "false", title: "クリックして名前を変更" }, sec.name || "");
  name.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); name.blur(); } e.stopPropagation(); });
  name.addEventListener("blur", () => { const v = name.textContent.trim(); if (v !== sec.name) { sec.name = v; notifyChanged(node); } });
  const badge = h("span", { class: "pbs-badge" });
  const list = h("div", { class: "pbs-list" });
  const changed = () => { render(); notifyChanged(node); };
  const add = (t, at) => { const it = { text: t, on: true }; if (at == null) sec.items.push(it); else sec.items.splice(at, 0, it); changed(); };
  const makeTarget = () => PB.setTarget({ node, el: box, sec, add: (t) => add(t) });

  let dragFrom = -1;
  let lastSig = null; // 前回作ったときの中身（変わっていなければ作り直さない）
  function render() {
    const isT = PB.target?.sec === sec;
    badge.textContent = isT ? `★送り先 ${sec.items.length}件` : `${sec.items.length}件`;
    // 中身が同じなら一覧は作り直さない
    // （作り直すと、押した✕や入力中の文字欄が消えて、クリックや入力が効かなくなるため）
    const sig = JSON.stringify(sec.items);
    if (sig === lastSig) return;
    lastSig = sig;
    list.innerHTML = "";
    if (!sec.items.length) list.append(h("div", { class: "pbs-empty" }, "クリックで送り先にして＋、またはここへドラッグ"));
    sec.items.forEach((it, i) => {
      const txt = h("div", { class: "pbs-text" + (/__\S+?__/.test(it.text) ? " ref" : ""), contenteditable: "true", spellcheck: "false" }, it.text);
      txt.addEventListener("blur", () => { const v = txt.textContent.trim(); if (v !== it.text) { it.text = v; changed(); } });
      txt.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); txt.blur(); } e.stopPropagation(); });
      const cb = h("input", { type: "checkbox", title: "オン／オフ" }); cb.checked = it.on !== false;
      cb.addEventListener("change", () => { it.on = cb.checked; changed(); });
      const row = h("div", { class: "pbs-item" + (it.on === false ? " off" : ""), draggable: "true" },
        h("span", { class: "pbs-grip", title: "ドラッグで並べ替え" }, "⋮⋮"), cb, txt,
        h("span", { class: "pbs-star", title: "この行をタグとして保存", onclick: (e) => { e.stopPropagation(); openSaveTag(e.currentTarget, it.text); } }, "☆"),
        h("span", { class: "pbs-del", title: "削除", onclick: (e) => { e.stopPropagation(); sec.items.splice(i, 1); changed(); } }, "✕"));
      row.addEventListener("dragstart", (e) => { dragFrom = i; e.dataTransfer.setData("text/x-pbs-move", String(i)); e.dataTransfer.effectAllowed = "move"; e.stopPropagation(); });
      row.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); row.classList.add("drag-over"); });
      row.addEventListener("dragleave", () => row.classList.remove("drag-over"));
      row.addEventListener("drop", (e) => {
        e.preventDefault(); e.stopPropagation(); row.classList.remove("drag-over"); list.classList.remove("drop");
        const ext = e.dataTransfer.getData(DRAG_TYPE);
        if (ext) { add(JSON.parse(ext).text, i); return; }
        if (dragFrom < 0 || dragFrom === i) return;
        const [m] = sec.items.splice(dragFrom, 1); sec.items.splice(i, 0, m); dragFrom = -1; changed();
      });
      list.append(row);
    });
  }
  // サイドバーからのドラッグ(リストの空いている所に落とすと末尾に追加)
  list.addEventListener("dragover", (e) => { e.preventDefault(); list.classList.add("drop"); });
  list.addEventListener("dragleave", () => list.classList.remove("drop"));
  list.addEventListener("drop", (e) => {
    e.preventDefault(); list.classList.remove("drop");
    const ext = e.dataTransfer.getData(DRAG_TYPE);
    if (ext) add(JSON.parse(ext).text);
  });

  const presetBtn = h("button", { class: "pbs-btn", title: "プリセットを呼び出す", onclick: (e) => { e.stopPropagation(); openPresetMenu(presetBtn, (items, mode) => { const copy = items.map((x) => ({ text: x.text, on: x.on !== false })); if (mode === "replace") sec.items.splice(0, sec.items.length, ...copy); else sec.items.push(...copy); changed(); }); } }, "呼出");
  const head = h("div", { class: "pbs-head" }, name, badge,
    h("button", { class: "pbs-btn", title: "自分で書いた文を追加", onclick: (e) => { e.stopPropagation(); add(""); setTimeout(() => list.querySelector(".pbs-item:last-child .pbs-text")?.focus(), 0); } }, "＋行"),
    h("button", { class: "pbs-btn", title: "全部オン／全部オフ", onclick: (e) => { e.stopPropagation(); const allOn = sec.items.every((x) => x.on !== false); sec.items.forEach((x) => (x.on = !allOn)); changed(); } }, "オン/オフ"),
    h("button", { class: "pbs-btn", title: "この欄を、プリセットかワイルドカードとして保存", onclick: (e) => { e.stopPropagation(); openSaveMenu(e.currentTarget, sec); } }, "保存"),
    presetBtn,
    ...(opts.extraButtons || []));
  if (opts.hideName) name.style.display = "none", badge.style.flex = "1";
  box.append(head, list);
  box.addEventListener("pointerdown", makeTarget);
  render();
  box._render = render;
  box._makeTarget = makeTarget;
  return box;
}

// ---------- プレビュー欄 ----------
// getParts() -> {upPos, ownPos, upNeg, ownNeg, hasNeg}
export function previewBox(node, getParts) {
  const prev = h("div", { class: "pbs-prev" });
  const samples = h("div", { class: "pbs-samples", style: "display:none" });
  const line = (lbl, up, own, cls) => {
    const d = h("div", { class: cls }, h("span", { class: "lbl" }, lbl + "："));
    if (up === null) d.append(h("span", { class: "up" }, "（前の入力）, "));
    else if (up) { const u = h("span", { class: "up" }); u.append(rich(up)); d.append(u, h("span", { class: "up" }, own ? ", " : "")); }
    d.append(rich(own || ""));
    if (!up && !own) d.append(h("span", { class: "up" }, "（なし）"));
    return d;
  };
  const refresh = () => {
    const p = getParts();
    prev.innerHTML = "";
    const allText = [p.upPos || "", p.ownPos || "", p.upNeg || "", p.ownNeg || ""].join(" ");
    const hasWild = /__\S+?__|\{[^{}]*\}/.test(allText);
    if (!hasWild) samples.style.display = "none";
    prev.append(h("div", { style: "display:flex;gap:4px;align-items:center" }, h("span", { style: "flex:1;opacity:.6" }, "完成形（リアルタイム）"),
      !hasWild ? null : h("button", { class: "pbs-btn", title: "ワイルドカードを展開した例を表示（毎回変わります）", onclick: async (e) => {
        e.stopPropagation();
        const pos = joinParts([p.upPos || "", p.ownPos]); const neg = joinParts([p.upNeg || "", p.ownNeg || ""]);
        samples.style.display = "block"; samples.innerHTML = "…";
        const ss = await expandSamples(pos, 3);
        samples.innerHTML = ""; samples.append(h("div", { class: "head" }, h("span", {}, "ワイルドカード展開の例（<! !> の中身はネガへ移した形）"),
          h("button", { class: "pbs-btn", title: "展開の例を閉じる", onclick: (ev) => { ev.stopPropagation(); samples.style.display = "none"; } }, "✕ 閉じる")));
        for (const s of ss) { const sp = splitNeg(s); const d = h("div"); d.append(rich(sp.pos)); if (sp.neg || neg) { d.append(h("br")); const n = h("span", { class: "neg" }, "ネガ：" + joinParts([neg, sp.neg])); d.append(n); } samples.append(d); }
      } }, "🎲 ワイルドカード展開")));
    prev.append(line("ポジ", p.upPos, p.ownPos, "pos"));
    if (p.hasNeg) prev.append(line("ネガ", p.upNeg, p.ownNeg, "neg"));
    prev.append(samples);
  };
  return { el: prev, refresh };
}
