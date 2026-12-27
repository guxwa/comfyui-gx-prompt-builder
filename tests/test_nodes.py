# 用途別ノードの確認。使い方：python tests/test_nodes.py <このノードのフォルダ> <データのフォルダ>
import sys, json, random, types, importlib, tempfile, subprocess, os, re
R, SRC = sys.argv[1:3]; sys.dont_write_bytecode = True
pk = types.ModuleType("gxpb"); pk.__path__ = [R]; sys.modules["gxpb"] = pk
N = importlib.import_module("gxpb.pb_nodes"); D = N.pb_data; P = N.pb_pick
tmp = tempfile.mkdtemp()
D.load_settings = lambda: {"roots": [{"label": "Wildcards", "path": SRC + "/Wildcards", "wildcard": True}, {"label": "Prompts", "path": SRC + "/Prompts", "prompts": True}], "presets_dir": tmp}
S = lambda *i, neg=False: {"neg": neg, "items": [x if isinstance(x, dict) else {"text": x} for x in i]}
J = lambda *s: json.dumps({"sections": list(s)})
# タグ用
t = N.GxTagPrompt().build(J(S("1boy, Black_hair", {"text": "smile", "w": 1.2}, {"text": "x", "on": False}, "(a, b:1.1)"), S("lowres", neg=True)), True, "black hair, solo", None)
assert t == ("black hair, solo, 1boy, (smile:1.2), (a, b:1.1)", "lowres"), t
# ワイルドカード用：同じ番号なら同じ結果、残りの記号なし、選ぶ数
idx = D._wildcard_index(); keys = [k for k, v in idx.items() if v]; left = 0
for i in range(300):
    k = random.Random(i).choice(keys); n = 1 + i % 4
    w = J(S({"text": f"__{k}__", "n": n}, "{a|b}"), S("bad", neg=True))
    r = N.GxWildcardPrompt().build(w, i)["result"]; assert r == N.GxWildcardPrompt().build(w, i)["result"]
    assert "<!" not in r[0] and r[1].startswith("bad")
    m = re.findall(r"__[^_\s][^\s]*?__|\{[^{}]*\}", " ".join(r)); left += bool(m)
    if m and left < 5: print("残り", k, m[:2])
print("ワイルドカード 300回、残り", left)
k = next(k for k, v in idx.items() if len(set(v)) > 9 and not any("," in x or "_" in x or "{" in x for x in v)) if any(len(set(v)) > 9 and not any("," in x or "_" in x or "{" in x for x in v) for v in idx.values()) else None
if k: r = N.GxWildcardPrompt().build(J(S({"text": f"__{k}__", "n": 5})), 3)["result"][0].split(", "); assert len(set(r)) == 5, r
# 完成文用
pl = P.places()["places"]; print("場所", len(pl), pl[0] if pl else "")
for p in pl:
    d = {k: p[k] for k in ("root", "file", "path")}; c = P.candidates(d); assert len(c) == p["count"]
    got = [P.choose({**d, "mode": "order"}, s)["index"] for s in range(len(c) + 1)]; assert got == list(range(len(c))) + [0]
    for path, o in c[:40]:
        r = N.GxSavedPrompt().build(json.dumps({**d, "mode": "fixed", "name": path}), 1); assert r["result"][2] == path[-1] and r["result"][0]
for bad in ({}, {"root": "x", "file": "y"}, {"root": pl[0]["root"], "file": pl[0]["file"], "mode": "fixed", "name": ["無い"]}):
    try: N.GxSavedPrompt().build(json.dumps(bad), 0); raise SystemExit("エラーにならない")
    except ValueError: pass
# 画面(JS)のタグ処理が同じ結果になるか
src = open(R + "/web/gx_pb_special.js", encoding="utf-8").read(); a = src.index("// カンマで分ける"); b = src.index("const onItems")
js = 'const clean=(t)=>(t||"").trim().replace(/^,+|,+$/g,"").trim();' + src[a:b].replace("export ", "") + 'const C=JSON.parse(require("fs").readFileSync(0));console.log(JSON.stringify(C.map(([t,w])=>[uniqueTags(t),weighted({text:t,w})])))'
rng = random.Random(5); C = [("".join(rng.choice(["a", "A", "_", " ", ",", ", ", "(", ")", "{", "}", "|", "\\", "<", ">", "b c"]) for _ in range(rng.randint(1, 25))), rng.choice([1, 1.2, 0.85, 1.05, None])) for _ in range(2000)]
try: o = json.loads(subprocess.run(["node", "-e", js], input=json.dumps(C), capture_output=True, text=True, check=True).stdout)
except FileNotFoundError: o = None
if o: bad = [(c, q) for c, q in zip(C, o) if [N.unique_tags(c[0]), N.weighted({"text": c[0], "w": c[1]})] != q]; print("JSとの不一致", len(bad), bad[:3])
print("OK")
