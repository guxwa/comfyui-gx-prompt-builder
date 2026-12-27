// ComfyUI Prompt Builder - 欄をまとめた1ノード版(欄は＋で追加、名前は変更可、ネガティブ欄あり)
import { app } from "../../scripts/app.js";
import { h, sectionBox, previewBox, itemsText, upstreamText, joinParts, notifyChanged, autoFit, openSavePrompt, askConfirm } from "./gx_pb_common.js";

// ひな形
const TEMPLATES = {
  "2欄（ポジ・ネガ）": [["ポジティブ", false], ["ネガティブ", true]],
  "3欄（主体・シーン・ライティング）＋ネガ": [["主体", false], ["シーン", false], ["ライティング", false], ["ネガティブ", true]],
  "5欄（品質・主体・構図・環境・詳細）＋ネガ": [["品質", false], ["主体", false], ["構図", false], ["環境", false], ["詳細", false], ["ネガティブ", true]],
};
const fromTemplate = (t) => TEMPLATES[t].map(([name, neg]) => ({ name, neg, items: [] }));

function multiWidget(node, inputName) {
  let state = { sections: fromTemplate("2欄（ポジ・ネガ）") };
  let meta = null; // 最後に呼び出した・保存した完成文の名前と分類
  const wrap = h("div", { class: "pbs-wrap" });
  const scroll = h("div", { class: "pbs-scroll" });
  const boxes = [];
  const own = (neg) => joinParts(state.sections.filter((s) => !!s.neg === neg).map((s) => itemsText(s.items)));
  const prev = previewBox(node, () => ({
    upPos: upstreamText(node, "positive_in"), ownPos: own(false),
    upNeg: upstreamText(node, "negative_in"), ownNeg: own(true),
    hasNeg: true,
  }));

  const move = (i, d) => { const j = i + d; if (j < 0 || j >= state.sections.length) return; const [s] = state.sections.splice(i, 1); state.sections.splice(j, 0, s); build(); notifyChanged(node); };
  const remove = async (i) => {
    const s = state.sections[i];
    if (s.items.length && !(await askConfirm("欄の削除", `この欄を削除しますか？（中の${s.items.length}件も消えます）`, "delete", [s.name]))) return;
    const k = state.sections.indexOf(s); // 確認中に並びが変わっても、選んだ欄だけを消す
    if (k < 0) return;
    state.sections.splice(k, 1); build(); notifyChanged(node); };
  const addSection = (neg) => { state.sections.push({ name: neg ? "ネガティブ" : `欄${state.sections.length + 1}`, neg, items: [] }); build(); notifyChanged(node); };

  function build() {
    scroll.innerHTML = ""; boxes.length = 0;
    state.sections.forEach((s, i) => {
      const box = sectionBox(node, s, {
        extraButtons: [
          h("button", { class: "pbs-btn", title: "上へ", onclick: (e) => { e.stopPropagation(); move(i, -1); } }, "↑"),
          h("button", { class: "pbs-btn", title: "下へ", onclick: (e) => { e.stopPropagation(); move(i, 1); } }, "↓"),
          h("button", { class: "pbs-btn", title: "この欄を削除", onclick: (e) => { e.stopPropagation(); remove(i); } }, "✕"),
        ],
      });
      boxes.push(box); scroll.append(box);
    });
    prev.refresh();
    fit?.schedule();
  }
  // 欄の追加は、いつも見える上の帯に置く
  const sel = h("select", { class: "pbs-btn", title: "ひな形で欄を作り直す" }, h("option", { value: "" }, "ひな形…"), ...Object.keys(TEMPLATES).map((k) => h("option", { value: k }, k)));
  sel.addEventListener("change", async () => {
    const key = sel.value; sel.value = "";
    if (!key) return;
    const hasItems = state.sections.some((s) => s.items.length);
    if (!hasItems || await askConfirm("ひな形で作り直す", "欄を作り直します。今の欄の中身は消えます。よろしいですか？", "overwrite", [key])) { state.sections = fromTemplate(key); build(); notifyChanged(node); }
  });
  const toolbar = h("div", { class: "pbs-foot" }, h("span", { class: "lbl" }, "欄を追加："),
    h("button", { class: "pbs-btn", title: "ポジティブの欄を追加", onclick: () => addSection(false) }, "＋ポジ欄"),
    h("button", { class: "pbs-btn", title: "ネガティブの欄を追加", onclick: () => addSection(true) }, "＋ネガ欄"), sel,
    h("button", { class: "pbs-btn", title: "全部の欄を、ネガとオン／オフも含めて Prompts に保存", onclick: (e) => openSavePrompt(e.currentTarget, JSON.parse(JSON.stringify(state.sections)), meta, (m) => { meta = m; }) }, "完成文として保存"));
  wrap.append(toolbar, scroll, prev.el);
  // 中身に合わせた高さ(最大760px。超えたら欄の部分だけスクロール)
  const fit = autoFit(node, wrap, scroll, 760);

  node._pbOutput = (slot, depth) => {
    const neg = slot === 1;
    const up = upstreamText(node, neg ? "negative_in" : "positive_in", depth);
    return joinParts([up || "", own(neg)]);
  };
  // 完成文を欄の構成ごと入れる（中身があるときは、消えることを確認する）
  node._pbLoad = async (sections, m) => {
    if (state.sections.some((s) => s.items.length) && !(await askConfirm("完成文の呼び出し", "今の欄の中身は消えて、選んだ完成文に置き換わります。よろしいですか？", "overwrite", m?.name ? [m.name] : undefined))) return false;
    // 元のデータと切り離すため、写しを作って入れる
    state.sections = JSON.parse(JSON.stringify(sections));
    meta = m || null;
    build(); boxes[0]?._makeTarget(); notifyChanged(node);
    return true;
  };
  node._pbRefresh = () => { boxes.forEach((b) => b._render()); prev.refresh(); fit.schedule(); };

  const widget = node.addDOMWidget(inputName, "GXPB_SECTIONS", wrap, {
    getValue: () => JSON.stringify(state),
    setValue: (v) => {
      try { const d = typeof v === "string" ? JSON.parse(v || "{}") : v; if (d && Array.isArray(d.sections)) state = d; } catch { }
      build();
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
