# -*- coding: utf-8 -*-
"""
Prompt Builder の「欄」ノード
前の欄から受け取った文の後ろに、この欄で選んだ項目をつなげて、次へ渡す
"""
import json
import re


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
    DESCRIPTION = "前の欄の文に、この欄の項目をつなげて次へ渡します。"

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


def _items_text(items):
    return ", ".join(_clean(it.get("text")) for it in items or []
                     if isinstance(it, dict) and it.get("on", True) and _clean(it.get("text")))


_END = re.compile(r"[.!?。！？…:;][\"'”’)」』]*$")  # 文の終わり


def join_prose(parts):
    """文章としてつなぐ。終わりの記号がないものにはピリオドを足し、空白でつなぐ"""
    out = [_clean(p) for p in parts]
    return " ".join(p if _END.search(p) else p + "." for p in out if p)


def _items_prose(items):
    """1つの欄の中：語句はカンマで、文(終わりの記号があるもの)は空白でつなぐ"""
    out = ""
    for it in items or []:
        t = _clean(it.get("text")) if isinstance(it, dict) and it.get("on", True) else ""
        if t:
            out += (" " if _END.search(out) else ", ") * bool(out) + t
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
    DESCRIPTION = "欄ごとに項目を選び、ポジティブとネガティブの文を出力します。"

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


NODE_CLASS_MAPPINGS = {"GxPromptSection": GxPromptSection, "GxPromptBuilder": GxPromptBuilder}
NODE_DISPLAY_NAME_MAPPINGS = {"GxPromptSection": "gx Prompt Section（欄）", "GxPromptBuilder": "gx Prompt Builder（まとめ）"}
