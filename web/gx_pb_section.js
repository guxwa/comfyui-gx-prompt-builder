// ComfyUI Prompt Builder - 「欄」ノード(1欄ずつつないで使う)
import { app } from "../../scripts/app.js";
import { h, sectionBox, previewBox, itemsText, upstreamText, joinParts, autoFit } from "./gx_pb_common.js";

function sectionWidget(node, inputName) {
  const sec = { name: "", items: [] };
  const wrap = h("div", { class: "pbs-wrap" });
  let box = null;
  let fit = null;
  const prev = previewBox(node, () => ({ upPos: upstreamText(node, "text_in"), ownPos: itemsText(sec.items), hasNeg: false }));
  const build = () => {
    wrap.innerHTML = "";
    box = sectionBox(node, sec, { hideName: true });
        const scroll = h("div", { class: "pbs-scroll" }, box);
    wrap.append(scroll, prev.el);
    prev.refresh();
    fit = autoFit(node, wrap, scroll, 380); fit.schedule();
  };
  // 画面上での出力(後ろのノードのプレビュー用)
  node._pbOutput = (slot, depth) => {
    const up = upstreamText(node, "text_in", depth);
    return joinParts([up || "", itemsText(sec.items)]);
  };
  node._pbRefresh = () => { box?._render(); prev.refresh(); fit?.schedule(); };


  const widget = node.addDOMWidget(inputName, "GXPB_ITEMS", wrap, {
    getValue: () => JSON.stringify(sec.items),
    setValue: (v) => { try { sec.items = (typeof v === "string" ? JSON.parse(v || "[]") : v) || []; } catch { sec.items = []; } build(); },
    getMinHeight: () => fit?.height() ?? 380,
    getMaxHeight: () => fit?.height() ?? 380,
  });
  build();
  return { widget };
}

app.registerExtension({
  name: "gx.PromptBuilder.Section",
  getCustomWidgets() {
    return { GXPB_ITEMS: (node, inputName) => sectionWidget(node, inputName) };
  },
  async beforeRegisterNodeDef(nodeType, nodeData) {
    if (nodeData.name !== "GxPromptSection") return;
    const onCreated = nodeType.prototype.onNodeCreated;
    nodeType.prototype.onNodeCreated = function () {
      onCreated?.apply(this, arguments);
      if (!this.size || this.size[0] < 360) this.size = [400, 300];
    };
    const onConn = nodeType.prototype.onConnectionsChange;
    nodeType.prototype.onConnectionsChange = function () {
      onConn?.apply(this, arguments);
      window.GxPromptBuilder?.refreshAll?.();
    };
  },
});
