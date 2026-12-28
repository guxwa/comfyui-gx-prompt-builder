// ComfyUI Prompt Builder - 左サイドバー
// ワイルドカード・タグのファイルを、何階層でもたどって探す・プレビューする
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { h, askConfirm, notify, placePop, closePops, postJSON, FAV, favLoad, favDo, star, tr, trRes } from "./gx_pb_common.js";

const STORE_KEY = "gxPromptBuilder.open"; // 開いている階層を覚えておく
const DRAG_TYPE = "application/x-gx-prompt-builder"; // 欄へのドラッグ
function makeDraggable(el, text) {
  el.setAttribute("draggable", "true");
  el.addEventListener("dragstart", (ev) => { ev.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ text })); ev.dataTransfer.setData("text/plain", text); ev.dataTransfer.effectAllowed = "copy"; });
}

// ---------- 小さな道具 ----------
const getJSON = async (url, opt) => trRes(await (await api.fetchApi(url, opt)).json());
const keyOf = (file, path) => (file.pre || "") + file.id + "\u0000" + path.join("\u0001"); // pre："fav"=お気に入りの中の表示

let openSet = new Set();
try { openSet = new Set(JSON.parse(localStorage.getItem(STORE_KEY) || "[]")); } catch { }
const saveOpen = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify([...openSet])); } catch { } };

function toast(root, msg) {
  const t = root.querySelector(".pb-toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._tm); t._tm = setTimeout(() => t.classList.remove("show"), 1400);
}
async function copy(root, text, label) {
  try { await navigator.clipboard.writeText(text); toast(root, tr`コピーしました：${label || text.slice(0, 40)}`); }
  catch { toast(root, tr("コピーできませんでした")); }
}

// 送り先の欄（gx Prompt Section / gx Prompt Builder ノード）へ追加
function addTo(root, text) {
  const PB = window.GxPromptBuilder;
  if (PB?.addToTarget?.(text)) toast(root, tr`欄に追加しました：${text.slice(0, 40)}`);
  else toast(root, tr("送り先の欄がありません。gx Prompt Section / gx Prompt Builder ノードの欄を1回クリックしてください"));
}

// 完成文を、gx Prompt Builder（まとめ）ノードに欄ごと呼び出す
async function loadPrompt(root, p, file) {
  const r = (await window.GxPromptBuilder?.loadPrompt?.(p.sections, { name: p.name, category: p.mine ? p.path?.[0] : "", style: p.style, src: file && { root: file.root, file: file.name, path: p.path } })) || "none";
  if (r === "ok") toast(root, tr`呼び出しました：${p.name}`);
  else if (r === "none") toast(root, tr("まとめノードも完成文用ノードもありません。先にノードを置いてください"));
  else if (r === "many") toast(root, tr("まとめノードが複数あります。入れたいノードの欄を1回クリックしてください"));
}

// ---------- ファイルの編集 ----------
let EDIT = false; // 「編集」がオンか
const FILES = new Map(); // ファイルのID → {id, root, name, wildcard, prompts}
const isTxt = (f) => /\.txt$/i.test(f.name);
const favOf = (file, path, type, name) => ({ type, root: file.root, file: file.name, path, name });

async function editDo(file, path, action, more, msg) {
  const r = await postJSON("/gx_prompt_builder/edit", { file: file.id, path, action, ...more });
  if (r.error) { notify(tr`できませんでした：${r.error}`, "error"); return; }
  if (action === "rename") { // 開いていた階層を、新しい名前でも開いたままにする
    const a = keyOf({ id: file.id }, path), b = keyOf({ id: file.id }, r.path);
    for (const k of [...openSet]) for (const p of ["", "fav"]) if (k === p + a || k.startsWith(p + a + "\u0001")) { openSet.delete(k); openSet.add(p + b + k.slice((p + a).length)); }
    saveOpen();
  }
  if (action === "group_add") { openSet.add(keyOf(file, r.path)); saveOpen(); }
  notify(msg);
  if (r.reformatted) notify(tr("ファイルの書き方が特別なため、全体を整え直しました。コメントは消えています（前の中身は控えにあります）"), "warn");
  await favLoad();
  await window.GxPromptBuilder.promptsChanged?.();
}

// 入力の小窓。fields：[{key, label, value, area, hint}]
function askForm(anchor, title, fields, note, run) {
  closePops();
  const ins = {};
  for (const f of fields) {
    ins[f.key] = f.area ? h("textarea", { class: "pbs-input", rows: "5", style: "min-width:300px;resize:vertical", placeholder: f.hint }) : h("input", { class: "pbs-input", placeholder: f.hint });
    ins[f.key].value = f.value || "";
  }
  let busy = false;
  const ok = async () => { if (busy) return; busy = true; const v = Object.fromEntries(Object.entries(ins).map(([k, e]) => [k, e.value.trim()])); closePops(); await run(v); };
  const pop = h("div", { class: "pbs-pop" }, h("div", { class: "row" }, h("b", {}, title)), note ? h("div", { class: "note" }, note) : null,
    fields.map((f) => h("div", { class: "row" }, h("label", {}, f.label), ins[f.key])),
    h("div", { class: "row", style: "justify-content:flex-end" }, h("button", { class: "pbs-btn", onclick: closePops }, tr("やめる")), h("button", { class: "pbs-btn", onclick: ok }, tr("決定"))));
  pop.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") closePops();
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); ok(); } // 日本語変換中のEnterでは決定しない
  });
  placePop(pop, anchor);
  const first = ins[fields[0].key]; first.focus(); first.select();
}
const btn = (text, title, run) => h("button", { class: "pb-btn", title, onclick: (ev) => { ev.stopPropagation(); run(ev.currentTarget); } }, text);
const backNote = () => tr("（あとで「控え」から戻せます）");
const askDelete = (what, name, more = "") => askConfirm(tr`${what}の削除`, tr`この${what}をファイルから消しますか？${backNote()}${more}`, "delete", [name]);

// 名前の変更・削除で、呼び出せなくなる所を知らせる
async function refNote(file, path) {
  if (!file.wildcard) return "";
  const n = (await postJSON("/gx_prompt_builder/edit", { file: file.id, path, action: "refs" })).count || 0;
  return n ? tr` ほかの${n}か所で、この名前を呼び出しています。そこでは展開されなくなります。` : "";
}
const entryEditButtons = (file, e) => [
  e.raw ? null : btn("✎", tr("この行を直す"), (a) => askForm(a, tr("行を直す"),
    [{ key: "value", label: tr("中身"), value: e.value, area: true }, ...(file.wildcard || isTxt(file) ? [] : [{ key: "label", label: tr("名前"), value: e.label, hint: e.i == null ? "" : tr("空欄でもよい") }])], null,
    (v) => editDo(file, e.path, "entry_set", { i: e.i, key: e.label, old: e.value, ...v }, tr("直しました")))),
  btn("✕", tr("この行を消す"), async () => { if (await askDelete(tr("行"), (e.label ? e.label + tr("：") : "") + e.value.slice(0, 120))) await editDo(file, e.path, "entry_del", { i: e.i, key: e.label, old: e.value }, tr("消しました")); }),
];
const groupEditButtons = (file, path, name, count) => [
  btn("✎", tr("分類の名前を変える"), async (a) => { const note = await refNote(file, path); askForm(a, tr("分類の名前を変える"), [{ key: "name", label: tr("名前"), value: name }], note, (v) => editDo(file, path, "rename", v, tr("名前を変えました"))); }),
  btn("✕", tr("この分類を、中身ごと消す"), async () => { if (await askDelete(tr("分類"), tr`${name}（中の${count ?? ""}件も消えます）`, await refNote(file, path))) await editDo(file, path, "delete", {}, tr`消しました：${name}`); }),
];
// 今のまとめノードの中身を取り出す（なければ知らせる）
function nodePrompt() {
  const p = window.GxPromptBuilder.currentPrompt();
  if (p.error) { notify(p.error, "warn"); return null; }
  return { sections: p.sections, style: p.style };
}
const promptEditButtons = (file, p) => [
  btn(tr("上書き"), tr("この完成文を、今のまとめノードの中身で置き換える"), async () => { const c = nodePrompt(); if (c && await askConfirm(tr("完成文の上書き"), tr`今のまとめノードの中身で置き換えますか？${backNote()}`, "overwrite", [p.name])) await editDo(file, [...p.path, p.name], "prompt_set", c, tr("上書きしました")); }),
  btn("✎", tr("完成文の名前を変える"), (a) => askForm(a, tr("完成文の名前を変える"), [{ key: "name", label: tr("名前"), value: p.name }], null, (v) => editDo(file, [...p.path, p.name], "rename", v, tr("名前を変えました")))),
  btn("✕", tr("この完成文を消す"), async () => { if (await askDelete(tr("完成文"), p.name)) await editDo(file, [...p.path, p.name], "delete", {}, tr`消しました：${p.name}`); }),
];
// 開いた階層の一番上に出す、足すためのボタン
function addButtons(file, path, r) {
  const empty = !r.groups.length && !r.entries.length && !r.prompts.length;
  const canGroup = !isTxt(file) && (r.kind === "dict" || (empty && path.length));
  const canLine = !file.prompts && (r.kind === "list" || !file.wildcard || (empty && path.length));
  const named = !file.wildcard && !isTxt(file);
  return h("div", { class: "pb-tools" },
    canLine ? btn(tr("＋行"), tr("行を足す"), (a) => askForm(a, tr("行を足す"), [{ key: "value", label: tr("中身"), area: true }, ...(named ? [{ key: "label", label: tr("名前"), hint: r.kind === "list" ? tr("空欄でもよい") : tr("例：青い光") }] : [])], null, (v) => editDo(file, path, "entry_add", v, tr("足しました")))) : null,
    canGroup ? btn(tr("＋分類"), tr("分類を足す"), (a) => askForm(a, tr("分類を足す"), [{ key: "name", label: tr("名前") }], file.wildcard ? tr("「親/子」のように / で区切ると、中の分類も一度に作れます。空白は _ に変わります") : null, (v) => editDo(file, path, "group_add", v, tr("分類を足しました")))) : null,
    file.prompts ? btn(tr("＋今のノード"), tr("今のまとめノードの中身を、完成文として足す"), (a) => { const c = nodePrompt(); if (c) askForm(a, tr("完成文を足す"), [{ key: "name", label: tr("名前") }], null, (v) => editDo(file, path, "prompt_add", { ...c, ...v }, tr("完成文を足しました"))); }) : null);
}
// 控えの一覧
async function openBackups(file, anchor) {
  closePops();
  const r = await getJSON(`/gx_prompt_builder/backups?file=${encodeURIComponent(file.id)}`);
  const pop = h("div", { class: "pbs-pop" }, h("div", { class: "row" }, h("b", {}, tr`${file.name} の控え`)),
    h("div", { class: "note" }, tr("書き換える前の中身です。新しいものから10回分まで残ります")));
  if (!r.backups.length) pop.append(h("div", { class: "note" }, tr("まだありません")));
  for (const b of r.backups) pop.append(h("div", { class: "row" }, h("span", {}, tr`${b.time}（${b.count ?? "?"}件）`), btn(tr("戻す"), tr("この中身に戻す"), async () => {
    closePops();
    if (!(await askConfirm(tr("控えに戻す"), tr("この控えの中身に戻しますか？今の中身も控えに残ります。"), "overwrite", [b.time]))) return;
    const x = await postJSON("/gx_prompt_builder/restore", { file: file.id, id: b.id });
    if (x.error) { notify(tr`戻せませんでした：${x.error}`, "error"); return; }
    notify(tr("戻しました")); await favLoad(); await window.GxPromptBuilder.promptsChanged?.();
  })));
  placePop(pop, anchor);
}

// ---------- 設定（読み込むフォルダ） ----------
const KINDS = { wildcard: "ワイルドカード", tag: "タグ", prompts: "完成文" };
async function openSettings(anchor) {
  closePops();
  const s = await getJSON("/gx_prompt_builder/settings");
  if (!s.editable) { notify(tr("設定は、ComfyUI を動かしているPCの画面から変えてください"), "warn"); return; }
  const list = h("div", {}), rows = [];
  const add = (r) => {
    const label = h("input", { class: "pbs-input", style: "min-width:0;flex:0 0 100px", placeholder: tr("表示名") }), path = h("input", { class: "pbs-input", style: "min-width:260px", placeholder: tr("例：C:\\prompts\\Wildcards") });
    const kind = h("select", { class: "pbs-btn" }, Object.entries(KINDS).map(([k, v]) => h("option", { value: k }, tr(v))));
    label.value = r.label; path.value = r.path; kind.value = r.kind;
    const one = { get: () => ({ label: label.value, path: path.value, kind: kind.value }) };
    const el = h("div", { class: "row" }, kind, label, path, r.path && !r.exists ? h("span", { class: "pb-warn", style: "flex:none" }, tr("ありません")) : null,
      btn("✕", tr("一覧から外す（フォルダの中身は消えません）"), () => { rows.splice(rows.indexOf(one), 1); el.remove(); }));
    rows.push(one); list.append(el);
  };
  const save = async () => {
    const roots = rows.map((x) => x.get());
    let r = await postJSON("/gx_prompt_builder/settings", { roots });
    if (r.missing) {
      closePops();
      if (!(await askConfirm(tr("フォルダの作成"), tr("このフォルダはまだありません。作りますか？"), "default", r.missing))) return;
      r = await postJSON("/gx_prompt_builder/settings", { roots, create: true });
    }
    if (r.error) { notify(r.error, "error"); return; }
    closePops(); notify(tr("設定を保存しました")); await favLoad(); await window.GxPromptBuilder.promptsChanged?.();
  };
  s.roots.forEach(add);
  const pop = h("div", { class: "pbs-pop", style: "max-width:min(720px,95vw)" }, h("div", { class: "row" }, h("b", {}, tr("読み込むフォルダ"))),
    h("div", { class: "note", style: "max-width:none" }, tr("YAML か TXT のあるフォルダを指定します。一覧から外しても、フォルダの中身は消えません")), list,
    h("div", { class: "row" }, btn(tr("＋フォルダ"), tr("読み込むフォルダを足す"), () => add({ label: "", path: "", kind: "wildcard", exists: true })), h("span", {}),
      h("button", { class: "pbs-btn", onclick: closePops }, tr("やめる")), h("button", { class: "pbs-btn", onclick: save }, tr("保存"))),
    h("div", { class: "note", style: "max-width:none" }, tr`設定ファイル：${s.file}`));
  pop.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") closePops(); });
  placePop(pop, anchor);
}

// ---------- 見た目 ----------
const CSS = `
.pb-root{display:flex;flex-direction:column;height:100%;font-size:13px;color:var(--fg-color,#ddd)}
.pb-head{display:flex;flex-wrap:wrap;gap:6px;padding:8px;border-bottom:1px solid var(--border-color,#444)}
.pb-head input{flex:1 1 100%;min-width:0;padding:5px 8px;border-radius:6px;border:1px solid var(--border-color,#555);background:var(--comfy-input-bg,#222);color:inherit}
.pb-btn{cursor:pointer;border:1px solid var(--border-color,#555);background:var(--comfy-input-bg,#2a2a2a);color:inherit;border-radius:5px;padding:2px 7px;font-size:12px;white-space:nowrap}
.pb-btn:hover{filter:brightness(1.3)}
.pb-body{flex:1;overflow:auto;padding:4px 6px 40px}
.pb-rootlabel{margin:10px 2px 4px;font-weight:bold;opacity:.7;font-size:12px}
.pb-row{display:flex;align-items:center;gap:4px;padding:3px 4px;border-radius:4px;cursor:pointer;user-select:none}
.pb-row:hover{background:rgba(127,127,127,.15)}
.pb-caret{width:14px;text-align:center;opacity:.7;flex:none}
.pb-name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pb-count{opacity:.55;font-size:11px;flex:none}
.pb-kids{margin-left:14px;border-left:1px dashed rgba(127,127,127,.3);padding-left:4px}
.pb-entry{display:flex;gap:6px;align-items:flex-start;padding:4px 4px;border-bottom:1px solid rgba(127,127,127,.12)}
.pb-entry .pb-text{flex:1;line-height:1.35;word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.pb-entry.open .pb-text{-webkit-line-clamp:unset;display:block}
.pb-label{display:inline-block;background:rgba(100,150,255,.25);border-radius:4px;padding:0 5px;margin-right:4px;font-size:11px}
.pb-neg{color:#e8a0a0}
.pb-ref{color:#c4a7ff}
.pb-samples{margin:2px 0 6px 18px;padding:6px;border-radius:6px;background:rgba(127,127,127,.12);font-size:12px}
.pb-samples div{padding:2px 0;border-bottom:1px dotted rgba(127,127,127,.25)}
.pb-prompt{border-bottom:1px solid rgba(127,127,127,.12)}
.pb-detail{margin:2px 0 6px 18px;padding:6px;border-radius:6px;background:rgba(127,127,127,.12);font-size:12px}
.pb-sec{padding:3px 0;border-bottom:1px dotted rgba(127,127,127,.25);line-height:1.35;word-break:break-word}
.pb-secname{font-weight:bold;opacity:.8;margin-right:6px}
.pb-sec.neg .pb-secname{color:#e8a0a0}
.pb-off{opacity:.4;text-decoration:line-through}
.pb-samples .head{display:flex;gap:4px;align-items:center}.pb-samples .head span{flex:1;opacity:.6}
.pb-err{color:#f88;font-size:12px;padding:2px 6px}
.pb-warn{color:#fc6;font-size:11px;padding:2px 6px}
.pb-hit{padding:5px 4px;border-bottom:1px solid rgba(127,127,127,.15)}
.pb-hitpath{opacity:.6;font-size:11px;cursor:pointer}
.pb-hitpath:hover{text-decoration:underline}
.pb-mark{background:#c9a227;color:#000;border-radius:2px;padding:0 1px}
.pb-tools{display:flex;gap:4px;padding:3px 4px}.pb-tools:empty{display:none}
.pb-btn.on{border-color:#fc6;color:#fc6}
.pb-fav{border:1px solid rgba(255,204,102,.35);border-radius:6px;padding:4px;margin:4px 0}
.pb-fav .pb-favhead{display:flex;align-items:center;gap:4px;font-weight:bold;padding:2px 4px}.pb-favhead span{flex:1}
.pb-over{box-shadow:inset 0 2px 0 #4caf50}.pb-row.pb-into{background:rgba(76,175,80,.25)}
.pb-toast{position:absolute;bottom:10px;left:10px;right:10px;background:#333;color:#fff;padding:6px 10px;border-radius:6px;opacity:0;transition:opacity .2s;pointer-events:none;font-size:12px}
.pb-toast.show{opacity:.95}
`;

// 文字の中のワイルドカードとネガティブを色分けし、検索語を強調して表示
let HL = []; // 今の検索語(小文字)
function addHL(parent, str) {
  if (!HL.length || !str) { parent.append(str); return; }
  const low = str.toLowerCase();
  let i = 0;
  while (i < str.length) {
    let best = -1, bw = "";
    for (const w of HL) { const j = low.indexOf(w, i); if (j >= 0 && (best < 0 || j < best)) { best = j; bw = w; } }
    if (best < 0) { parent.append(str.slice(i)); break; }
    if (best > i) parent.append(str.slice(i, best));
    parent.append(h("mark", { class: "pb-mark" }, str.slice(best, best + bw.length)));
    i = best + bw.length;
  }
}
function richText(text) {
  const span = h("span", { class: "pb-text" });
  const re = /(<!.*?!>)|(__[^\s]+?__)|(\{[^{}]*\})/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) addHL(span, text.slice(last, m.index));
    const part = h("span", { class: m[1] ? "pb-neg" : "pb-ref" }); addHL(part, m[0]); span.append(part);
    last = re.lastIndex;
  }
  addHL(span, text.slice(last));
  return span;
}

async function showSamples(root, holder, text) {
  holder.innerHTML = "…";
  const r = await getJSON("/gx_prompt_builder/expand", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, n: 3 }) });
  holder.innerHTML = "";
  holder.append(h("div", { class: "head" }, h("span", {}, tr("展開の例（毎回変わります）")),
    h("button", { class: "pb-btn", title: tr("展開の例を閉じる"), onclick: (ev) => { ev.stopPropagation(); holder.style.display = "none"; } }, tr("✕ 閉じる"))));
  for (const s of r.samples) holder.append(h("div", {}, richText(s)));
}

function entryRow(root, e, file, fav) { // fav：お気に入りの中の表示
  const samples = h("div", { class: "pb-samples", style: "display:none" });
  const text = richText(e.value);
  if (e.label) { const lb = h("span", { class: "pb-label" }); addHL(lb, e.label); text.prepend(lb); }
  const line = file ? { ...favOf(file, e.path, "line", e.label), value: e.value } : { type: "line", value: e.value, name: e.label };
  const row = h("div", { class: "pb-entry", title: e.value }, e.raw ? null : star(() => line), text);
  if (EDIT && file && !fav) row.append(...entryEditButtons(file, e).filter(Boolean));
  else {
    row.append(btn("＋", tr("送り先の欄に追加（固定の文）"), () => addTo(root, e.value)), btn("📋", tr("この文をコピー"), () => copy(root, e.value)));
    if (/__\S+?__|\{[^{}]*\}/.test(e.value)) row.append(btn("🎲", tr("ワイルドカードを試しに展開"), () => { samples.style.display = "block"; showSamples(root, samples, e.value); }));
  }
  row.addEventListener("click", () => row.classList.toggle("open")); // クリックで全文表示
  makeDraggable(row, e.value); // 欄へドラッグできる
  return h("div", {}, row, samples);
}

// 完成文の1行（題名を押すと、欄ごとの中身を表示）
function promptRow(root, p, file, fav) {
  const detail = h("div", { class: "pb-detail", style: "display:none" });
  const caret = h("span", { class: "pb-caret" }, "▸");
  const nm = h("span", { class: "pb-name", title: p.name }); addHL(nm, p.name);
  const row = h("div", { class: "pb-row" }, caret, star(() => favOf(file, [...p.path, p.name], "prompt", p.name)), "📄", nm);
  if (EDIT && !fav) row.append(...promptEditButtons(file, p));
  else row.append(btn(tr("呼び出す"), tr("まとめノードに欄の構成ごと入れる（完成文用ノードをクリックしてあれば、そちらで選ぶ）"), () => loadPrompt(root, p, file)));
  row.addEventListener("click", () => {
    const show = detail.style.display === "none";
    detail.style.display = show ? "block" : "none"; caret.textContent = show ? "▾" : "▸";
    if (!show || detail.childNodes.length) return;
    for (const s of p.sections) {
      const sec = h("div", { class: "pb-sec" + (s.neg ? " neg" : "") }, h("span", { class: "pb-secname" }, s.name));
      s.items.forEach((it, i) => {
        const t = richText(it.text); t.className = it.on === false ? "pb-off" : "";
        if (i) sec.append(", ");
        sec.append(t);
      });
      detail.append(sec);
    }
  });
  return h("div", { class: "pb-prompt" }, row, detail);
}

// ---------- 木構造 ----------
function groupRow(root, file, path, name, count, isWildcard, leaf) {
  const k = keyOf(file, path);
  const kids = h("div", { class: "pb-kids", style: "display:none" });
  const caret = h("span", { class: "pb-caret" }, "▸");
  const nm = h("span", { class: "pb-name", title: name }); addHL(nm, name);
  const row = h("div", { class: "pb-row" }, caret, star(() => favOf(file, path, "group", name)), nm,
    count != null ? h("span", { class: "pb-count" }, String(count)) : null);
  if (EDIT && !file.pre) row.append(...(path.length ? groupEditButtons(file, path, name, count) : [btn(tr("控え"), tr("書き換える前の中身に戻す"), (a) => openBackups(file, a))]));
  // ワイルドカードとして呼べる階層(リスト)なら、呼び出し名のコピーと試し展開のボタン
  if (isWildcard && leaf && path.length) {
    const ref = `__${path.join("/")}__`;
    makeDraggable(row, ref);
    const samples = h("div", { class: "pb-samples", style: "display:none" });
    if (!EDIT || file.pre) row.append(
      h("button", { class: "pb-btn", title: tr`${ref} を送り先の欄に追加（毎回ランダム）`, onclick: (ev) => { ev.stopPropagation(); addTo(root, ref); } }, "＋__"),
      h("button", { class: "pb-btn", title: tr`${ref} をコピー`, onclick: (ev) => { ev.stopPropagation(); copy(root, ref); } }, "📋__"),
      h("button", { class: "pb-btn", title: tr("試しに展開"), onclick: (ev) => { ev.stopPropagation(); samples.style.display = "block"; showSamples(root, samples, ref); } }, "🎲"));
    const wrap = h("div", {}, row, samples, kids);
    bindToggle(root, file, path, k, row, caret, kids, isWildcard);
    return wrap;
  }
  bindToggle(root, file, path, k, row, caret, kids, isWildcard);
  return h("div", {}, row, kids);
}

function bindToggle(root, file, path, k, row, caret, kids, isWildcard) {
  let loaded = false;
  const open = async () => {
    kids.style.display = "block"; caret.textContent = "▾"; openSet.add(k); saveOpen();
    if (!loaded) { loaded = true; await fillNode(root, file, path, kids, isWildcard); }
  };
  const close = () => { kids.style.display = "none"; caret.textContent = "▸"; openSet.delete(k); saveOpen(); };
  row.addEventListener("click", () => (kids.style.display === "none" ? open() : close()));
  row._open = open;
  kids._row = row;
  if (openSet.has(k)) open();
}

async function fillNode(root, file, path, kids, isWildcard) {
  kids.innerHTML = "";
  const r = await getJSON(`/gx_prompt_builder/node?file=${encodeURIComponent(file.id)}&path=${encodeURIComponent(JSON.stringify(path))}`);
  if (r.error) { kids.append(h("div", { class: "pb-err" }, r.error)); return; }
  if (r.warning) kids.append(h("div", { class: "pb-warn" }, r.warning));
  if (EDIT && !file.pre) kids.append(addButtons(file, path, r));
  for (const g of r.groups) kids.append(groupRow(root, file, [...path, g.name], g.name, g.count, isWildcard, g.leaf));
  for (const p of r.prompts) kids.append(promptRow(root, p, file, !!file.pre));
  for (const e of r.entries) kids.append(entryRow(root, { ...e, path }, file, !!file.pre));
  if (!r.groups.length && !r.entries.length && !r.prompts.length) kids.append(h("div", { class: "pb-warn" }, tr("（空です）")));
}

// ---------- お気に入りの表示 ----------
const FAV_DRAG = "application/x-gx-pb-favorite";
function renderFav(root, box) {
  box.innerHTML = "";
  const nameForm = (a, f) => askForm(a, f ? tr("フォルダの名前を変える") : tr("フォルダを作る"), [{ key: "name", label: tr("名前"), value: f?.name }], null, (v) => favDo({ action: f ? "folder_rename" : "folder_add", id: f?.id, ...v }));
  box.append(h("div", { class: "pb-favhead" }, h("span", {}, tr`★ お気に入り（${FAV.items.length}）`), btn(tr("＋フォルダ"), tr("お気に入りを分けるフォルダを作る"), (a) => nameForm(a))));
  // 落とした所へ動かす（folder の中の、before の前。なければ最後）
  const drop = (el, cls, folder, before) => {
    const has = (e) => e.dataTransfer.types.includes(FAV_DRAG);
    el.addEventListener("dragover", (e) => { if (!has(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move"; el.classList.add(cls); });
    el.addEventListener("dragleave", () => el.classList.remove(cls));
    el.addEventListener("drop", (e) => { if (!has(e)) return; e.preventDefault(); e.stopPropagation(); el.classList.remove(cls); favDo({ action: "move", key: e.dataTransfer.getData(FAV_DRAG), folder, before }); });
  };
  const itemEl = (it) => {
    let el;
    const file = it.fid ? { ...FILES.get(it.fid), id: it.fid, root: it.root, name: it.file, wildcard: it.wildcard, prompts: it.prompts, pre: "fav" } : null;
    if (it.type === "line") el = entryRow(root, { label: it.name, value: it.value }, null, true);
    else if (!file) el = h("div", {}, h("div", { class: "pb-row" }, star(() => it), h("span", { class: "pb-name pb-warn", title: `${it.file} / ${it.path.join(" / ")}` }, tr`${it.name}（元がありません）`)));
    else if (it.type === "prompt") el = promptRow(root, { name: it.name, sections: it.sections, style: it.style, path: it.path.slice(0, -1) }, file, true);
    else el = groupRow(root, file, it.path, it.name, it.count, it.wildcard, it.leaf);
    const row = el.firstElementChild;
    row.title = it.type === "line" ? it.value : `${it.file} / ${it.path.join(" / ")}`;
    row.setAttribute("draggable", "true");
    row.addEventListener("dragstart", (e) => { e.dataTransfer.setData(FAV_DRAG, it.key); e.dataTransfer.effectAllowed = "copyMove"; });
    drop(row, "pb-over", it.folder, it.key);
    return el;
  };
  for (const f of FAV.folders) {
    const k = "favfolder\u0000" + f.id, items = FAV.items.filter((x) => x.folder === f.id);
    const kids = h("div", { class: "pb-kids" }, items.length ? items.map(itemEl) : h("div", { class: "pb-warn" }, tr("（ここへドラッグで入れられます）")));
    const caret = h("span", { class: "pb-caret" });
    const show = () => { kids.style.display = openSet.has(k) ? "block" : "none"; caret.textContent = openSet.has(k) ? "▾" : "▸"; };
    const row = h("div", { class: "pb-row" }, caret, "📁", h("span", { class: "pb-name" }, f.name), h("span", { class: "pb-count" }, String(items.length)));
    if (EDIT) row.append(btn("↑", tr("上へ"), () => favDo({ action: "folder_move", id: f.id, d: -1 })), btn("↓", tr("下へ"), () => favDo({ action: "folder_move", id: f.id, d: 1 })),
      btn("✎", tr("フォルダの名前を変える"), (a) => nameForm(a, f)),
      btn("✕", tr("フォルダを消す"), async () => { if (await askConfirm(tr("フォルダの削除"), tr("このフォルダを消しますか？中のお気に入りは消えず、フォルダの外に出ます。"), "delete", [f.name])) favDo({ action: "folder_delete", id: f.id }); }));
    row.addEventListener("click", () => { if (openSet.has(k)) openSet.delete(k); else openSet.add(k); saveOpen(); show(); });
    drop(row, "pb-into", f.id, null);
    show(); box.append(row, kids);
  }
  const rest = FAV.items.filter((x) => !FAV.folders.some((f) => f.id === x.folder));
  for (const it of rest) box.append(itemEl(it));
  if (!FAV.items.length) box.append(h("div", { class: "pb-warn" }, tr("☆を押すと、ここに集まります")));
  drop(box, "pb-into", null, null);
}

async function loadFiles() {
  const r = await getJSON("/gx_prompt_builder/files");
  FILES.clear(); for (const f of r.files) FILES.set(f.id, f);
  return r;
}

async function renderTree(root, body) {
  const r = await loadFiles();
  body.innerHTML = "";
  const box = h("div", { class: "pb-fav" }); body.append(box);
  (window.GxPromptBuilder.favChanged = () => { if (box.isConnected) renderFav(root, box); })();
  if (!r.files.length) { body.append(h("div", { class: "pb-warn" }, tr("ファイルが見つかりません。上の ⚙ で、読み込むフォルダを確認してください。"))); return; }
  let lastRoot = null;
  for (const f of r.files) {
    if (f.root !== lastRoot) { body.append(h("div", { class: "pb-rootlabel" }, f.root)); lastRoot = f.root; }
    const el = groupRow(root, f, [], f.name.replace(/\.(ya?ml|txt)$/i, ""), f.count, f.wildcard, false);
    if (f.error) el.append(h("div", { class: "pb-err" }, tr("読み込めません：") + f.error));
    body.append(el);
  }
}

// ---------- 検索結果を木の形で表示 ----------
// 一致した分類だけを残した木を作る。分類ごとに「一致のみ／全部」を切り替えられる
function buildHitTree(hits) {
  const files = new Map();
  for (const hit of hits) {
    if (!files.has(hit.file)) files.set(hit.file, { name: hit.fileName, wildcard: hit.wildcard, kids: new Map(), entries: [], prompts: [], count: 0 });
    let node = files.get(hit.file);
    node.count++;
    const segs = hit.path;
    for (const seg of segs) {
      if (!node.kids.has(seg)) node.kids.set(seg, { name: seg, kids: new Map(), entries: [], prompts: [], count: 0, matched: false });
      node = node.kids.get(seg); node.count++;
    }
    if (hit.kind === "group") { node.matched = true; node.total = hit.count; node.leaf = hit.leaf; }
    else if (hit.kind === "prompt") node.prompts.push({ name: hit.text, sections: hit.sections, style: hit.style, path: hit.path, mine: hit.mine });
    else node.entries.push({ label: hit.label, value: hit.text, path: hit.path, i: hit.i, raw: hit.raw });
  }
  return files;
}

function hitGroup(root, file, path, node) {
  const wildcard = file.wildcard;
  const kids = h("div", { class: "pb-kids" });
  const caret = h("span", { class: "pb-caret" }, "▾");
  const nm = h("span", { class: "pb-name", title: node.name }); addHL(nm, node.name);
  const row = h("div", { class: "pb-row" }, caret, star(() => favOf(file, path, "group", node.name)), nm, h("span", { class: "pb-count" }, tr`${node.count}件一致`));
  // 「全部」：この分類の中身をすべて表示（検索結果のまま）
  let full = false;
  const fullBtn = h("button", {
    class: "pb-btn", title: tr("この分類の中身をすべて表示／一致したものだけに戻す"), onclick: async (ev) => {
      ev.stopPropagation(); full = !full; fullBtn.textContent = full ? tr("一致のみ") : tr("全部");
      kids.style.display = "block"; caret.textContent = "▾";
      if (full) { await fillNode(root, file, path, kids, wildcard); } else fillHits();
    }
  }, tr("全部"));
  row.append(fullBtn);
  if (EDIT && path.length) row.append(...groupEditButtons(file, path, node.name, node.total));
  if (!EDIT && wildcard && path.length > 1 && (node.entries.length || node.leaf)) {
    const ref = `__${path.join("/")}__`;
    makeDraggable(row, ref);
    row.append(h("button", { class: "pb-btn", title: tr`${ref} を送り先の欄に追加（毎回ランダム）`, onclick: (ev) => { ev.stopPropagation(); addTo(root, ref); } }, "＋__"));
    row.append(h("button", { class: "pb-btn", title: tr`${ref} をコピー`, onclick: (ev) => { ev.stopPropagation(); copy(root, ref); } }, "📋__"));
  }
  const fillHits = () => {
    kids.innerHTML = "";
    for (const [seg, child] of node.kids) kids.append(hitGroup(root, file, [...path, seg], child));
    for (const p of node.prompts) kids.append(promptRow(root, p, file));
    for (const e of node.entries) kids.append(entryRow(root, e, file));
    if (!node.kids.size && !node.entries.length && !node.prompts.length) kids.append(h("div", { class: "pb-warn" }, tr("（分類名が一致。「全部」で中身を表示）")));
  };
  fillHits();
  row.addEventListener("click", () => {
    const show = kids.style.display === "none";
    kids.style.display = show ? "block" : "none"; caret.textContent = show ? "▾" : "▸";
  });
  return h("div", {}, row, kids);
}

async function renderSearch(root, body, q) {
  body.innerHTML = tr("検索中…");
  await loadFiles();
  const LIMIT = 500;
  const r = await getJSON(`/gx_prompt_builder/search?q=${encodeURIComponent(q)}&limit=${LIMIT}`);
  HL = q.toLowerCase().split(/\s+/).filter(Boolean);
  body.innerHTML = "";
  body.append(h("div", { class: "pb-rootlabel" }, tr`${r.hits.length}件${r.hits.length >= LIMIT ? tr`（多いので${LIMIT}件まで）` : ""}`));
  const tree = buildHitTree(r.hits);
  for (const [fid, f] of tree) {
    const fnode = { name: f.name.replace(/\.(ya?ml|txt)$/i, ""), kids: f.kids, entries: f.entries, prompts: f.prompts, count: f.count };
    if (FILES.has(fid)) body.append(hitGroup(root, FILES.get(fid), [], fnode));
  }
}

// ---------- サイドバー登録 ----------
app.registerExtension({
  name: "gx.PromptBuilder.Sidebar",
  async setup() {
    if (!document.getElementById("pb-style")) document.head.append(h("style", { id: "pb-style" }, CSS));
    favLoad(); // ノードの行の★にも使う
    app.extensionManager.registerSidebarTab({
      id: "gx-prompt-builder",
      icon: "pi pi-sitemap",
      title: "gx Prompt Builder",
      tooltip: tr("プロンプト素材を探す"),
      type: "custom",
      render: (el) => {
        el.innerHTML = "";
        const body = h("div", { class: "pb-body" });
        let tm;
        // 検索語があれば検索結果、なければ木を表示
        const show = () => { if (search.value.trim()) return renderSearch(root, body, search.value); HL = []; return renderTree(root, body); };
        const search = h("input", {
          type: "search", placeholder: tr("検索（スペースで区切ると全部を含むもの）"),
          oninput: () => { clearTimeout(tm); tm = setTimeout(show, 300); }
        });
        const editBtn = btn(tr("編集"), tr("行・分類・完成文を足す、直す、消すボタンを出す"), () => { EDIT = !EDIT; editBtn.classList.toggle("on", EDIT); editBtn.textContent = EDIT ? tr("編集中") : tr("編集"); keepPos(); });
        if (EDIT) { editBtn.classList.add("on"); editBtn.textContent = tr("編集中"); }
        const root = h("div", { class: "pb-root", style: "position:relative" },
          h("div", { class: "pb-head" }, search,
            h("button", { class: "pb-btn", title: tr("開いている階層をすべて閉じる"), onclick: () => { openSet.clear(); saveOpen(); renderTree(root, body); } }, tr("全部閉じる")),
            h("button", { class: "pb-btn", title: tr("ファイルを読み直す"), onclick: () => { favLoad(); show(); } }, "↻"),
            editBtn, btn("⚙", tr("読み込むフォルダを変える"), (a) => openSettings(a))),
          body, h("div", { class: "pb-toast" }));
        el.append(root);
        // 完成文の保存・削除のあとに、見ていた位置のまま表示を新しくする
        const keepPos = window.GxPromptBuilder.promptsChanged = async () => {
          if (!root.isConnected) return;
          const top = body.scrollTop;
          await show();
          setTimeout(() => { body.scrollTop = top; }, 200);
        };
        renderTree(root, body); favLoad();
      },
    });
  },
});
