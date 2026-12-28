# -*- coding: utf-8 -*-
"""
完成文用ノードの選び方
d：{"mode": "fixed"=固定 / "order"=順番 / "random"=ランダム,
    "fav": true=お気に入りの完成文から, または "root" と "file" と "path"=その分類の中から,
    "name": [分類..., 題名]（固定のときに使う。場所からの道筋）}
"""
import os
import random

from . import pb_data, pb_fav


def _walk(node, path):
    if pb_data.is_prompt(node):
        yield path, node
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from _walk(v, path + [str(k)])


def candidates(d):
    """選べる完成文の一覧 [(道筋, 中身)]"""
    files = {(f["root"], f["name"]): f for f in pb_data.list_files() if f["prompts"]}
    if d.get("fav"):
        out = []
        for it in pb_fav._load()["items"]:
            f = files.get((it.get("root"), it.get("file")))
            # お気に入りの完成文と、お気に入りの分類の中の完成文
            if f and it["type"] in ("prompt", "group"):
                node = pb_data.find(pb_data.get_file(f["path"])["data"], it["path"])
                out += [([f["name"]] + p, o) for p, o in _walk(node, list(it["path"]))]
        seen = set()
        return [(p, o) for p, o in out if not (tuple(p) in seen or seen.add(tuple(p)))]
    f = files.get((d.get("root"), d.get("file")))
    if not f and d.get("file") == "sample-prompts.yaml":  # サンプルワークフロー用。自分のフォルダにないときは、付属の見本を使う
        f = {"path": os.path.join(pb_data.SAMPLES_DIR, "Prompts", "sample-prompts.yaml")}
    return list(_walk(pb_data.find(pb_data.get_file(f["path"])["data"], d.get("path") or []), [])) if f else []


def choose(d, seed):
    c = candidates(d)
    if not c:
        raise ValueError("完成文がありません。gx Saved Prompt（完成文用）で、場所を選び直してください")
    mode = d.get("mode")
    if mode == "order":
        i = seed % len(c)
    elif mode == "random":
        i = random.Random(seed).randrange(len(c))
    else:
        i = next((i for i, (p, _o) in enumerate(c) if p == (d.get("name") or [])), None)
        if i is None:
            raise ValueError("選んだ完成文が見つかりません。gx Saved Prompt（完成文用）で選び直してください")
    p, o = c[i]
    return {"index": i, "count": len(c), "name": p[-1], "path": p, "prompt": o}


def places():
    """場所の一覧(ファイルと、その中の分類)"""
    out = []

    def add(f, node, path):
        n = sum(1 for _ in _walk(node, []))
        if n:
            out.append({"root": f["root"], "file": f["name"], "path": path, "count": n})
            for k, v in node.items():
                if isinstance(v, dict) and not pb_data.is_prompt(v):
                    add(f, v, path + [str(k)])

    for f in pb_data.list_files():
        if f["prompts"]:
            node = pb_data.get_file(f["path"])["data"]
            if isinstance(node, dict):
                add(f, node, [])
    return {"places": out, "fav": len(candidates({"fav": True}))}


def fav_sign():
    try:
        return repr([(x["type"], x.get("path")) for x in pb_fav._load()["items"]])
    except ValueError:
        return ""
