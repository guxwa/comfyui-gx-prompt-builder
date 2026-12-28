# -*- coding: utf-8 -*-
"""
Prompt Builder の「欄」ノード
前の欄から受け取った文の後ろに、この欄で選んだ項目をつなげて、次へ渡す
"""
import json
import random
import re

from . import pb_data, pb_i18n, pb_pick


def _clean(t):
    # 前後の空白・カンマ・改行を取る
    return (t or "").strip().strip(",").strip()


class GxPromptSection:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                # 欄の中身(画面で編集する。JSONで保存される)
                "items": ("GXPB_ITEMS", {"default": "[]"}),
            },
            "optional": {
                # 前の欄からの文
                "text_in": ("STRING", {"forceInput": True}),
            },
        }

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("text",)
    FUNCTION = "build"
    CATEGORY = "gx/Prompt Builder"
    DESCRIPTION = "Adds the lines of this section after the text from the previous node."

    def build(self, items="[]", text_in=None):
        try:
            data = json.loads(items) if isinstance(items, str) else (items or [])
        except Exception:
            data = []
        parts = [_clean(text_in)] if _clean(text_in) else []
        for it in data:
            if isinstance(it, dict) and it.get("on", True) and _clean(it.get("text")):
                parts.append(_clean(it.get("text")))
        return (", ".join(parts),)


def _on(items):
    """オンで、中身のある項目"""
    return [it for it in items or [] if isinstance(it, dict) and it.get("on", True) and _clean(it.get("text"))]


def _items_text(items):
    return ", ".join(_clean(it["text"]) for it in _on(items))


_END = re.compile(r"[.!?。！？…:;][\"'”’)」』]*$")  # 文の終わり


def join_prose(parts):
    """文章としてつなぐ。終わりの記号がないものにはピリオドを足し、空白でつなぐ"""
    out = [_clean(p) for p in parts]
    return " ".join(p if _END.search(p) else p + "." for p in out if p)


def _items_prose(items):
    """1つの欄の中：語句はカンマで、文(終わりの記号があるもの)は空白でつなぐ"""
    out = ""
    for it in _on(items):
        out += (" " if _END.search(out) else ", ") * bool(out) + _clean(it["text"])
    return out


class GxPromptBuilder:
    """欄をまとめた1ノード版。欄ごとに『ネガティブ』の印があり、ポジとネガに分けて出力する"""

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "sections": ("GXPB_SECTIONS", {"default": "{}"}),
            },
            "optional": {
                "positive_in": ("STRING", {"forceInput": True}),
                "negative_in": ("STRING", {"forceInput": True}),
            },
        }

    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("positive", "negative")
    FUNCTION = "build"
    CATEGORY = "gx/Prompt Builder"
    DESCRIPTION = "Build a prompt from free sections and output positive and negative text."

    def build(self, sections="{}", positive_in=None, negative_in=None):
        try:
            data = json.loads(sections) if isinstance(sections, str) else (sections or {})
        except Exception:
            data = {}
        secs = data.get("sections", []) if isinstance(data, dict) else []
        prose = isinstance(data, dict) and data.get("style") == "prose"  # つなぎ方が「文章」
        pos = [_clean(positive_in)] + [(_items_prose if prose else _items_text)(s.get("items")) for s in secs if not s.get("neg")]
        neg = [_clean(negative_in)] + [_items_text(s.get("items")) for s in secs if s.get("neg")]
        neg_text = ", ".join(n for n in neg if n)
        # 後ろの Negative Wildcard Processor は <! !> の中身を空白でつなぐため、
        # 最後にカンマを付けて、タグがくっつかないようにする
        if neg_text:
            neg_text += ", "
        return (join_prose(pos) if prose else ", ".join(p for p in pos if p), neg_text)


# ---------- 用途別のノード ----------
def _sections(data):
    try:
        d = json.loads(data) if isinstance(data, str) else (data or {})
    except Exception:
        d = {}
    return [s for s in d.get("sections", []) if isinstance(s, dict)] if isinstance(d, dict) else []


def split_tags(text):
    """カンマで分ける。( ) { } [ ] < > の中のカンマでは分けない"""
    out, buf, depth = [], "", 0
    for i, c in enumerate(text):
        if c in "([{<" and text[i - 1:i] != "\\":
            depth += 1
        elif c in ")]}>" and text[i - 1:i] != "\\":
            depth = max(0, depth - 1)
        if c == "," and not depth:
            out.append(buf)
            buf = ""
        else:
            buf += c
    return [t.strip() for t in out + [buf] if t.strip()]


def unique_tags(text):
    """同じタグの2つ目からを消す(大文字と小文字、_ と空白の違いは同じとみなす)"""
    seen, out = set(), []
    for t in split_tags(text):
        k = re.sub(r"[_\s]+", " ", t).lower()
        if k not in seen:
            seen.add(k)
            out.append(t)
    return ", ".join(out)


def weighted(it):
    """強さを付けた文。1なら、そのまま"""
    t, w = _clean(it["text"]), it.get("w")
    return f"({t}:{round(w, 2):g})" if isinstance(w, (int, float)) and round(w, 2) != 1 else t


_LINKS = {
    "positive_in": ("STRING", {"forceInput": True}),
    "negative_in": ("STRING", {"forceInput": True}),
}


class GxTagPrompt:
    """タグ用：選んだ言葉を、強さを付けてそのまま出す"""

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"tags": ("GXPB_TAGS", {"default": "{}"}),
                             "unique": ("BOOLEAN", {"default": True, "label_on": "remove", "label_off": "keep", "tooltip": "Removes the later one when the same tag appears twice"})},
                "optional": _LINKS}

    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("positive", "negative")
    FUNCTION = "build"
    CATEGORY = "gx/Prompt Builder"
    DESCRIPTION = "Outputs the chosen tags as they are, with a weight per row. Nothing is randomized."

    def build(self, tags="{}", unique=True, positive_in=None, negative_in=None):
        out = []
        for neg, up in ((False, positive_in), (True, negative_in)):
            t = [_clean(up)] + [weighted(it) for s in _sections(tags) if bool(s.get("neg")) == neg for it in _on(s.get("items"))]
            t = ", ".join(x for x in t if x)
            out.append(unique_tags(t) if unique else t)
        return tuple(out)


_SEED = ("INT", {"default": 0, "min": 0, "max": 0xffffffffffffffff, "control_after_generate": True,
                 "tooltip": "The same number gives the same result"})


class GxWildcardPrompt:
    """ワイルドカード用：分類からランダムに選んで、展開した文を出す"""

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"wildcards": ("GXPB_WILD", {"default": "{}"}), "seed": _SEED}, "optional": _LINKS}

    RETURN_TYPES = ("STRING", "STRING")
    RETURN_NAMES = ("positive", "negative")
    FUNCTION = "build"
    CATEGORY = "gx/Prompt Builder"
    DESCRIPTION = "Expands wildcards in this node, including those in text from connected nodes."

    @classmethod
    def IS_CHANGED(cls, **_kw):
        return pb_data.files_sign()  # ファイルを直したら、同じ番号でも作り直す

    def build(self, wildcards="{}", seed=0, positive_in=None, negative_in=None):
        rng = random.Random(seed)
        idx = pb_data._wildcard_index()
        side = {}
        for neg, up in ((False, positive_in), (True, negative_in)):
            parts = [pb_data.expand(_clean(up), rng, idx)] if _clean(up) else []
            for s in _sections(wildcards):
                if bool(s.get("neg")) == neg:
                    parts += [pb_data.expand_n(_clean(it["text"]), it.get("n"), rng, idx) for it in _on(s.get("items"))]
            side[neg] = ", ".join(p for p in map(_clean, parts) if p)
        pos, neg = pb_data.split_neg(side[False], side[True])
        return {"ui": {"gx_pos": [pos], "gx_neg": [neg]}, "result": (pos, neg)}


class GxSavedPrompt:
    """完成文用：保存した完成文を、固定・順番・ランダムで出す"""

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"pick": ("GXPB_PICK", {"default": "{}"}), "seed": _SEED,
                             "expand": ("BOOLEAN", {"default": True, "label_on": "on", "label_off": "off", "tooltip": "Expands wildcards inside the saved prompt"})}}

    RETURN_TYPES = ("STRING", "STRING", "STRING")
    RETURN_NAMES = ("positive", "negative", "name")
    FUNCTION = "build"
    CATEGORY = "gx/Prompt Builder"
    DESCRIPTION = "Outputs a saved prompt: fixed, in order, or random."

    @classmethod
    def IS_CHANGED(cls, **_kw):
        return pb_data.files_sign() + pb_pick.fav_sign()

    def build(self, pick="{}", seed=0, expand=True):
        try:
            d = json.loads(pick) if isinstance(pick, str) else (pick or {})
        except Exception:
            d = {}
        try:
            r = pb_pick.choose(d, seed)
        except ValueError as e:
            raise ValueError(pb_i18n.tr(str(e))) from None
        pos, neg = saved_text(r["prompt"])
        if expand:
            rng, idx = random.Random(seed), pb_data._wildcard_index()
            pos, neg = pb_data.expand(pos, rng, idx), pb_data.expand(neg, rng, idx)
        pos, neg = pb_data.split_neg(pos, neg)
        return {"ui": {"gx_pos": [pos], "gx_neg": [neg], "gx_name": [r["name"]]}, "result": (pos, neg, r["name"])}


def saved_text(o):
    """完成文を、ポジとネガの文にする"""
    secs, prose = pb_data.prompt_sections(o), pb_data.prompt_style(o) == "prose"
    pos = [(_items_prose if prose else _items_text)(s["items"]) for s in secs if not s["neg"]]
    neg = [_items_text(s["items"]) for s in secs if s["neg"]]
    return join_prose(pos) if prose else ", ".join(p for p in pos if p), ", ".join(n for n in neg if n)


NODE_CLASS_MAPPINGS = {"GxPromptBuilder": GxPromptBuilder, "GxTagPrompt": GxTagPrompt, "GxWildcardPrompt": GxWildcardPrompt,
                       "GxSavedPrompt": GxSavedPrompt, "GxPromptSection": GxPromptSection}
NODE_DISPLAY_NAME_MAPPINGS = {"GxPromptBuilder": "gx Prompt Builder", "GxTagPrompt": "gx Tag Prompt",
                              "GxWildcardPrompt": "gx Wildcard Prompt",
                              "GxSavedPrompt": "gx Saved Prompt", "GxPromptSection": "gx Prompt Section"}
