# -*- coding: utf-8 -*-
"""
Prompt Builder のファイル編集部分
サイドバーから、Wildcards / Tags / Prompts のファイルの行・分類・完成文を足す・直す・消す

- 直す所の行だけを書き換えるので、ほかの行のコメントや空行、並びは変わらない
- 書き換えた文を読み直し、思ったとおりの中身になったときだけ保存する
  （ならないときは、全体を書き直す。このときはコメントが消えるため、reformatted を返して画面で知らせる）
- 保存の前に、必ず控えを残す(pb_data.backup)
"""
import os
import re

from . import pb_data
from .pb_data import yaml


# ---------- 中身をたどる ----------
def _clone(o):
    # 同じ部品を使い回す書き方(&名前 / *名前)があっても、直した所だけが変わるように写しを作る
    if isinstance(o, dict):
        return {k: _clone(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_clone(v) for v in o]
    return o


def _same(a, b):
    """並び順も含めて同じ中身か"""
    if isinstance(a, dict) and isinstance(b, dict):
        return list(a) == list(b) and all(_same(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(_same(x, y) for x, y in zip(a, b))
    return type(a) is type(b) and a == b


def _keys(data, path):
    """画面から来た文字の道筋を、本当のキー(数字など)に直す"""
    node, out = data, []
    for p in path:
        k = pb_data._find_key(node, p) if isinstance(node, dict) else None
        if k is None:
            raise ValueError("元の分類が見つかりません。↻ で読み直してください")
        out.append(k)
        node = node[k]
    return out, node


def _at(data, keys):
    for k in keys:
        data = data[k]
    return data


# ---------- YAMLの文を、必要な行だけ書き換える ----------
class _Skip(Exception):
    """行だけの書き換えができない形"""


def _dump(o, indent):
    text = yaml.safe_dump(o, allow_unicode=True, sort_keys=False, width=1000000)
    return [(" " * indent + l) if l else l for l in text.rstrip("\n").split("\n")]


def _block(n):
    return not isinstance(n, yaml.ScalarNode) and not n.flow_style and bool(n.value)


def _end(n):
    """その部品の最後の行の、次の行番号"""
    if _block(n):
        last = n.value[-1]
        return _end(last[1] if isinstance(last, tuple) else last)
    e = n.end_mark
    return e.line if e.column == 0 and e.line > n.start_mark.line else e.line + 1


def _find(root, keys):
    node, parent = root, None
    for k in keys:
        if not isinstance(node, yaml.MappingNode):
            raise _Skip
        hit = [v for kn, v in node.value if _key_of(kn) == (k, type(k))]
        if len(hit) != 1:
            raise _Skip
        node = hit[0]
    return node


def _key_of(kn):
    v = yaml.load(yaml.serialize(kn), Loader=pb_data._Loader)
    return v, type(v)


def _dash_line(lines, seq, child):
    """「- 」のある行番号"""
    col, l = seq.start_mark.column, child.start_mark.line
    while l >= seq.start_mark.line and lines[l][col:col + 1] != "-":
        l -= 1
    if l < seq.start_mark.line or lines[l][:col].strip():
        raise _Skip  # 「- - a」のように、1行に重なった形
    return l


def _span(lines, node, i):
    """リストの i 番目、または辞書の i 番目の (最初の行, 最後の次の行)"""
    c = node.value[i]
    if isinstance(node, yaml.SequenceNode):
        return _dash_line(lines, node, c), max(_end(c), c.start_mark.line + 1)
    k, v = c
    if lines[k.start_mark.line][:k.start_mark.column].strip():
        raise _Skip
    return k.start_mark.line, max(_end(v), k.end_mark.line + 1)


def _patch(text, old, new, keys, op, at=None):
    """keys の場所の入れ物に op(set / del / add)をした文を作る。at はリストの番号か辞書のキー"""
    if not old:  # 空のファイル(コメントだけの場合もある)
        return (text.rstrip("\n") + "\n" if text.strip() else "") + "\n".join(_dump(new, 0)) + "\n"
    root = yaml.compose(text, Loader=pb_data._Loader)
    node, target = _find(root, keys), _at(new, keys)
    lines = text.split("\n")
    # 空になる・空だった・1行に書いた形({a: b})のときは、親の1項目として丸ごと書き直す
    if not target or not _block(node):
        if not keys:
            raise _Skip
        return _patch(text, old, new, keys[:-1], "set", keys[-1])
    col = node.start_mark.column
    if op == "add":
        s = e = _span(lines, node, len(node.value) - 1)[1]
        body = _dump([target[-1]] if isinstance(target, list) else {list(target)[-1]: list(target.values())[-1]}, col)
    else:
        i = at if isinstance(target, list) or isinstance(at, int) and isinstance(node, yaml.SequenceNode) else \
            next((i for i, (k, _v) in enumerate(node.value) if _key_of(k) == (at, type(at))), None)
        if i is None:
            raise _Skip
        s, e = _span(lines, node, i)
        if op == "del":
            body = []
        elif isinstance(target, list):
            body = _dump([target[i]], col)
        else:
            k = list(target)[i]
            if k != at and _same(target[k], _at(old, keys)[at]):  # 名前だけの変更：キーの部分だけを直す
                m = node.value[i][0]
                if m.start_mark.line != m.end_mark.line:
                    raise _Skip
                name = _dump({k: 0}, 0)[0][:-3]
                l = lines[s]
                body = [l[:m.start_mark.column] + name + l[m.end_mark.column:]] + lines[s + 1:e]
            else:
                body = _dump({k: target[k]}, col)
    return "\n".join(lines[:s] + body + lines[e:])


def _render(text, old, new, keys, op, at):
    """書き換えた文と、全体を書き直したかどうかを返す"""
    try:
        out = _patch(text, old, new, keys, op, at)
        got = yaml.load(out, Loader=pb_data._Loader)
        if _same(got if got is not None else {}, new if new is not None else {}):
            return out, False
    except (_Skip, yaml.YAMLError, IndexError, KeyError):
        pass
    return yaml.safe_dump(new, allow_unicode=True, sort_keys=False, width=1000000), True


# ---------- 1ファイルを読んで、直して、保存する ----------
def _read_raw(path):
    with open(path, "r", encoding="utf-8", newline="") as f:
        raw = f.read()
    bom = raw.startswith("\ufeff")
    raw = raw[1:] if bom else raw
    crlf = raw.count("\r\n") * 2 > raw.count("\n")
    return raw.replace("\r\n", "\n"), bom, crlf


def _write_raw(path, text, bom, crlf):
    pb_data.backup(path)
    if crlf:
        text = text.replace("\n", "\r\n")
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="") as f:
        f.write(("\ufeff" if bom else "") + text)
    os.replace(tmp, path)  # 途中で壊れないよう、書き終えてから置き換える
    pb_data.forget(path)


def _line(v):
    return re.sub(r"\s*[\r\n]+\s*", " ", str(v or "")).strip()


def _name(f, v):
    v = _line(v)
    v = pb_data._wild_name(v) if f["wildcard"] else v
    if not v:
        raise ValueError("名前がありません")
    return v


def _txt_edit(path, act, b):
    text, bom, crlf = _read_raw(path)
    lines = text.split("\n")
    at = [i for i, l in enumerate(lines) if l.strip() and not l.strip().startswith("#")]
    value = _line(b.get("value"))
    if act != "entry_del" and (not value or value.startswith("#")):
        raise ValueError("空の行と、# で始まる行は入れられません")
    if act == "entry_add":
        end = at[-1] + 1 if at else (len(lines) - 1 if lines[-1] == "" else len(lines))
        lines.insert(end, value)
        if end == len(lines) - 1:
            lines.append("")
    else:
        i = b.get("i")
        if not isinstance(i, int) or not 0 <= i < len(at) or lines[at[i]].strip() != b.get("old"):
            raise ValueError("元の行が変わっています。↻ で読み直してください")
        if act == "entry_set":
            lines[at[i]] = value
        else:
            del lines[at[i]]
    _write_raw(path, "\n".join(lines), bom, crlf)
    return {"ok": True, "value": value}


def edit(fid, path, act, b):
    """act：entry_add / entry_set / entry_del / group_add / rename / delete / prompt_set / prompt_add"""
    f = pb_data._file_by_id(fid)
    if not f:
        raise ValueError("ファイルが見つかりません")
    with pb_data._write_lock:
        if f["path"].lower().endswith(".txt"):
            if act not in ("entry_add", "entry_set", "entry_del"):
                raise ValueError("txt ファイルでは、行だけを編集できます")
            return _txt_edit(f["path"], act, b)
        data, err, _warn = pb_data._parse_file(f["path"])
        if err:
            raise ValueError(f"ファイルを読めないため、中止しました：{err}")
        text, bom, crlf = _read_raw(f["path"])
        old = data
        new = _clone(data) if data is not None else {}
        out = {"ok": True}
        if act in ("rename", "delete", "prompt_set") and not path:
            raise ValueError("ファイルそのものは、ここでは変えられません")

        if act.startswith("entry_"):
            keys, node = _keys(new, path)
            value, label = _line(b.get("value")), _line(b.get("label"))
            if act != "entry_del" and not value:
                raise ValueError("中身が空です")
            if pb_data.is_prompt(node) or f["prompts"]:
                raise ValueError("完成文のファイルには、行だけを入れられません")
            if node is None or node == {} and f["wildcard"] and keys:
                node = []  # 中身のないワイルドカードの分類には、行を入れられるようにする
                if keys:
                    _at(new, keys[:-1])[keys[-1]] = node
            if isinstance(node, list):
                item = {label: value} if label else value
                if act == "entry_add":
                    node.append(item)
                    op, at = "add", None
                else:
                    at = b.get("i")
                    if not isinstance(at, int) or not 0 <= at < len(node) or pb_data.describe([node[at]])["entries"][0]["value"] != b.get("old"):
                        raise ValueError("元の行が変わっています。↻ で読み直してください")
                    if act == "entry_set":
                        node[at], op = item, "set"
                    else:
                        del node[at]
                        op = "del"
            elif isinstance(node, dict):
                if f["wildcard"]:
                    raise ValueError("ここには行を入れられません。先に分類を作ってください")
                if act != "entry_del" and not label:
                    raise ValueError("名前がありません")
                if act == "entry_add":
                    if pb_data._find_key(node, label) is not None:
                        raise ValueError(f"「{label}」は、すでにあります")
                    node[label] = value
                    op, at = "add", None
                else:
                    at = pb_data._find_key(node, str(b.get("key")))
                    if at is None or pb_data._to_text(node[at]) != b.get("old"):
                        raise ValueError("元の行が変わっています。↻ で読み直してください")
                    if act == "entry_del":
                        del node[at]
                        op = "del"
                    else:
                        nk = at if str(at) == label else label
                        if nk != at and pb_data._find_key(node, label) is not None:
                            raise ValueError(f"「{label}」は、すでにあります")
                        items = [(nk, value) if k == at else (k, v) for k, v in node.items()]
                        node.clear()
                        node.update(items)
                        op = "set"
            else:
                raise ValueError("ここには行を入れられません")
            out["value"] = value
        elif act in ("group_add", "prompt_add"):
            keys, node = _keys(new, path)
            if node is None:
                node = {}
                if keys:
                    _at(new, keys[:-1])[keys[-1]] = node
            if node == [] and keys:  # 空の分類は、どちらにも使えるようにする
                node = _at(new, keys[:-1])[keys[-1]] = {}
            if not isinstance(node, dict) or pb_data.is_prompt(node):
                raise ValueError("行が入っている分類の中には、分類を作れません")
            if act == "prompt_add":
                if not f["prompts"]:
                    raise ValueError("完成文は、Prompts のファイルに入れてください")
                names, inner = [_name(f, b.get("name"))], pb_data.prompt_pack(b.get("sections"), b.get("style"))
            else:
                # ワイルドカードは / で区切ると、何階層でも一度に作れる
                names = [_name(f, n) for n in (str(b.get("name") or "").split("/") if f["wildcard"] else [b.get("name")])]
                inner = [] if f["wildcard"] else {}
            for n in reversed(names[1:]):
                inner = {n: inner}
            if pb_data._find_key(node, names[0]) is not None:
                raise ValueError(f"「{names[0]}」は、すでにあります")
            node[names[0]] = inner
            op, at = "add", None
            out["path"] = path + names
        else:
            keys, node = _keys(new, path)
            keys, at = keys[:-1], keys[-1]
            parent = _at(new, keys)
            if act == "delete":
                del parent[at]
                op = "del"
            elif act == "rename":
                n = _name(f, b.get("name"))
                hit = pb_data._find_key(parent, n)
                if hit is not None and hit != at:
                    raise ValueError(f"「{n}」は、すでにあります")
                items = [(n, v) if k == at else (k, v) for k, v in parent.items()]
                parent.clear()
                parent.update(items)
                op = "set"
                out["path"] = path[:-1] + [n]
            elif act == "prompt_set":
                if not pb_data.is_prompt(node):
                    raise ValueError("完成文ではありません")
                parent[at] = pb_data.prompt_pack(b.get("sections"), b.get("style"))
                op = "set"
            else:
                raise ValueError("操作が正しくありません")
        if _same(old, new):
            return out  # 変わっていない
        res, out["reformatted"] = _render(text, old, new, keys, op, at)
        _write_raw(f["path"], res, bom, crlf)
    out["file"] = {"root": f["root"], "name": f["name"]}
    return out


def refs(fid, path):
    """このワイルドカードを呼び出している所の数(名前の変更・削除の前に知らせる)"""
    f = pb_data._file_by_id(fid)
    if not f or not f["wildcard"] or not path:
        return 0
    name = re.escape("/".join(path))
    pat = re.compile(rf"__{name}(?:/[^\s]*?)?__")
    n = 0
    for x in pb_data.list_files():
        try:
            n += len(pat.findall(pb_data._read_text(x["path"])))
        except (OSError, UnicodeDecodeError):
            pass
    return n
