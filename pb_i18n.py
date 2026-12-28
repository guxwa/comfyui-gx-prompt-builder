# -*- coding: utf-8 -*-
"""
生成中に出るエラー文を、画面の言葉に合わせる
画面のほうの言葉は web/gx_pb_i18n.js が、同じ対訳(web/i18n/*.json)を使って切り替える
"""
import json
import os

_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web", "i18n")
_lang = "en"


def set_lang(v):
    global _lang
    if v in ("ja", "en", "zh", "zh-TW"):
        _lang = v


def tr(text):
    if _lang == "ja":
        return text
    try:
        with open(os.path.join(_DIR, _lang + ".json"), encoding="utf-8") as f:
            return json.load(f).get(text, text)
    except OSError:
        return text
