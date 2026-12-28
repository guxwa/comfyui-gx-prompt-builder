// ComfyUI Prompt Builder - 画面の言葉の切り替え
// 日本語の文を鍵にして、i18n/<言語>.json の対訳を引く。日本語の表示も i18n/ja.json で変えられる（ない文は鍵のまま）。ComfyUI の言語設定に合わせる（対訳のない言語では英語）
import { app } from "../../scripts/app.js";

const LANGS = ["ja", "en", "zh", "zh-TW"];
const DICT = {};
await Promise.all(LANGS.map(async (l) => {
  try { DICT[l] = await (await fetch(new URL(`./i18n/${l}.json`, import.meta.url))).json(); } catch (e) { console.warn("[gx Prompt Builder] i18n", l, e); DICT[l] = {}; }
}));

export function lang() {
  let l;
  try { l = app.extensionManager?.setting?.get?.("Comfy.Locale") ?? app.ui?.settings?.getSettingValue?.("Comfy.Locale"); } catch { }
  l = l || navigator.language || "en";
  if (/^ja\b/i.test(l)) return "ja";
  if (/^zh-(TW|HK|MO|Hant)/i.test(l)) return "zh-TW";
  return /^zh/i.test(l) ? "zh" : "en";
}

const fill = (s, a) => s.replace(/\{(\d)\}/g, (_, i) => a[i] ?? "");
// tr("文") と tr`文${値}文` の両方の書き方で使える
export function tr(s, ...a) {
  const key = Array.isArray(s) ? s.reduce((o, x, i) => o + `{${i - 1}}` + x) : s;
  return fill(DICT[lang()][key] ?? key, a);
}

// サーバーから来た日本語の知らせを訳す。名前などが埋め込まれているため、{0} の所を何でもよい形にして照らし合わせる
let pats = null;
export function trMsg(m) {
  const d = DICT[lang()];
  if (typeof m !== "string") return m;
  if (d[m]) return d[m];
  pats ??= Object.keys(DICT.en).filter((k) => /\{\d\}/.test(k) && k.replace(/\{\d\}/g, "").length > 5)
    .map((k) => [k, new RegExp("^" + k.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "([\\s\\S]*?)") + "$")]);
  for (const [k, re] of pats) { const x = re.exec(m); if (x) return fill(d[k] ?? k, x.slice(1)); }
  return m;
}
export const trRes = (r) => { if (r?.error) r.error = trMsg(r.error); if (r?.warning) r.warning = trMsg(r.warning); return r; };
