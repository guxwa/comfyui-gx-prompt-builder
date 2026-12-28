# -*- coding: utf-8 -*-
"""
ComfyUI Prompt Builder
左のサイドバーで、ワイルドカードやタグのファイルを階層ごとにたどって探す
"""
import json

from aiohttp import web
from server import PromptServer

from . import pb_data, pb_edit, pb_fav, pb_i18n, pb_pick
from .pb_nodes import NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS, saved_text

WEB_DIRECTORY = "./web"

routes = PromptServer.instance.routes


def _json(obj):
    return web.json_response(obj, dumps=lambda o: json.dumps(o, ensure_ascii=False))


@routes.get("/gx_prompt_builder/files")
async def pb_files(request):
    # ファイルの一覧(件数・読み込みエラー付き)
    return _json({"files": pb_data.file_summaries()})


@routes.get("/gx_prompt_builder/node")
async def pb_node(request):
    # 1つの階層の中身
    fid = request.query.get("file", "")
    try:
        path = json.loads(request.query.get("path", "[]"))
    except Exception:
        path = []
    return _json(pb_data.get_node(fid, path))


@routes.get("/gx_prompt_builder/search")
async def pb_search(request):
    q = request.query.get("q", "")
    limit = int(request.query.get("limit", "200"))
    return _json({"hits": pb_data.search(q, limit)})


@routes.post("/gx_prompt_builder/expand")
async def pb_expand(request):
    # ワイルドカードを試しに展開した例を返す
    body = await request.json()
    text = body.get("text", "")
    n = max(1, min(int(body.get("n", 3)), 10))
    return _json({"samples": [pb_data.expand(text) for _ in range(n)]})


@routes.get("/gx_prompt_builder/presets")
async def pb_presets(request):
    return _json({"presets": pb_data.preset_list()})


@routes.get("/gx_prompt_builder/preset")
async def pb_preset_get(request):
    return _json({"items": pb_data.preset_get(request.query.get("name", ""))})


@routes.post("/gx_prompt_builder/preset")
async def pb_preset_save(request):
    body = await request.json()
    name = str(body.get("name", "")).strip()
    if not name:
        return _json({"error": "名前がありません"})
    pb_data.preset_save(name, body.get("items", []))
    return _json({"ok": True})


@routes.post("/gx_prompt_builder/preset_delete")
async def pb_preset_delete(request):
    body = await request.json()
    pb_data.preset_delete(str(body.get("name", "")))
    return _json({"ok": True})


@routes.get("/gx_prompt_builder/own_categories")
async def pb_own_categories(request):
    # 自作分の分類（kind：prompt=完成文 / tag=タグ / wildcard=ワイルドカード）
    try:
        return _json({"categories": pb_data.own_categories(request.query.get("kind", ""))})
    except Exception as e:
        return _json({"error": str(e), "categories": []})


@routes.post("/gx_prompt_builder/own_save")
async def pb_own_save(request):
    # 自作分を保存する。同じ名前があれば {"exists": true} を返し、画面で確認する
    body = await request.json()
    try:
        return _json(pb_data.own_save(body.get("kind"), body.get("name"), body.get("category"), body.get("value"),
                                      body.get("overwrite") is True, body.get("style")))
    except Exception as e:
        return _json({"error": str(e)})


@routes.post("/gx_prompt_builder/edit")
async def pb_edit_file(request):
    # ファイルの行・分類・完成文を、足す・直す・消す
    b = await request.json()
    try:
        path = [str(p) for p in b.get("path") or []]
        act = str(b.get("action"))
        if act == "refs":
            return _json({"count": pb_edit.refs(b.get("file"), path)})
        res = pb_edit.edit(b.get("file"), path, act, b)
    except Exception as e:
        return _json({"error": str(e)})
    try:
        pb_fav.follow(res, act, path, b)
    except Exception as e:  # ファイルは直せているので、知らせるだけにする
        print(f"[gx Prompt Builder] Could not update favorites: {e}")
    return _json(res)


@routes.get("/gx_prompt_builder/backups")
async def pb_backups(request):
    try:
        return _json({"backups": pb_data.backup_list(request.query.get("file", ""))})
    except Exception as e:
        return _json({"error": str(e), "backups": []})


@routes.post("/gx_prompt_builder/restore")
async def pb_restore(request):
    b = await request.json()
    try:
        pb_data.backup_restore(b.get("file"), b.get("id"))
        return _json({"ok": True})
    except Exception as e:
        return _json({"error": str(e)})


@routes.get("/gx_prompt_builder/favorites")
async def pb_favorites(request):
    try:
        return _json(pb_fav.listing())
    except Exception as e:
        return _json({"error": str(e), "folders": [], "items": []})


@routes.post("/gx_prompt_builder/favorite")
async def pb_favorite(request):
    try:
        pb_fav.act(await request.json())
        return _json(pb_fav.listing())
    except Exception as e:
        return _json({"error": str(e)})


def _local(request):
    # フォルダの場所の変更は、ComfyUI を動かしているPCの画面からだけ受け付ける
    return request.remote in ("127.0.0.1", "::1", "::ffff:127.0.0.1") and not request.headers.get("X-Forwarded-For")


@routes.get("/gx_prompt_builder/settings")
async def pb_settings(request):
    return _json({**pb_data.settings_view(), "editable": True} if _local(request) else {"editable": False})


@routes.post("/gx_prompt_builder/settings")
async def pb_settings_save(request):
    if not _local(request):
        return _json({"error": "ComfyUI を動かしているPCの画面から変えてください"})
    b = await request.json()
    try:
        return _json(pb_data.settings_save(b.get("roots"), b.get("create") is True))
    except Exception as e:
        return _json({"error": str(e)})


@routes.get("/gx_prompt_builder/templates")
async def pb_templates(request):
    try:
        return _json(pb_data.template_list())
    except Exception as e:
        return _json({"error": str(e), "templates": [], "hidden": []})


@routes.post("/gx_prompt_builder/template")
async def pb_template(request):
    # ひな形の保存・名前変更・削除・初期に戻す
    b = await request.json()
    act, name = b.get("action"), str(b.get("name") or "")
    try:
        if act == "save":
            return _json(pb_data.template_save(name, b.get("sections"), b.get("style"), b.get("note"), b.get("overwrite") is True))
        if act == "rename":
            pb_data.template_rename(name, b.get("new"))
        elif act == "delete":
            pb_data.template_delete(name)
        elif act == "reset":
            pb_data.template_reset(name or None)
        else:
            raise ValueError("操作が正しくありません")
        return _json({"ok": True})
    except Exception as e:
        return _json({"error": str(e)})


@routes.get("/gx_prompt_builder/places")
async def pb_places(request):
    pb_i18n.set_lang(request.query.get("lang"))  # 生成中のエラー文に使う
    try:
        return _json(pb_pick.places())
    except Exception as e:
        return _json({"error": str(e), "places": [], "fav": 0})


@routes.post("/gx_prompt_builder/pick")
async def pb_pick_preview(request):
    # 完成文用ノードの画面：選べる題名の一覧と、今の番号で出るもの
    b = await request.json()
    d = b.get("pick") or {}
    try:
        names = [p for p, _o in pb_pick.candidates(d)]
        try:
            r = pb_pick.choose(d, int(b.get("seed") or 0))
            pos, neg = saved_text(r.pop("prompt"))
            return _json({"names": names, **r, "pos": pos, "neg": neg})
        except ValueError as e:
            return _json({"names": names, "error": str(e)})
    except Exception as e:
        return _json({"names": [], "error": str(e)})


__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
