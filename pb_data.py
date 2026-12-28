# -*- coding: utf-8 -*-
"""
Prompt Builder のデータ読み込み部分
- 設定ファイル(settings.json)に書いたフォルダから .yaml / .yml / .txt を読み込む
- 何階層でもたどれる木構造として扱う
- 検索、ワイルドカード(__名前__ / {a|b})の試し展開を行う
"""
import datetime
import json
import os
import random
import re
import shutil
import threading

try:
    import yaml
    try:
        _Loader = yaml.CSafeLoader  # 速い読み込み(あれば使う)
    except AttributeError:
        _Loader = yaml.SafeLoader
except ImportError:  # PyYAMLはComfyUIに通常入っている
    yaml = None
    _Loader = None

PKG_DIR = os.path.dirname(os.path.abspath(__file__))
SETTINGS_PATH = os.path.join(PKG_DIR, "settings.json")
SAMPLES_DIR = os.path.join(PKG_DIR, "samples")  # 初めて使うときに入れる見本
EXTS = (".yaml", ".yml", ".txt")

_lock = threading.Lock()
_cache = {}  # 絶対パス -> {"mtime":..., "data":..., "error":..., "warning":...}


# ---------- 設定 ----------
def user_dir():
    """設定をしていないときの置き場(ComfyUI の user フォルダの中なので、このノードを入れ直しても消えない)"""
    try:
        import folder_paths
        base = folder_paths.get_user_directory()
    except Exception:  # ComfyUI の外で動かしたとき
        base = os.path.join(PKG_DIR, "user")
    return os.path.join(base, "gx-prompt-builder")


def _first_setup(d):
    """初めて使うときだけ、置き場を作って見本を入れる。すでに置き場があるときは何もしない"""
    if os.path.isdir(d):
        return
    try:
        shutil.copytree(SAMPLES_DIR, d)
        print(f"[gx Prompt Builder] Samples copied to {d}")
    except OSError as e:
        print(f"[gx Prompt Builder] Could not copy samples: {e}")


def settings_path():
    """今使っている設定ファイル。このノードのフォルダの settings.json があれば、それを優先する"""
    return SETTINGS_PATH if os.path.exists(SETTINGS_PATH) else os.path.join(user_dir(), "settings.json")


def _default_settings():
    d = user_dir()
    return {"roots": [{"label": "Wildcards", "path": os.path.join(d, "Wildcards"), "wildcard": True},
                      {"label": "Tags", "path": os.path.join(d, "Tags")},
                      {"label": "Prompts", "path": os.path.join(d, "Prompts"), "prompts": True}],
            "presets_dir": os.path.join(d, "Presets")}


def load_settings():
    """設定を読む。無いか、壊れているときは初期値を使う"""
    path = settings_path()
    if not os.path.exists(path):
        _first_setup(user_dir())
        return _default_settings()
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            s = json.load(f)
        for r in s.get("roots", []):
            # 相対パスは、設定ファイルのあるフォルダから見た場所とする
            if r.get("path") and not os.path.isabs(r["path"]):
                r["path"] = os.path.normpath(os.path.join(os.path.dirname(path), r["path"]))
        return s
    except Exception as e:  # 設定が壊れていても動くようにする
        print(f"[gx Prompt Builder] Could not read {path}: {e}")
        return _default_settings()


def settings_view():
    """設定画面に出す内容"""
    s = load_settings()
    return {"file": settings_path(), "presets_dir": s.get("presets_dir") or os.path.join(PKG_DIR, "presets"),
            "roots": [{"label": r.get("label", ""), "path": r.get("path", ""), "exists": os.path.isdir(r.get("path") or ""),
                       "kind": "prompts" if r.get("prompts") else "wildcard" if r.get("wildcard") else "tag"} for r in s.get("roots", [])]}


def settings_save(roots, create=False):
    """読み込むフォルダを変える。無いフォルダがあれば {"missing": [...]} を返し、create のときだけ作る"""
    out, seen = [], set()
    for r in roots or []:
        label, path = str(r.get("label") or "").strip(), str(r.get("path") or "").strip().strip('"')
        if not path:
            raise ValueError("フォルダの場所が空です")
        if not os.path.isabs(path):
            raise ValueError(f"フォルダの場所は、ドライブ名などから始まる形で書いてください：{path}")
        label = label or os.path.basename(os.path.normpath(path))
        if label in seen:
            raise ValueError(f"表示名「{label}」が重なっています")
        seen.add(label)
        kind = r.get("kind")
        out.append({"label": label, "path": os.path.normpath(path), "wildcard": kind == "wildcard", **({"prompts": True} if kind == "prompts" else {})})
    if not out:
        raise ValueError("フォルダを1つ以上入れてください")
    missing = [r["path"] for r in out if not os.path.isdir(r["path"])]
    if missing and not create:
        return {"missing": missing}
    for m in missing:
        os.makedirs(m, exist_ok=True)
    path = settings_path()
    s = {**load_settings(), "roots": out}  # ほかの項目(presets_dir など)は、そのまま残す
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(s, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)
    return {"ok": True}


# ---------- ファイルの読み込み ----------
def _read_text(path):
    with open(path, "r", encoding="utf-8-sig") as f:
        return f.read()


def _parse_file(path):
    """1ファイルを読み、(データ, エラー, 注意) を返す"""
    return _parse_file_as(path, path)


def _parse_file_as(path, name):
    """name の拡張子のファイルとして読む"""
    text = _read_text(path)
    if name.lower().endswith(".txt"):
        lines = [l.strip() for l in text.splitlines()]
        # 空行と # で始まる行は除く
        return [l for l in lines if l and not l.startswith("#")], None, None
    if yaml is None:
        return None, "PyYAML がありません", None
    try:
        return yaml.load(text, Loader=_Loader), None, None
    except Exception as e:
        # よくある失敗：タブ文字。空白に置き換えて再挑戦する
        if "\t" in text:
            try:
                data = yaml.load(text.replace("\t", "  "), Loader=_Loader)
                return data, None, "タブ文字を空白に置き換えて読み込みました"
            except Exception:
                pass
        return None, str(e).splitlines()[0][:200], None


def get_file(path):
    """キャッシュ付きでファイルを読む(更新日時が変わったら読み直す)"""
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return {"data": None, "error": "ファイルがありません", "warning": None}
    with _lock:
        c = _cache.get(path)
        if c and c["mtime"] == mtime:
            return c
    data, err, warn = _parse_file(path)
    c = {"mtime": mtime, "data": data, "error": err, "warning": warn}
    with _lock:
        _cache[path] = c
    return c


def list_files():
    """設定された全フォルダのファイル一覧"""
    out = []
    for ri, root in enumerate(load_settings().get("roots", [])):
        base = root.get("path") or ""
        if base and root.get("prompts") and not os.path.isdir(base):
            # 完成文の置き場は、無ければ作る
            try:
                os.makedirs(base, exist_ok=True)
            except OSError as e:
                print(f"[gx Prompt Builder] Could not create folder: {e}")
        if not base or not os.path.isdir(base):
            continue
        for dirpath, _dirs, files in os.walk(base):
            for fn in sorted(files):
                if not fn.lower().endswith(EXTS) or fn.endswith(".json"):
                    continue
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, base).replace("\\", "/")
                out.append({
                    "id": f"{ri}:{rel}",
                    "root": root.get("label", f"root{ri}"),
                    "wildcard": bool(root.get("wildcard")),
                    "prompts": bool(root.get("prompts")),
                    "name": rel,
                    "path": full,
                })
    return out


def _file_by_id(fid):
    for f in list_files():
        if f["id"] == fid:
            return f
    return None


# ---------- 完成文(欄の構成ごと保存したプロンプト) ----------
def is_prompt(o):
    """「題名: {sections: [{name, neg, items}]}」の中身かどうか"""
    if not isinstance(o, dict):
        return False
    secs = o.get("sections")
    return isinstance(secs, list) and bool(secs) and all(isinstance(s, dict) and "items" in s for s in secs)


def prompt_sections(o):
    """完成文を、ノードにそのまま入れられる形にそろえる"""
    out = []
    for s in o["sections"]:
        items = s.get("items") or []
        if not isinstance(items, list):
            items = [items]
        rows = []
        for it in items:
            if isinstance(it, dict) and "text" in it:
                # YAMLでは、引用符のない on というキーが True に変わるため、両方を見る
                on = it["on"] if "on" in it else it.get(True, True)
                rows.append({"text": _to_text(it.get("text")), "on": on is not False})
            else:  # 文だけを書いた短い形
                rows.append({"text": _to_text(it), "on": True})
        neg = bool(s.get("neg"))
        out.append({"name": _to_text(s.get("name")) or ("Negative" if neg else "Section"), "neg": neg, "items": rows})
    return out


def prompt_style(o):
    """欄のつなぎ方。"prose"=文章(文と文を空白でつなぐ) / "tags"=タグ(カンマでつなぐ)"""
    return "prose" if o.get("style") == "prose" else "tags"


def prompt_pack(sections, style="tags"):
    """欄の中身を、ファイルに書く形にする"""
    if not is_prompt({"sections": sections}):
        raise ValueError("保存する中身がありません")
    secs = []
    for s in prompt_sections({"sections": sections}):
        # オンの項目は文だけ、オフの項目は印を付けて書く
        items = [i["text"] if i["on"] else {"text": i["text"], "on": False} for i in s["items"] if i["text"].strip()]
        secs.append({"name": s["name"], **({"neg": True} if s["neg"] else {}), "items": items})
    if not any(s["items"] for s in secs):
        raise ValueError("保存する中身がありません")
    return {**({"style": "prose"} if style == "prose" else {}), "sections": secs}


# ---------- 木構造 ----------
def _count(o):
    if is_prompt(o):
        return 1  # 完成文は、欄がいくつあっても1件
    if isinstance(o, dict):
        return sum(_count(v) for v in o.values())
    if isinstance(o, list):
        return len(o)
    return 1


def _is_leaf_dict(o):
    """値がすべて文字や数字の辞書(表示名: 値 の形)"""
    return isinstance(o, dict) and o and all(not isinstance(v, (dict, list)) for v in o.values())


def _to_text(v):
    if isinstance(v, dict):  # 「a: b」がYAMLで辞書になってしまったもの
        return ", ".join(f"{k}: {w}" for k, w in v.items())
    return "" if v is None else str(v)


def describe(node):
    """1つの階層の中身を、画面に出せる形にする"""
    groups, entries, prompts = [], [], []
    if isinstance(node, dict):
        if _is_leaf_dict(node):
            entries = [{"label": str(k), "value": _to_text(v)} for k, v in node.items()]
        else:
            for k, v in node.items():
                if is_prompt(v):
                    prompts.append({"name": str(k), "sections": prompt_sections(v), "style": prompt_style(v)})
                elif isinstance(v, (dict, list)):
                    groups.append({"name": str(k), "count": _count(v),
                                   "leaf": isinstance(v, list) or _is_leaf_dict(v)})
                else:
                    entries.append({"label": str(k), "value": _to_text(v)})
    elif isinstance(node, list):
        for i, v in enumerate(node):
            # 「- 表示名: 値」の形(1つだけの辞書)は、ラベルと値に分ける
            if isinstance(v, dict) and len(v) == 1 and not isinstance(next(iter(v.values())), (dict, list)):
                k, w = next(iter(v.items()))
                entries.append({"label": str(k), "value": _to_text(w), "i": i})
            else:
                entries.append({"label": "", "value": _to_text(v), "i": i, "raw": isinstance(v, (dict, list))})
    elif node is not None:
        entries = [{"label": "", "value": _to_text(node)}]
    return {"groups": groups, "entries": entries, "prompts": prompts}


def get_node(fid, path):
    f = _file_by_id(fid)
    if not f:
        return {"error": "ファイルが見つかりません"}
    c = get_file(f["path"])
    if c["error"]:
        return {"error": c["error"]}
    node = c["data"]
    for p in path:
        if isinstance(node, dict) and p in node:
            node = node[p]
        else:
            # YAMLのキーが数字などの場合に備え、文字にして探す
            hit = None
            if isinstance(node, dict):
                for k in node:
                    if str(k) == p:
                        hit = k
                        break
            if hit is None:
                return {"error": "階層が見つかりません"}
            node = node[hit]
    res = describe(node)
    res["warning"] = c["warning"]
    for p in res["prompts"]:  # 自作分は、画面から削除できる
        p.update(path=path, mine=is_mine(f["path"]))
    # 入れ物の形(行を並べたリストか、名前の付いた辞書か)。編集で足せるものを決めるのに使う
    res["kind"] = "list" if isinstance(node, list) else "dict"
    return res


def file_summaries():
    out = []
    for f in list_files():
        c = get_file(f["path"])
        out.append({k: f[k] for k in ("id", "root", "wildcard", "prompts", "name")} |
                   {"count": _count(c["data"]) if c["data"] is not None else 0,
                    "error": c["error"], "warning": c["warning"]})
    return out


# ---------- 検索 ----------
def search(q, limit=200):
    q = (q or "").strip().lower()
    if not q:
        return []
    words = q.split()
    hits = []

    def match(text):
        t = text.lower()
        return all(w in t for w in words)

    for f in list_files():
        c = get_file(f["path"])
        if c["data"] is None:
            continue
        own = own_kind(f["path"])

        def walk(node, path):
            if len(hits) >= limit:
                return
            if isinstance(node, dict) and not _is_leaf_dict(node):
                for k, v in node.items():
                    p = path + [str(k)]
                    if is_prompt(v):
                        # 完成文は、題名・欄の名前・中身のどれかに一致すれば1件とする
                        secs = prompt_sections(v)
                        body = " ".join([str(k)] + [s["name"] for s in secs] + [i["text"] for s in secs for i in s["items"]])
                        if match(body):
                            hits.append({"file": f["id"], "fileName": f["name"], "wildcard": f["wildcard"], "path": path,
                                         "kind": "prompt", "text": str(k), "sections": secs, "style": prompt_style(v), "mine": own == "prompt"})
                    elif isinstance(v, (dict, list)):
                        if match(str(k)):
                            hits.append({"file": f["id"], "fileName": f["name"], "wildcard": f["wildcard"], "path": p,
                                         "kind": "group", "text": str(k), "count": _count(v),
                                         "leaf": isinstance(v, list) or _is_leaf_dict(v)})
                        walk(v, p)
                    elif match(str(k)) or match(_to_text(v)):
                        hits.append({"file": f["id"], "fileName": f["name"], "wildcard": f["wildcard"], "path": path,
                                     "kind": "entry", "label": str(k), "text": _to_text(v)})
                    if len(hits) >= limit:
                        return
            else:
                d = describe(node)
                for e in d["entries"]:
                    if match(e["label"]) or match(e["value"]):
                        hits.append({"file": f["id"], "fileName": f["name"], "wildcard": f["wildcard"], "path": path,
                                     "kind": "entry", "label": e["label"], "text": e["value"],
                                     **{x: e[x] for x in ("i", "raw") if x in e}})
                        if len(hits) >= limit:
                            return

        walk(c["data"], [])
        if len(hits) >= limit:
            break
    return hits


# ---------- ワイルドカードの試し展開 ----------
def _wildcard_index():
    """__名前__ で呼べる候補の一覧(LoRA Managerと同じく、キーを / でつないだ名前)"""
    idx = {}
    for f in list_files():
        if not f["wildcard"]:
            continue
        c = get_file(f["path"])
        data = c["data"]
        if data is None:
            continue
        if isinstance(data, list):  # txt
            idx[os.path.splitext(f["name"])[0]] = [_to_text(v) for v in data]
            continue

        def walk(node, path):
            if isinstance(node, list):
                idx["/".join(path)] = [_to_text(v) for v in node]
            elif isinstance(node, dict):
                for k, v in node.items():
                    walk(v, path + [str(k)])

        walk(data, [])
    return idx


def _sample_lines(name):
    """付属のサンプルワークフローが、フォルダを変えたあとでも動くようにする(__SAMPLE/…__ が自分のファイルにないときだけ使う)"""
    if not name.startswith("SAMPLE/"):
        return []
    v = find(get_file(os.path.join(SAMPLES_DIR, "Wildcards", "sample-wildcards.yaml"))["data"], name.split("/"))
    return [_to_text(x) for x in v] if isinstance(v, list) else []


_REF = re.compile(r"__([^_\s][^\s]*?)__")
_CHOICE = re.compile(r"\{([^{}]*)\}")


_MULTI = re.compile(r"^\s*(?:(\d+)(?:-(\d+))?|-(\d+))\s*$")
_WEIGHT = re.compile(r"^\s*(\d+(?:\.\d+)?)::(.*)$", re.S)
_EXPAND_MAX = 100  # 入れ子の展開をくり返す上限(自分自身を呼ぶ書き方でも止まるように)


def _pick_choice(body, rng):
    """{a|b}、重み {2::a|b}、複数選び {1-3$$, $$a|b|c} の中身から選ぶ(LoRA Managerと同じ考え方)"""
    opts = body.split("|")
    count, sep = 1, " "
    head = opts[0].split("$$")
    m = _MULTI.match(head[0]) if len(head) > 1 else None
    if m:
        lo = int(m.group(1)) if m.group(1) else 1
        hi = int(m.group(2) or m.group(3) or lo)
        count = rng.randint(min(lo, hi), max(lo, hi))
        if len(head) == 2:
            opts[0] = head[1]
        else:
            sep, opts[0] = head[1], "$$".join(head[2:])
    pool = []
    for o in opts:
        w = _WEIGHT.match(o)
        pool.append((float(w.group(1)), w.group(2)) if w else (1.0, o))
    out = []
    for _ in range(max(1, min(count, len(pool)))):  # 同じものは2回選ばない
        k = rng.choices(range(len(pool)), weights=[w for w, _ in pool])[0] if any(w > 0 for w, _ in pool) else 0
        out.append(pool.pop(k)[1])
    return sep.join(out)


def _cands(idx, name):
    cands = idx.get(name)
    if cands is None:  # 短い名前:末尾が一致するものを探す
        cands = [c for k in idx if k.endswith("/" + name) for c in idx[k]]
    return cands


def expand_n(text, n, rng, idx):
    """__名前__ だけの文なら、違うものを n 個選んで展開する。ほかの文は、n回展開して同じ結果を除く"""
    n = n if isinstance(n, int) and n > 1 else 1
    if n == 1:
        return expand(text, rng, idx)
    m = _REF.fullmatch(text)
    c = list(dict.fromkeys(_cands(idx, m.group(1)))) if m else []
    got = [expand(x, rng, idx) for x in rng.sample(c, min(n, len(c)))] if c else [expand(text, rng, idx) for _ in range(n)]
    return ", ".join(dict.fromkeys(g.strip().strip(",").strip() for g in got))


def split_neg(pos, neg=""):
    """文の中の <!ネガ!> を、ネガ側へ移す"""
    clean = lambda t: t.strip().strip(",").strip()
    out = [clean(neg)] + [clean(x) for x in re.findall(r"<!(.*?)!>", pos, re.S)]
    if "<!" in pos:
        pos = ", ".join(p for p in map(clean, re.split(r",\s*,", re.sub(r"<!.*?!>", "", pos, flags=re.S))) if p)
    return clean(pos), ", ".join(x for x in out if x)


def find(node, path):
    """道筋の先の中身(なければ None)"""
    for p in path:
        k = _find_key(node, p) if isinstance(node, dict) else None
        if k is None:
            return None
        node = node[k]
    return node


def files_sign():
    """読み込んでいるファイルの更新日時をまとめた目印"""
    out = []
    for f in list_files():
        try:
            out.append((f["id"], os.path.getmtime(f["path"])))
        except OSError:
            pass
    return repr(out)


def expand(text, rng=None, idx=None):
    """__名前__ と {a|b|2::c} を1回だけランダムに展開した例を返す"""
    rng = rng or random.Random()
    idx = _wildcard_index() if idx is None else idx

    hit = [False]  # この回で、何かを展開したか

    def pick(m):
        hit[0] = True
        return _pick_choice(m.group(1), rng)

    def pick_ref(m):
        cands = _cands(idx, m.group(1)) or _sample_lines(m.group(1))
        if not cands:
            return m.group(0)
        hit[0] = True
        return rng.choice(cands)

    for _ in range(_EXPAND_MAX):
        hit[0] = False
        text = _REF.sub(pick_ref, _CHOICE.sub(pick, text))
        if not hit[0]:
            break
    return text


# ---------- プリセット(欄の中身に名前を付けて保存) ----------
def _presets_path():
    d = load_settings().get("presets_dir") or os.path.join(PKG_DIR, "presets")
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, "prompt_builder_presets.json")


def _presets_load():
    p = _presets_path()
    if not os.path.exists(p):
        return {}
    try:
        with open(p, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"[gx Prompt Builder] Could not read presets: {e}")
        return {}


def _presets_write(data):
    p = _presets_path()
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)  # 途中で壊れないよう、書き終えてから置き換える


def preset_list():
    data = _presets_load()
    out = []
    for name, items in data.items():
        texts = [i.get("text", "") for i in items if isinstance(i, dict)]
        out.append({"name": name, "count": len(texts), "preview": ", ".join(texts)[:300]})
    return out


def preset_get(name):
    return _presets_load().get(name, [])


def preset_save(name, items):
    data = _presets_load()
    data[name] = [{"text": str(i.get("text", "")), "on": bool(i.get("on", True)), **{k: i[k] for k in ("w", "n") if isinstance(i.get(k), (int, float))}} for i in items if isinstance(i, dict)]
    _presets_write(data)


def preset_delete(name):
    data = _presets_load()
    if name in data:
        del data[name]
        _presets_write(data)


# ---------- ひな形(欄の構成。初期のものは templates.default.json、変えた分だけを別ファイルに保存) ----------
TEMPLATES_DEFAULT = os.path.join(PKG_DIR, "templates.default.json")
_tpl_lock = threading.Lock()


def _templates_path():
    return os.path.join(os.path.dirname(_presets_path()), "prompt_builder_templates.json")


def _templates_default():
    with open(TEMPLATES_DEFAULT, "r", encoding="utf-8") as f:
        return json.load(f)


def _templates_user():
    """自分のひな形 {"templates": [...], "hidden": [消した初期ひな形の名前]}。壊れているときは、上書きで消さないようエラーにする"""
    p = _templates_path()
    if not os.path.exists(p):
        return {"templates": [], "hidden": []}
    try:
        with open(p, "r", encoding="utf-8") as f:
            d = json.load(f)
        return {"templates": list(d.get("templates") or []), "hidden": list(d.get("hidden") or [])}
    except Exception as e:
        raise ValueError(f"{os.path.basename(p)} を読めないため、中止しました：{e}")


def _templates_write(d):
    p = _templates_path()
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=2)
    os.replace(tmp, p)  # 途中で壊れないよう、書き終えてから置き換える


def template_list():
    """初期のひな形と自分のひな形を合わせて返す。同じ名前は自分のものを使う"""
    user = _templates_user()
    mine = {t["name"]: t for t in user["templates"]}
    out = []
    for t in _templates_default():
        m = mine.pop(t["name"], None)
        if m:
            out.append({**m, "default": True, "edited": True})
        elif t["name"] not in user["hidden"]:
            out.append({**t, "default": True, "edited": False})
    out += [{**t, "default": False, "edited": False} for t in user["templates"] if t["name"] in mine]
    return {"templates": out, "hidden": user["hidden"]}


def template_save(name, sections, style="tags", note="", overwrite=False):
    name = str(name or "").strip()
    if not name:
        raise ValueError("名前がありません")
    if not is_prompt({"sections": sections}):
        raise ValueError("保存する欄がありません")
    t = {"name": name, "style": "prose" if style == "prose" else "tags", "note": str(note or ""),
         "sections": prompt_sections({"sections": sections})}
    with _tpl_lock:
        if not overwrite and any(x["name"] == name for x in template_list()["templates"]):
            return {"exists": True, "name": name}
        d = _templates_user()
        i = next((i for i, x in enumerate(d["templates"]) if x["name"] == name), None)
        if i is None:
            d["templates"].append(t)
        else:
            d["templates"][i] = t
        d["hidden"] = [h for h in d["hidden"] if h != name]
        _templates_write(d)
    return {"ok": True, "name": name}


def template_delete(name):
    """自分のひな形は消す。初期のひな形は一覧に出さないだけ(あとで戻せる)"""
    with _tpl_lock:
        d = _templates_user()
        n = len(d["templates"])
        d["templates"] = [t for t in d["templates"] if t["name"] != name]
        if any(t["name"] == name for t in _templates_default()):
            if name not in d["hidden"]:
                d["hidden"].append(name)
        elif len(d["templates"]) == n:
            raise ValueError("削除するひな形が見つかりません")
        _templates_write(d)


def template_reset(name=None):
    """初期の内容に戻す。名前があればその1つ、なければ消した初期ひな形をすべて一覧に戻す(変更した内容は消さない)"""
    with _tpl_lock:
        d = _templates_user()
        if name:
            if not any(t["name"] == name for t in _templates_default()):
                raise ValueError("初期のひな形ではありません")
            d["templates"] = [t for t in d["templates"] if t["name"] != name]
            d["hidden"] = [h for h in d["hidden"] if h != name]
        else:
            d["hidden"] = []
        _templates_write(d)


def template_rename(name, new):
    new = str(new or "").strip()
    if not new:
        raise ValueError("名前がありません")
    if new == name:
        return
    with _tpl_lock:
        all_t = template_list()["templates"]
        t = next((t for t in all_t if t["name"] == name), None)
        if t is None:
            raise ValueError("ひな形が見つかりません")
        # 消した初期ひな形の名前も、戻したときに重なるため使わない
        if any(x["name"] == new for x in all_t + _templates_default()):
            raise ValueError(f"「{new}」は、すでにあります")
        d = _templates_user()
        item = {k: t.get(k) for k in ("style", "note", "sections")}
        item = {"name": new, **item}
        i = next((i for i, x in enumerate(d["templates"]) if x["name"] == name), None)
        if i is None:
            d["templates"].append(item)
        else:
            d["templates"][i] = item
        if t["default"] and name not in d["hidden"]:
            d["hidden"].append(name)
        _templates_write(d)


# ---------- 自作分の保存・削除(専用のファイルだけを書き換える) ----------
# 種類ごとの保存先ファイル名と、置き場(settings.json の roots)の選び方
OWN = {
    "prompt": ("my-prompts.yaml", lambda r: r.get("prompts")),
    "tag": ("gx-tags.yaml", lambda r: not r.get("prompts") and not r.get("wildcard")),
    "wildcard": ("gx-wildcards.yaml", lambda r: r.get("wildcard")),
}
WILD_TOP = "GX"  # 自作ワイルドカードの呼び出し名の先頭(__GX/分類/名前__)
NO_CATEGORY = "未分類"
_HEADER = "# Saved by gx Prompt Builder. Rewritten on every save, so comments are not kept.\n# gx Prompt Builder で保存したファイルです。保存・削除のたびに書き直されるため、コメントは残りません。\n"
_write_lock = threading.Lock()


# ---------- 控え(ファイルを書き換える前の写し) ----------
BACKUP_KEEP = 10  # 1ファイルにつき残す数


def forget(path):
    """書き換えたファイルを、次に読み直させる"""
    n = os.path.normcase(os.path.abspath(path))
    with _lock:
        for k in [k for k in _cache if os.path.normcase(os.path.abspath(k)) == n]:
            del _cache[k]


def _backup_dir(path):
    n = os.path.normcase(os.path.abspath(path))
    f = next((f for f in list_files() if os.path.normcase(os.path.abspath(f["path"])) == n), None)
    if f is None:
        return None
    root = re.sub(r'[\\/:*?"<>|]', "_", f["root"])
    return os.path.join(os.path.dirname(_presets_path()), "backup", root, *f["name"].split("/"))


def backup(path):
    """今の中身を控えに写し、古い控えを消す。写せないときは例外になり、書き換えも行われない"""
    d = _backup_dir(path) if os.path.exists(path) else None
    if not d:
        return
    os.makedirs(d, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    shutil.copy2(path, os.path.join(d, stamp + ".bak"))
    for old in backup_names(d)[BACKUP_KEEP:]:
        os.remove(os.path.join(d, old + ".bak"))


def backup_names(d):
    if not os.path.isdir(d):
        return []
    return sorted((n[:-4] for n in os.listdir(d) if re.fullmatch(r"\d{8}-\d{6}-\d{6}\.bak", n)), reverse=True)


def backup_list(fid):
    f = _file_by_id(fid)
    d = _backup_dir(f["path"]) if f else None
    out = []
    for n in backup_names(d) if d else []:
        data, err, _w = _parse_file_as(os.path.join(d, n + ".bak"), f["path"])
        out.append({"id": n, "time": f"{n[:4]}/{n[4:6]}/{n[6:8]} {n[9:11]}:{n[11:13]}:{n[13:15]}",
                    "count": None if err else _count(data) if data is not None else 0})
    return out


def backup_restore(fid, name):
    """控えに戻す。戻す前の中身も控えに残す"""
    f = _file_by_id(fid)
    d = _backup_dir(f["path"]) if f else None
    if not d or name not in backup_names(d):
        raise ValueError("控えが見つかりません")
    with _write_lock:
        with open(os.path.join(d, name + ".bak"), "rb") as g:  # 古い控えとして消される前に読んでおく
            body = g.read()
        backup(f["path"])
        tmp = f["path"] + ".tmp"
        with open(tmp, "wb") as g:
            g.write(body)
        os.replace(tmp, f["path"])
        forget(f["path"])


def _own_path(kind):
    """自作分を保存するファイル。設定に置き場が無ければエラーにする"""
    name, cond = OWN[kind]
    for r in load_settings().get("roots", []):
        if r.get("path") and cond(r):
            return os.path.join(r["path"], name)
    raise ValueError("settings.json に、保存先のフォルダがありません")


def own_kind(path):
    """自作分のファイルなら、その種類を返す(それ以外は None)"""
    p = os.path.normcase(os.path.abspath(path))
    for kind in OWN:
        try:
            if os.path.normcase(os.path.abspath(_own_path(kind))) == p:
                return kind
        except ValueError:
            pass
    return None


def is_mine(path):
    return own_kind(path) == "prompt"


def _my_load(path):
    """自作ファイルを読む。壊れているときは、上書きで消さないようエラーにする"""
    fn = os.path.basename(path)
    if not os.path.exists(path):
        return {}
    data, err, _warn = _parse_file(path)
    if err:
        raise ValueError(f"{fn} を読めないため、中止しました：{err}")
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise ValueError(f"{fn} の形が違うため、中止しました")
    return data


def _my_write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    backup(path)
    text = yaml.safe_dump(data, allow_unicode=True, sort_keys=False, width=100000) if data else ""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        f.write(_HEADER + text)
    os.replace(tmp, path)  # 途中で壊れないよう、書き終えてから置き換える
    forget(path)


def _find_key(d, name):
    """数字などのキーも、文字にして探す"""
    return next((k for k in d if str(k) == name), None)


def _is_kind(kind, v):
    """保存した中身が、その種類のものかどうか"""
    if kind == "prompt":
        return is_prompt(v)
    if kind == "wildcard":
        return isinstance(v, list)
    return not isinstance(v, (dict, list))


def _wild_name(s):
    """ワイルドカードの呼び出し名に使える形にする(空白は _ にする)"""
    s = re.sub(r"_{2,}", "_", re.sub(r"\s+", "_", s)).strip("_")
    bad = re.search(r"[/\\\\{}|,<>]", s)
    if bad:
        raise ValueError(f"ワイルドカードの名前と分類に「{bad.group(0)}」は使えません")
    return s


def own_categories(kind):
    data = _my_load(_own_path(kind))
    if kind == "wildcard":
        data = data.get(WILD_TOP) or {}
    return [str(k) for k, v in data.items() if isinstance(v, dict) and not is_prompt(v)]


def own_save(kind, name, category, value, overwrite=False, style="tags"):
    """自作分を保存する。同じ名前があり、上書きの指定が無ければ {"exists": True} を返す"""
    path = _own_path(kind)
    name = str(name or "").strip()
    category = str(category or "").strip()
    if kind == "wildcard":
        name, category = _wild_name(name), _wild_name(category)
    category = category or NO_CATEGORY
    if not name:
        raise ValueError("名前がありません")
    if kind == "prompt":
        value = prompt_pack(value, style)
    elif kind == "wildcard":
        value = [str(t).strip() for t in value or [] if str(t).strip()]
        ref = f"__{WILD_TOP}/{category}/{name}__"
        if any(ref.lower() in t.lower() for t in value):
            raise ValueError(f"自分自身（{ref}）が中に入っているため、保存できません")
    else:
        value = str(value or "").strip()
    if not value:
        raise ValueError("保存する中身がありません")
    with _write_lock:
        created = not os.path.exists(path)
        data = _my_load(path)
        top = data
        if kind == "wildcard":
            if not isinstance(data.get(WILD_TOP), dict):
                data[WILD_TOP] = {}
            top = data[WILD_TOP]
        ck = _find_key(top, category)
        group = top.setdefault(category, {}) if ck is None else top[ck]
        if not isinstance(group, dict) or is_prompt(group):
            raise ValueError(f"「{category}」は分類として使えません")
        nk = _find_key(group, name)
        if nk is not None:
            if not _is_kind(kind, group[nk]):
                raise ValueError(f"「{name}」は、すでに分類の名前として使われています")
            if not overwrite:
                return {"exists": True, "name": name, "category": category}
        group[name if nk is None else nk] = value
        _my_write(path, data)
    out = {"ok": True, "name": name, "category": category, "created": created}
    if kind == "wildcard":
        out["ref"] = ref
    return out
