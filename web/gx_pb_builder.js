// ComfyUI Prompt Builder - 欄をまとめた1ノード版(欄は＋で追加、名前は変更可、ネガティブ欄あり)
import { app } from "../../scripts/app.js";
import { h, sectionBox, previewBox, itemsText, itemsProse, upstreamText, joinParts, joinProse, notifyChanged, autoFit, openSavePrompt, openTemplates, askConfirm, tr } from "./gx_pb_common.js";

// 新しく置いたときの欄（ひな形は templates.default.json と自分のファイルから読む）
const firstSections = () => [[tr("ポジティブ"), false], [tr("ネガティブ"), true]].map(([name, neg]) => ({ name, neg, items: [] }));

function multiWidget(node, inputName) {
  let state = { sections: firstSections() }; // style："prose" なら文章としてつなぐ
  let meta = null; // 最後に呼び出した・保存した完成文の名前と分類
  const wrap = h("div", { class: "pbs-wrap" });
  const scroll = h("div", { class: "pbs-scroll" });
  const boxes = [];
  const isProse = () => state.style === "prose";
  // ネガは文章のときも、カンマでつなぐ
  const own = (neg) => {
    const secs = state.sections.filter((s) => !!s.neg === neg);
    return !neg && isProse() ? joinProse(secs.map((s) => itemsProse(s.items))) : joinParts(secs.map((s) => itemsText(s.items)));
  };
  const prev = previewBox(node, () => ({
    upPos: upstreamText(node, "positive_in"), ownPos: own(false),
    upNeg: upstreamText(node, "negative_in"), ownNeg: own(true),
    hasNeg: true, prose: isProse(),
  }));

  const move = (i, d) => { const j = i + d; if (j < 0 || j >= state.sections.length) return; const [s] = state.sections.splice(i, 1); state.sections.splice(j, 0, s); build(); notifyChanged(node); };
  const remove = async (i) => {
    const s = state.sections[i];
    if (s.items.length && !(await askConfirm(tr("欄の削除"), tr`この欄を削除しますか？（中の${s.items.length}件も消えます）`, "delete", [s.name]))) return;
    const k = state.sections.indexOf(s); // 確認中に並びが変わっても、選んだ欄だけを消す
    if (k < 0) return;
    state.sections.splice(k, 1); build(); notifyChanged(node); };
  const addSection = (neg) => { state.sections.push({ name: neg ? tr("ネガティブ") : tr`欄${state.sections.length + 1}`, neg, items: [] }); build(); notifyChanged(node); };

  function build() {
    scroll.innerHTML = ""; boxes.length = 0;
    state.sections.forEach((s, i) => {
      const box = sectionBox(node, s, {
        extraButtons: [
          h("button", { class: "pbs-btn", title: tr("上へ"), onclick: (e) => { e.stopPropagation(); move(i, -1); } }, "↑"),
          h("button", { class: "pbs-btn", title: tr("下へ"), onclick: (e) => { e.stopPropagation(); move(i, 1); } }, "↓"),
          h("button", { class: "pbs-btn", title: tr("この欄を削除"), onclick: (e) => { e.stopPropagation(); remove(i); } }, "✕"),
        ],
      });
      boxes.push(box); scroll.append(box);
    });
    prev.refresh();
    fit?.schedule();
  }
  // 欄の追加は、いつも見える上の帯に置く
  const applyTemplate = async (t) => {
    if (state.sections.some((s) => s.items.length) && !(await askConfirm(tr("ひな形で作り直す"), tr("欄を作り直します。今の欄の中身は消えます。よろしいですか？"), "overwrite", [t.name]))) return;
    state.sections = JSON.parse(JSON.stringify(t.sections));
    setStyle(t.style); meta = null;
    build(); boxes[0]?._makeTarget(); notifyChanged(node);
  };
  const tplBtn = h("button", { class: "pbs-btn", title: tr("ひな形を使う・保存する・編集する"), onclick: () => openTemplates(tplBtn, () => ({ sections: state.sections, style: state.style }), applyTemplate) }, tr("ひな形▾"));
  // つなぎ方：タグ（カンマ） / 文章（ピリオドと空白）
  const styleBtn = h("button", { class: "pbs-btn", title: tr("欄のつなぎ方を切り替える\nタグ：カンマでつなぐ（Illustrious・Animaなど）\n文章：文としてつなぐ（Krea 2・Z-Imageなど）"), onclick: () => { setStyle(isProse() ? "tags" : "prose"); prev.refresh(); fit.schedule(); notifyChanged(node); } });
  const setStyle = (v) => { if (v === "prose") state.style = "prose"; else delete state.style; styleBtn.textContent = isProse() ? tr("つなぎ：文章") : tr("つなぎ：タグ"); };
  setStyle();
  const toolbar = h("div", { class: "pbs-foot" }, h("span", { class: "lbl" }, tr("欄を追加：")),
    h("button", { class: "pbs-btn", title: tr("ポジティブの欄を追加"), onclick: () => addSection(false) }, tr("＋ポジ欄")),
    h("button", { class: "pbs-btn", title: tr("ネガティブの欄を追加"), onclick: () => addSection(true) }, tr("＋ネガ欄")), tplBtn, styleBtn,
    h("button", { class: "pbs-btn", title: tr("全部の欄を、ネガとオン／オフも含めて Prompts に保存"), onclick: (e) => openSavePrompt(e.currentTarget, JSON.parse(JSON.stringify(state.sections)), { ...meta, style: state.style }, (m) => { meta = m; }) }, tr("完成文として保存")));
  wrap.append(toolbar, scroll, prev.el);
  // 中身に合わせた高さ(最大760px。超えたら欄の部分だけスクロール)
  const fit = autoFit(node, wrap, scroll, 760);

  node._pbOutput = (slot, depth) => {
    const neg = slot === 1;
    const up = upstreamText(node, neg ? "negative_in" : "positive_in", depth);
    return (!neg && isProse() ? joinProse : joinParts)([up || "", own(neg)]);
  };
  // 完成文を欄の構成ごと入れる（中身があるときは、消えることを確認する）
  node._pbLoad = async (sections, m) => {
    if (state.sections.some((s) => s.items.length) && !(await askConfirm(tr("完成文の呼び出し"), tr("今の欄の中身は消えて、選んだ完成文に置き換わります。よろしいですか？"), "overwrite", m?.name ? [m.name] : undefined))) return false;
    // 元のデータと切り離すため、写しを作って入れる
    state.sections = JSON.parse(JSON.stringify(sections));
    meta = m || null;
    setStyle(m?.style);
    build(); boxes[0]?._makeTarget(); notifyChanged(node);
    return true;
  };
  node._pbGet = () => ({ sections: JSON.parse(JSON.stringify(state.sections)), style: state.style });
  node._pbRefresh = () => { boxes.forEach((b) => b._render()); prev.refresh(); fit.schedule(); };

  const widget = node.addDOMWidget(inputName, "GXPB_SECTIONS", wrap, {
    getValue: () => JSON.stringify(state),
    setValue: (v) => {
      try { const d = typeof v === "string" ? JSON.parse(v || "{}") : v; if (d && Array.isArray(d.sections)) state = d; } catch { }
      setStyle(state.style); build();
    },
    getMinHeight: () => fit.height(),
    getMaxHeight: () => fit.height(),
  });
  build();
  fit.schedule();
  return { widget };
}

app.registerExtension({
  name: "gx.PromptBuilder.Builder",
  getCustomWidgets() {
    return { GXPB_SECTIONS: (node, inputName) => multiWidget(node, inputName) };
  },
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "GxPromptBuilder") return;
    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      onCreated?.apply(this, arguments);
      if (!this.size || this.size[0] < 420) this.size = [460, 500];
    };
    const onConn = nodeType.prototype.onConnectionsChange;
    nodeType.prototype.onConnectionsChange = function () {
      onConn?.apply(this, arguments);
      window.GxPromptBuilder?.refreshAll?.();
    };
  },
});
