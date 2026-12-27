# -*- coding: utf-8 -*-
"""
Prompt Builder のお気に入り
元のファイルは書き換えず、presets_dir の prompt_builder_favorites.json に記録する

{"folders": [{"id", "name"}], "items": [{"type", "root", "file", "path", "name", "value", "folder"}]}
type：line=1行 / group=分類 / prompt=完成文
"""
import json
import os
import threading
import uuid

from . import pb_data

_lock = threading.Lock()


def _path():
    return os.path.join(os.path.dirname(pb_data._presets_path()), "prompt_builder_favorites.json")


def _load():
    p = _path()
    if not os.path.exists(p):
        return {"folders": [], "items": []}
    try:
        with open(p, "r", encoding="utf-8") as f:
            d = json.load(f)
        return {"folders": list(d.get("folders") or []), "items": list(d.get("items") or [])}
    except Exception as e:  # 壊れているときは、上書きで消さないようエラーにする
        raise ValueError(f"{os.path.basename(p)} を読めないため、中止しました：{e}")


def _write(d):
    p = _path()
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(tmp, p)


def key(it):
    """同じものかどうかの目印。行は、文が同じなら同じものとする(どこから登録しても★が付く)"""
    if it["type"] == "line":
        return json.dumps(["line", it.get("value", "")], ensure_ascii=False)
    return json.dumps([it["type"], it.get("root", ""), it.get("file", ""), list(it.get("path") or [])], ensure_ascii=False)


def listing():
    """一覧。分類と完成文は、今のファイルを見て中身を付ける(元がなければ missing)"""
    d = _load()
    files = {(f["root"], f["name"]): f for f in pb_data.list_files()}
    out = []
    for it in d["items"]:
        x = {**it, "key": key(it)}
        if it["type"] != "line":
            f, node = files.get((it.get("root"), it.get("file"))), None
            if f:
                node = pb_data.get_file(f["path"])["data"]
                for p in it.get("path") or []:
                    k = pb_data._find_key(node, p) if isinstance(node, dict) else None
                    node = node[k] if k is not None else None
            if node is None or (it["type"] == "prompt") != pb_data.is_prompt(node):
                x["missing"] = True
            else:
                x.update(fid=f["id"], wildcard=f["wildcard"], prompts=f["prompts"])
                if it["type"] == "prompt":
                    x.update(sections=pb_data.prompt_sections(node), style=pb_data.prompt_style(node))
                else:
                    x.update(count=pb_data._count(node), leaf=isinstance(node, list) or pb_data._is_leaf_dict(node))
        out.append(x)
    return {"folders": d["folders"], "items": out}


def act(b):
    a = b.get("action")
    with _lock:
        d = _load()
        items, folders = d["items"], d["folders"]
        fids = [f["id"] for f in folders]
        if a == "add":
            s = b.get("item") or {}
            if s.get("type") not in ("line", "group", "prompt"):
                raise ValueError("お気に入りにできないものです")
            it = {"type": s["type"], "root": str(s.get("root") or ""), "file": str(s.get("file") or ""),
                  "path": [str(p) for p in s.get("path") or []], "name": str(s.get("name") or ""), "folder": None}
            if s["type"] == "line":
                it["value"] = str(s.get("value") or "").strip()
                if not it["value"]:
                    raise ValueError("この行は空です")
            if key(it) not in [key(x) for x in items]:
                items.append(it)
        elif a == "remove":
            d["items"] = [x for x in items if key(x) != b.get("key")]
        elif a == "move":  # folder の中の、before の前(なければ最後)へ動かす
            it = next((x for x in items if key(x) == b.get("key")), None)
            if it is None:
                raise ValueError("お気に入りが見つかりません")
            if b.get("before") == b.get("key"):
                return
            items.remove(it)
            it["folder"] = b.get("folder") if b.get("folder") in fids else None
            i = next((i for i, x in enumerate(items) if key(x) == b.get("before")), len(items))
            items.insert(i, it)
        elif a in ("folder_add", "folder_rename"):
            n = str(b.get("name") or "").strip()
            if not n:
                raise ValueError("名前がありません")
            if any(f["name"] == n and f["id"] != b.get("id") for f in folders):
                raise ValueError(f"「{n}」は、すでにあります")
            if a == "folder_add":
                folders.append({"id": uuid.uuid4().hex[:8], "name": n})
            else:
                next(f for f in folders if f["id"] == b.get("id"))["name"] = n
        elif a == "folder_move":  # 1つ上・下へ
            i, j = fids.index(b.get("id")), fids.index(b.get("id")) + (1 if b.get("d") == 1 else -1)
            if 0 <= j < len(folders):
                folders[i], folders[j] = folders[j], folders[i]
        elif a == "folder_delete":  # 中のお気に入りは消さず、フォルダの外に出す
            d["folders"] = [f for f in folders if f["id"] != b.get("id")]
            for x in items:
                if x.get("folder") == b.get("id"):
                    x["folder"] = None
        else:
            raise ValueError("操作が正しくありません")
        _write(d)


def follow(res, action, path, b):
    """サイドバーで元のファイルを直したとき、お気に入りも合わせる"""
    f = res.get("file")
    if not f or action not in ("rename", "entry_set"):
        return
    with _lock:
        d = _load()
        hit = False
        for x in d["items"]:
            if (x.get("root"), x.get("file")) != (f["root"], f["name"]):
                continue
            p = x.get("path") or []
            if action == "rename" and p[:len(path)] == path:
                x["path"] = res["path"] + p[len(path):]
                if len(p) == len(path) and x["type"] != "line":
                    x["name"] = res["path"][-1]
                hit = True
            elif action == "entry_set" and x["type"] == "line" and p == path and x.get("value") == b.get("old"):
                x["value"], x["name"] = res["value"], str(b.get("label") or "")
                hit = True
        if hit:
            _write(d)
