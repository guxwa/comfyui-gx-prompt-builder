// ComfyUI Prompt Builder - 左サイドバー
// ワイルドカード・タグのファイルを、何階層でもたどって探す・プレビューする
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const STORE_KEY = "gxPromptBuilder.open"; // 開いている階層を覚えておく
const DRAG_TYPE = "application/x-gx-prompt-builder"; // 欄へのドラッグ
function makeDraggable(el, text) {
  el.setAttribute("draggable", "true");
  el.addEventListener("dragstart", (ev) => { ev.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ text })); ev.dataTransfer.setData("text/plain", text); ev.dataTransfer.effectAllowed = "copy"; });
}

// ---------- 小さな道具 ----------
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
};
const getJSON = async (url, opt) => (await api.fetchApi(url, opt)).json();
const keyOf = (fid, path) => fid + "\u0000" + path.join("\u0001");

let openSet = new Set();
try { openSet = new Set(JSON.parse(localStorage.getItem(STORE_KEY) || "[]")); } catch { }
const saveOpen = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify([...openSet])); } catch { } };

function toast(root, msg) {
  const t = root.querySelector(".pb-toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._tm); t._tm = setTimeout(() => t.classList.remove("show"), 1400);
}
async function copy(root, text, label) {
  try { await navigator.clipboard.writeText(text); toast(root, `コピーしました：${label || text.slice(0, 40)}`); }
  catch { toast(root, "コピーできませんでした"); }
}

// 送り先の欄（gx Prompt Section / gx Prompt Builder ノード）へ追加
function addTo(root, text) {
  const PB = window.GxPromptBuilder;
  if (PB?.addToTarget?.(text)) toast(root, `欄に追加しました：${text.slice(0, 40)}`);
  else toast(root, "送り先の欄がありません。gx Prompt Section / gx Prompt Builder ノードの欄を1回クリックしてください");
}

// 完成文を、gx Prompt Builder（まとめ）ノードに欄ごと呼び出す
async function loadPrompt(root, p) {
  const r = (await window.GxPromptBuilder?.loadPrompt?.(p.sections, { name: p.name, category: p.mine ? p.path?.[0] : "", style: p.style })) || "none";
  if (r === "ok") toast(root, `呼び出しました：${p.name}`);
  else if (r === "none") toast(root, "gx Prompt Builder（まとめ）ノードがありません。先にノードを置いてください");
  else if (r === "many") toast(root, "まとめノードが複数あります。入れたいノードの欄を1回クリックしてください");
}

// 自分で保存したもの（完成文・タグ・ワイルドカード）を削除する
const OWN_LABEL = { prompt: "完成文", tag: "タグ", wildcard: "ワイルドカード" };
async function deleteOwn(kind, path, name) {
  const PB = window.GxPromptBuilder, label = OWN_LABEL[kind];
  const more = kind === "wildcard" ? "この名前を使っているプロンプトでは、展開されなくなります。" : "";
  if (!(await PB.askConfirm(`${label}の削除`, `この${label}を削除しますか？（元に戻せません）${more}`, "delete", [name]))) return;
  const r = await getJSON("/gx_prompt_builder/own_delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, path, name }) });
  if (r.ok) { PB.notify(`削除しました：${name}`); PB.promptsChanged?.(); }
  else PB.notify(`削除できませんでした：${r.error || "原因不明"}`, "error");
}
const delButton = (kind, path, name) => h("button", { class: "pb-btn", title: `この${OWN_LABEL[kind]}を削除`, onclick: (ev) => { ev.stopPropagation(); deleteOwn(kind, path, name); } }, "✕");

// ---------- 見た目 ----------
const CSS = `
.pb-root{display:flex;flex-direction:column;height:100%;font-size:13px;color:var(--fg-color,#ddd)}
.pb-head{display:flex;gap:6px;padding:8px;border-bottom:1px solid var(--border-color,#444)}
.pb-head input{flex:1;padding:5px 8px;border-radius:6px;border:1px solid var(--border-color,#555);background:var(--comfy-input-bg,#222);color:inherit}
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
  holder.append(h("div", { class: "head" }, h("span", {}, "展開の例（毎回変わります）"),
    h("button", { class: "pb-btn", title: "展開の例を閉じる", onclick: (ev) => { ev.stopPropagation(); holder.style.display = "none"; } }, "✕ 閉じる")));
  for (const s of r.samples) holder.append(h("div", {}, richText(s)));
}

function entryRow(root, e) {
  const samples = h("div", { class: "pb-samples", style: "display:none" });
  const text = richText(e.value);
  if (e.label) { const lb = h("span", { class: "pb-label" }); addHL(lb, e.label); text.prepend(lb); }
  const row = h("div", { class: "pb-entry", title: e.value }, text,
    h("button", { class: "pb-btn", title: "送り先の欄に追加（固定の文）", onclick: (ev) => { ev.stopPropagation(); addTo(root, e.value); } }, "＋"),
    h("button", { class: "pb-btn", title: "この文をコピー", onclick: (ev) => { ev.stopPropagation(); copy(root, e.value); } }, "📋"));
  if (/__\S+?__|\{[^{}]*\}/.test(e.value)) {
    row.append(h("button", {
      class: "pb-btn", title: "ワイルドカードを試しに展開", onclick: (ev) => {
        ev.stopPropagation();
        samples.style.display = "block"; showSamples(root, samples, e.value);
      }
    }, "🎲"));
  }
  if (e.mine) row.append(delButton("tag", e.path, e.label));
  row.addEventListener("click", () => row.classList.toggle("open")); // クリックで全文表示
  makeDraggable(row, e.value); // 欄へドラッグできる
  return h("div", {}, row, samples);
}

// 完成文の1行（題名を押すと、欄ごとの中身を表示）
function promptRow(root, p) {
  const detail = h("div", { class: "pb-detail", style: "display:none" });
  const caret = h("span", { class: "pb-caret" }, "▸");
  const nm = h("span", { class: "pb-name", title: p.name }); addHL(nm, p.name);
  const row = h("div", { class: "pb-row" }, caret, "📄", nm,
    h("button", { class: "pb-btn", title: "欄の構成ごと、gx Prompt Builder（まとめ）ノードに入れる", onclick: (ev) => { ev.stopPropagation(); loadPrompt(root, p); } }, "呼び出す"),
    // 削除できるのは、自分で保存したものだけ
    p.mine ? delButton("prompt", p.path, p.name) : null);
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
function groupRow(root, file, path, name, count, isWildcard, leaf, mine) {
  const k = keyOf(file.id, path);
  const kids = h("div", { class: "pb-kids", style: "display:none" });
  const caret = h("span", { class: "pb-caret" }, "▸");
  const nm = h("span", { class: "pb-name", title: name }); addHL(nm, name);
  const row = h("div", { class: "pb-row" }, caret, nm,
    count != null ? h("span", { class: "pb-count" }, String(count)) : null);
  // ワイルドカードとして呼べる階層(リスト)なら、呼び出し名のコピーと試し展開のボタン
  if (isWildcard && leaf && path.length) {
    const ref = `__${path.join("/")}__`;
    makeDraggable(row, ref);
    const samples = h("div", { class: "pb-samples", style: "display:none" });
    row.append(
      h("button", { class: "pb-btn", title: `${ref} を送り先の欄に追加（毎回ランダム）`, onclick: (ev) => { ev.stopPropagation(); addTo(root, ref); } }, "＋__"),
      h("button", { class: "pb-btn", title: `${ref} をコピー`, onclick: (ev) => { ev.stopPropagation(); copy(root, ref); } }, "📋__"),
      h("button", { class: "pb-btn", title: "試しに展開", onclick: (ev) => { ev.stopPropagation(); samples.style.display = "block"; showSamples(root, samples, ref); } }, "🎲"));
    if (mine) row.append(delButton("wildcard", path.slice(0, -1), name));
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
  for (const g of r.groups) kids.append(groupRow(root, file, [...path, g.name], g.name, g.count, isWildcard, g.leaf, g.mine));
  for (const p of r.prompts || []) kids.append(promptRow(root, p));
  for (const e of r.entries) kids.append(entryRow(root, e));
  if (!r.groups.length && !r.entries.length && !r.prompts?.length) kids.append(h("div", { class: "pb-warn" }, "（空です）"));
}

async function renderTree(root, body) {
  body.innerHTML = "読み込み中…";
  const r = await getJSON("/gx_prompt_builder/files");
  body.innerHTML = "";
  if (!r.files.length) { body.append(h("div", { class: "pb-warn" }, "ファイルが見つかりません。settings.json の場所を確認してください。")); return; }
  let lastRoot = null;
  for (const f of r.files) {
    if (f.root !== lastRoot) { body.append(h("div", { class: "pb-rootlabel" }, f.root)); lastRoot = f.root; }
    const el = groupRow(root, f, [], f.name.replace(/\.(ya?ml|txt)$/i, ""), f.count, f.wildcard, false);
    if (f.error) el.append(h("div", { class: "pb-err" }, "読み込めません：" + f.error));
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
    if (hit.kind === "group") { node.matched = true; node.total = hit.count; node.leaf = hit.leaf; node.mine = hit.mine; }
    else if (hit.kind === "prompt") node.prompts.push({ name: hit.text, sections: hit.sections, style: hit.style, path: hit.path, mine: hit.mine });
    else node.entries.push({ label: hit.label, value: hit.text, path: hit.path, mine: hit.mine });
  }
  return files;
}

function hitGroup(root, fid, wildcard, path, node) {
  const kids = h("div", { class: "pb-kids" });
  const caret = h("span", { class: "pb-caret" }, "▾");
  const nm = h("span", { class: "pb-name", title: node.name }); addHL(nm, node.name);
  const row = h("div", { class: "pb-row" }, caret, nm, h("span", { class: "pb-count" }, `${node.count}件一致`));
  // 「全部」：この分類の中身をすべて表示（検索結果のまま）
  let full = false;
  const fullBtn = h("button", {
    class: "pb-btn", title: "この分類の中身をすべて表示／一致したものだけに戻す", onclick: async (ev) => {
      ev.stopPropagation(); full = !full; fullBtn.textContent = full ? "一致のみ" : "全部";
      kids.style.display = "block"; caret.textContent = "▾";
      if (full) { await fillNode(root, { id: fid }, path, kids, wildcard); } else fillHits();
    }
  }, "全部");
  row.append(fullBtn);
  if (wildcard && path.length > 1 && (node.entries.length || node.leaf)) {
    const ref = `__${path.join("/")}__`;
    makeDraggable(row, ref);
    row.append(h("button", { class: "pb-btn", title: `${ref} を送り先の欄に追加（毎回ランダム）`, onclick: (ev) => { ev.stopPropagation(); addTo(root, ref); } }, "＋__"));
    row.append(h("button", { class: "pb-btn", title: `${ref} をコピー`, onclick: (ev) => { ev.stopPropagation(); copy(root, ref); } }, "📋__"));
  }
  if (node.mine) row.append(delButton("wildcard", path.slice(0, -1), node.name));
  const fillHits = () => {
    kids.innerHTML = "";
    for (const [seg, child] of node.kids) kids.append(hitGroup(root, fid, wildcard, [...path, seg], child));
    for (const p of node.prompts) kids.append(promptRow(root, p));
    for (const e of node.entries) kids.append(entryRow(root, e));
    if (!node.kids.size && !node.entries.length && !node.prompts.length) kids.append(h("div", { class: "pb-warn" }, "（分類名が一致。「全部」で中身を表示）"));
  };
  fillHits();
  row.addEventListener("click", () => {
    const show = kids.style.display === "none";
    kids.style.display = show ? "block" : "none"; caret.textContent = show ? "▾" : "▸";
  });
  return h("div", {}, row, kids);
}

async function renderSearch(root, body, q) {
  body.innerHTML = "検索中…";
  const LIMIT = 500;
  const r = await getJSON(`/gx_prompt_builder/search?q=${encodeURIComponent(q)}&limit=${LIMIT}`);
  HL = q.toLowerCase().split(/\s+/).filter(Boolean);
  body.innerHTML = "";
  body.append(h("div", { class: "pb-rootlabel" }, `${r.hits.length}件${r.hits.length >= LIMIT ? `（多いので${LIMIT}件まで）` : ""}`));
  const tree = buildHitTree(r.hits);
  for (const [fid, f] of tree) {
    const fnode = { name: f.name.replace(/\.(ya?ml|txt)$/i, ""), kids: f.kids, entries: f.entries, prompts: f.prompts, count: f.count };
    body.append(hitGroup(root, fid, f.wildcard, [], fnode));
  }
}

// ---------- サイドバー登録 ----------
app.registerExtension({
  name: "gx.PromptBuilder.Sidebar",
  async setup() {
    if (!document.getElementById("pb-style")) document.head.append(h("style", { id: "pb-style" }, CSS));
    app.extensionManager.registerSidebarTab({
      id: "gx-prompt-builder",
      icon: "pi pi-sitemap",
      title: "gx Prompt Builder",
      tooltip: "プロンプト素材を探す",
      type: "custom",
      render: (el) => {
        el.innerHTML = "";
        const body = h("div", { class: "pb-body" });
        let tm;
        // 検索語があれば検索結果、なければ木を表示
        const show = () => { if (search.value.trim()) return renderSearch(root, body, search.value); HL = []; return renderTree(root, body); };
        const search = h("input", {
          type: "search", placeholder: "検索（スペースで区切ると全部を含むもの）",
          oninput: () => { clearTimeout(tm); tm = setTimeout(show, 300); }
        });
        const root = h("div", { class: "pb-root", style: "position:relative" },
          h("div", { class: "pb-head" }, search,
            h("button", { class: "pb-btn", title: "開いている階層をすべて閉じる", onclick: () => { openSet.clear(); saveOpen(); renderTree(root, body); } }, "全部閉じる"),
            h("button", { class: "pb-btn", title: "ファイルを読み直す", onclick: () => renderTree(root, body) }, "↻")),
          body, h("div", { class: "pb-toast" }));
        el.append(root);
        // 完成文の保存・削除のあとに、見ていた位置のまま表示を新しくする
        (window.GxPromptBuilder = window.GxPromptBuilder || {}).promptsChanged = async () => {
          if (!root.isConnected) return;
          const top = body.scrollTop;
          await show();
          setTimeout(() => { body.scrollTop = top; }, 200);
        };
        renderTree(root, body);
      },
    });
  },
});
