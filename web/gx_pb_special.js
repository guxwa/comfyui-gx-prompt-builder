// ComfyUI Prompt Builder - 用途別のノード（タグ用・ワイルドカード用・完成文用）
import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { h, sectionBox, previewBox, upstreamText, joinParts, clean, rich, notifyChanged, autoFit, postJSON, tr, trRes, lang } from "./gx_pb_common.js";

const PB = window.GxPromptBuilder;
const wid = (node, name) => node.widgets?.find((w) => w.name === name);

// ---------- タグの処理（pb_nodes.py と同じ決まり） ----------
// カンマで分ける。( ) { } [ ] < > の中のカンマでは分けない
export function splitTags(text) {
  const out = []; let buf = "", depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], esc = text[i - 1] === "\\";
    if ("([{<".includes(c) && !esc) depth++;
    else if (")]}>".includes(c) && !esc) depth = Math.max(0, depth - 1);
    if (c === "," && !depth) { out.push(buf); buf = ""; } else buf += c;
  }
  return [...out, buf].map((t) => t.trim()).filter(Boolean);
}
export function uniqueTags(text) {
  const seen = new Set();
  return splitTags(text).filter((t) => { const k = t.replace(/[_\s]+/g, " ").toLowerCase(); return !seen.has(k) && seen.add(k); }).join(", ");
}
export const weighted = (it) => (typeof it.w === "number" && +it.w.toFixed(2) !== 1 ? `(${clean(it.text)}:${+it.w.toFixed(2)})` : clean(it.text));
const onItems = (s) => s.items.filter((x) => x.on !== false && clean(x.text));

// 実行したあとに、実際に出した文を表示する
function outBox(node) {
  const el = h("div", { class: "pbs-out", style: "display:none" });
  const base = node.onExecuted;
  node.onExecuted = function (m) {
    base?.apply(this, arguments);
    if (!m?.gx_pos) return;
    const pos = m.gx_pos[0] || "", neg = m.gx_neg?.[0] || "";
    el.innerHTML = ""; el.style.display = "";
    el.append(h("div", { class: "lbl" }, tr`前回の出力${m.gx_name ? tr`：${m.gx_name[0]}` : ""}`), h("div", {}, tr("ポジ："), rich(pos)));
    if (neg) el.append(h("div", { class: "neg" }, tr("ネガ："), neg));
    const left = [...new Set(`${pos} ${neg}`.match(/__[^_\s][^\s]*?__/g) || [])];
    if (left.length) el.append(h("div", { class: "warn" }, tr`見つからないワイルドカード：${left.join(tr("、"))}`));
    node._pbDone?.();
  };
  return el;
}

// ---------- タグ用・ワイルドカード用（ポジとネガの2欄） ----------
const NUM = {
  tag: { key: "w", def: 1, min: 0.1, max: 3, step: 0.05, title: "強さ（1が普通）" },
  wild: { key: "n", def: 1, min: 1, max: 20, step: 1, title: "この行から選ぶ数" },
};
function listWidget(node, inputName, type, kind) {
  const blank = () => ({ sections: [{ name: tr("ポジティブ"), neg: false, items: [] }, { name: tr("ネガティブ"), neg: true, items: [] }] });
  let state = blank();
  const wrap = h("div", { class: "pbs-wrap" }), scroll = h("div", { class: "pbs-scroll" });
  let boxes = [];
  // 画面上の出力（ワイルドカードは展開前の形）
  const text = (neg, up) => {
    const rows = state.sections.filter((s) => !!s.neg === neg).flatMap(onItems).map(kind === "tag" ? weighted : (x) => clean(x.text));
    const t = joinParts([up || "", ...rows]);
    return kind === "tag" && wid(node, "unique")?.value !== false ? uniqueTags(t) : t;
  };
  const prev = previewBox(node, () => {
    const upPos = upstreamText(node, "positive_in"), upNeg = upstreamText(node, "negative_in");
    // 前の文と合わせて重複を消すので、まとめて1つの文として見せる
    return { upPos: upPos === null ? null : "", ownPos: text(false, upPos), upNeg: upNeg === null ? null : "", ownNeg: text(true, upNeg), hasNeg: true };
  });
  const out = kind === "wild" ? outBox(node) : null;
  wrap.append(scroll, prev.el); if (out) wrap.append(out);
  const fit = autoFit(node, wrap, scroll, 620);
  const build = () => {
    scroll.innerHTML = "";
    boxes = state.sections.map((s) => sectionBox(node, s, { fixedName: true, num: NUM[kind] }));
    scroll.append(...boxes); prev.refresh(); fit.schedule();
  };
  node._pbDone = () => fit.schedule();
  node._pbOutput = (slot, depth) => text(slot === 1, upstreamText(node, slot === 1 ? "negative_in" : "positive_in", depth));
  node._pbRefresh = () => { boxes.forEach((b) => b._render()); prev.refresh(); fit.schedule(); };
  const widget = node.addDOMWidget(inputName, type, wrap, {
    getValue: () => JSON.stringify(state),
    setValue: (v) => {
      let d; try { d = typeof v === "string" ? JSON.parse(v || "{}") : v; } catch { }
      state = Array.isArray(d?.sections) && d.sections.length ? d : blank();
      build();
    },
    getMinHeight: () => fit.height(), getMaxHeight: () => fit.height(),
  });
  build();
  // 「重複」の切り替えも、すぐプレビューに出す
  setTimeout(() => { const u = wid(node, "unique"); if (u) { u.label = tr("同じタグ"); Object.assign(u.options, { on: tr("消す"), off: tr("そのまま") }); const cb = u.callback; u.callback = function () { cb?.apply(this, arguments); notifyChanged(node); }; } }, 0);
  return { widget };
}

// ---------- 完成文用 ----------
const MODES = { fixed: "固定（選んだ1つ）", order: "順番（1枚ごとに次へ）", random: "ランダム" };
const AFTER = { fixed: "fixed", order: "increment", random: "randomize" }; // 生成したあとの番号の動き
function pickWidget(node, inputName) {
  let d = { mode: "fixed" }, places = [], last = null, sample = false; // sample：自分のフォルダになく、付属の見本を使っている
  const wrap = h("div", { class: "pbs-wrap" }), scroll = h("div", { class: "pbs-scroll" });
  const place = h("select", { class: "pbs-btn" }), mode = h("select", { class: "pbs-btn" }, Object.entries(MODES).map(([k, v]) => h("option", { value: k }, tr(v))));
  const name = h("select", { class: "pbs-btn" }), nameLbl = h("span", {}, tr("完成文")), show = h("div", { class: "pbs-out", style: "border:none;max-height:180px" });
  scroll.append(h("div", { class: "pbs-pick" }, h("span", {}, tr("グループ")), place, h("span", {}, tr("選び方")), mode, nameLbl, name), show);
  const out = outBox(node);
  wrap.append(scroll, out);
  const fit = autoFit(node, wrap, scroll, 480);
  const keyOf = (p) => (p.fav ? "★" : JSON.stringify([p.root, p.file, p.path || []]));
  const seed = () => Number(wid(node, "seed")?.value) || 0;

  async function loadPlaces() {
    const r = trRes(await (await api.fetchApi(`/gx_prompt_builder/places?lang=${lang()}`)).json());
    places = [{ fav: true, count: r.fav }, ...r.places];
    drawPlaces();
  }
  function drawPlaces() {
    const cur = d.fav || d.file ? keyOf(d) : "";
    place.innerHTML = "";
    if (!cur) place.append(h("option", { value: "" }, tr("場所を選んでください")));
    for (const p of places) place.append(h("option", { value: keyOf(p) }, p.fav ? tr`★ お気に入り（${p.count}）` : tr`${"　".repeat(p.path.length)}${p.path.at(-1) ?? p.file.replace(/\.ya?ml$/i, "")}（${p.count}）`));
    if (cur && !places.some((p) => keyOf(p) === cur)) place.append(h("option", { value: cur }, sample ? tr`${d.path?.at(-1) ?? d.file.replace(/\.ya?ml$/i, "")}（付属のサンプル）` : tr("（見つかりません）")));
    place.value = cur;
  }
  let turn = 0;
  async function refresh() {
    const my = ++turn; // 続けて変えたときは、最後の結果だけを使う
    mode.value = d.mode;
    const fixed = d.mode === "fixed";
    name.style.display = nameLbl.style.display = fixed ? "" : "none";
    if (!d.fav && !d.file) { show.textContent = tr("場所と完成文を選んでください"); last = null; fit.schedule(); return; }
    let r; try { r = await postJSON("/gx_prompt_builder/pick", { pick: d, seed: seed() }); } catch (e) { r = { names: [], error: e.message }; }
    if (my !== turn) return;
    sample = !d.fav && d.file === "sample-prompts.yaml" && r.names.length > 0; drawPlaces();
    if (fixed) {
      const cur = JSON.stringify(d.name || []);
      name.innerHTML = "";
      if (!r.names.some((n) => JSON.stringify(n) === cur)) name.append(h("option", { value: "" }, d.name ? tr("（見つかりません）") : tr("選んでください")));
      for (const n of r.names) name.append(h("option", { value: JSON.stringify(n) }, n.map((x) => x.replace(/\.ya?ml$/i, "")).join(" / ")));
      name.value = r.names.some((n) => JSON.stringify(n) === cur) ? cur : "";
    }
    last = r.error ? null : r;
    show.innerHTML = "";
    if (r.error) show.append(h("div", { class: fixed && !d.name ? "lbl" : "warn" }, fixed && !d.name ? tr("完成文を選んでください") : r.error));
    else {
      show.append(h("div", { class: "lbl" }, fixed ? tr("中身") : tr`次に出るもの：${r.name}（${r.count}件中 ${r.index + 1}番目）`), h("div", {}, tr("ポジ："), rich(r.pos)));
      if (r.neg) show.append(h("div", { class: "neg" }, tr("ネガ："), rich(r.neg)));
    }
    PB.refreshAll?.(); fit.schedule();
  }
  const changed = () => { node.setDirtyCanvas?.(true, true); refresh(); };
  const setMode = (m) => {
    d.mode = m;
    const c = wid(node, "control_after_generate"); if (c) c.value = AFTER[m];
  };
  place.addEventListener("pointerdown", () => { loadPlaces(); }); // 開くたびに、新しい一覧にする
  place.addEventListener("change", () => {
    const p = places.find((x) => keyOf(x) === place.value); if (!p) return;
    d = p.fav ? { mode: d.mode, fav: true } : { mode: d.mode, root: p.root, file: p.file, path: p.path };
    changed();
  });
  mode.addEventListener("change", () => { setMode(mode.value); changed(); });
  name.addEventListener("change", () => { if (name.value) { d.name = JSON.parse(name.value); changed(); } });
  // サイドバーの「呼び出す」で、固定の完成文として選ぶ
  node._pbPick = (meta) => { d = { root: meta.src.root, file: meta.src.file, path: meta.src.path, name: [meta.name] }; setMode("fixed"); drawPlaces(); changed(); };
  wrap.addEventListener("pointerdown", () => PB.setTarget({ node, el: wrap }));
  node._pbOutput = (slot) => (slot === 2 ? last?.name : slot === 1 ? last?.neg : last?.pos) ?? null;
  node._pbDone = () => { refresh(); };

  const widget = node.addDOMWidget(inputName, "GXPB_PICK", wrap, {
    getValue: () => JSON.stringify(d),
    setValue: (v) => { try { const x = typeof v === "string" ? JSON.parse(v || "{}") : v; d = { mode: "fixed", ...x }; } catch { } drawPlaces(); refresh(); },
    getMinHeight: () => fit.height(), getMaxHeight: () => fit.height(),
  });
  drawPlaces(); loadPlaces().catch(() => { }); refresh();
  setTimeout(() => { const e = wid(node, "expand"); if (e) { e.label = tr("ワイルドカード展開"); Object.assign(e.options, { on: tr("する"), off: tr("しない") }); } const s = wid(node, "seed"); if (s) { const cb = s.callback; s.callback = function () { cb?.apply(this, arguments); refresh(); }; } }, 0);
  return { widget };
}

app.registerExtension({
  name: "gx.PromptBuilder.Special",
  getCustomWidgets() {
    return {
      GXPB_TAGS: (node, n) => listWidget(node, n, "GXPB_TAGS", "tag"),
      GXPB_WILD: (node, n) => listWidget(node, n, "GXPB_WILD", "wild"),
      GXPB_PICK: (node, n) => pickWidget(node, n),
    };
  },
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (!["GxTagPrompt", "GxWildcardPrompt", "GxSavedPrompt"].includes(nodeData.name)) return;
    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      onCreated?.apply(this, arguments);
      if (!this.size || this.size[0] < 420) this.size = [460, 420];
    };
    const onConn = nodeType.prototype.onConnectionsChange;
    nodeType.prototype.onConnectionsChange = function () { onConn?.apply(this, arguments); window.GxPromptBuilder?.refreshAll?.(); };
  },
});
