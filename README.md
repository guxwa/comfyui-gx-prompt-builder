# comfyui-gx-prompt-builder

ComfyUI 用のプロンプト組み立てツールです。
ワイルドカードやタグ集（YAML / TXT）を左のサイドバーで探し、欄ごとに組み立てて、ポジティブ／ネガティブの文として出力します。

A prompt-building toolkit for ComfyUI: browse wildcard / tag YAML files in a sidebar, collect tags into named sections, and output positive / negative prompts.

## 機能 / Features

### サイドバー（gx Prompt Builder）
- ファイル → 分類 → 小分類… と、何階層でもたどれる（開いた状態は保持）
- 分類名と中身の両方から検索。結果もツリーの形のまま表示し、検索語を強調
- 中身のプレビュー、コピー、ワイルドカードの試し展開
- 「＋」ボタンやドラッグで、送り先の欄に追加
  - 行：その文をそのまま追加（固定）
  - ワイルドカードの分類：`__ファイル/分類__` を追加（毎回ランダム）

- 完成文（Prompts）：欄の構成ごと保存したプロンプトを一覧し、「呼び出す」で gx Prompt Builder（まとめ）に復元
- まとめノードの「完成文として保存」で、名前と分類を付けて `Prompts` の `my-prompts.yaml` に保存

### お気に入り / Favorites
- 行・分類・ファイル・完成文、ノードの行の「☆」を押すと登録、「★」を押すと外れる（名前の入力は不要）
- サイドバーの一番上にまとまる。フォルダ分けと、ドラッグでの並べ替えができる
- 元のファイルは書き換えず、`presets_dir` の `prompt_builder_favorites.json` に記録する

### ファイルの編集 / Editing files
サイドバーの「編集」を押すと、読み込んでいるすべてのファイルを直せます。
- 行・分類・完成文の追加、書き換え、名前の変更、削除（`.txt` は行だけ）
- 直す所の行だけを書き換えるので、ほかの行のコメントや空行は残る
- 書き換える前の中身を `presets_dir` の `backup` に、1ファイルにつき新しい10回分まで残す。ファイルの行の「控え」から戻せる

### ノード（追加メニュー：gx / Prompt Builder）
| ノード | 内容 | 出力 |
|---|---|---|
| gx Prompt Builder（まとめ） | 欄を自由に追加・名前変更・並べ替え。ポジ欄とネガ欄。ひな形、つなぎ方（タグ／文章）の切り替え | positive / negative |
| gx Tag Prompt（タグ用） | 選んだタグをそのまま出す。行ごとに強さを付けられ、同じタグの2つ目からを消せる | positive / negative |
| gx Wildcard Prompt（ワイルドカード用） | 分類からランダムに選び、**このノードで展開して**出す。行ごとに選ぶ数を決められる。前につないだ文も展開する | positive / negative |
| gx Saved Prompt（完成文用） | 保存した完成文を、固定・順番・ランダムで出す。お気に入りの中からも選べる | positive / negative / name |
| gx Prompt Section（欄） | 1欄ずつ、つないで使う | text |

共通：
- 欄をクリックすると緑の枠になり「送り先」になる
- 項目の並べ替え（ドラッグ）、オン／オフ、直接の書き換え、削除
- 完成形のリアルタイムプレビュー（前につないだノードの分も表示）
- ワイルドカードが入っているときは「🎲 ワイルドカード展開」で展開例を表示
- 欄の「保存」：プリセット（まとめて使い回す）か、ワイルドカード（オンの行からランダム）を選んで保存
- 欄の「呼出」：プリセットの呼び出し（置き換え／追加）
- 行の「☆」：お気に入り
- 行の「保存」：その行に名前を付けて、タグとして保存

### ひな形 / Templates
まとめノードの「ひな形▾」から使います。初期のひな形は11種類です。

| 書き方 | ひな形 |
|---|---|
| どれでも | 2欄、3欄＋ネガ、5欄＋ネガ、2人用 |
| タグ | Illustrious 標準、Illustrious 品質を後ろ、NoobAI、Anima 公式 |
| タグ＋文章 | Anima 混合 |
| 文章 | Krea 2、Z-Image |

- 「今の欄をひな形として保存」で追加。「編集」を押すと、上書き・名前変更・削除・初期に戻すができる
- 変えた分だけを `presets_dir` の `prompt_builder_templates.json` に保存するため、更新しても消えない
- 「つなぎ：文章」にすると、欄どうしをカンマではなく文としてつなぐ（終わりに記号がない欄にはピリオドを足す）

自作分の保存先：
| 種類 | ファイル |
|---|---|
| 完成文 | `Prompts` の `my-prompts.yaml` |
| タグ | `Tags` の `gx-tags.yaml` |
| ワイルドカード | `Wildcards` の `gx-wildcards.yaml`（`__GX/分類/名前__` で呼び出し） |

ComfyUI-Lora-Manager で展開する場合だけ、最初の1回だけ `gx-wildcards` を有効にしてください。

ワイルドカードの展開に、ほかの拡張機能は必要ありません。まとめノードなどの出力を gx Wildcard Prompt（ワイルドカード用）につなぐと、展開した文になります。
ComfyUI-Lora-Manager の Text / Prompt ノードなど、展開できるノードにつないでも使えます。

| 書き方 | 意味 |
|---|---|
| `__ファイルの一番上の分類/分類__` | 分類から1つ選ぶ |
| `{a\|b\|2::c}` | 1つ選ぶ。`2::` は出やすさ |
| `{2-3$$, $$a\|b\|c}` | 2〜3個選んで `, ` でつなぐ |
| `<!lowres!>` | 中身をネガティブ側へ移す |

「順番」は seed の値で決まります。選び方を「順番」にすると、生成のたびに seed が1つずつ増える設定に切り替わります。

## インストール / Install
```
cd ComfyUI/custom_nodes
git clone https://github.com/guxwa/comfyui-gx-prompt-builder.git
```
ComfyUI を再起動してください。

## 設定 / Settings
`settings.example.json` を `settings.json` という名前でコピーし、フォルダの場所を書き換えます。
（`settings.json` が無いときは `settings.example.json` が使われます）

| 項目 | 内容 |
|---|---|
| `roots` | 読み込むフォルダの一覧 |
| `roots[].label` | サイドバーに出す名前 |
| `roots[].path` | フォルダの場所（相対パスはこのノードのフォルダから見た場所） |
| `roots[].wildcard` | `true` にすると、ワイルドカード（`__名前__`）として扱う |
| `roots[].prompts` | `true` にすると、完成文の置き場として扱う（フォルダが無ければ作る） |
| `presets_dir` | プリセットの保存先（省略時はこのノードの `presets` フォルダ） |

対応ファイル：`.yaml` / `.yml`（何階層でも可。`表示名: 値` の形も可）、`.txt`（1行1項目）

### 完成文の書き方 / Finished prompts
```yaml
分類:            # 何階層でも可
  題名:
    sections:
    - name: 主体
      items:
      - 1boy, black hair
      - {text: glasses, on: false}   # オフの項目
    - name: ネガティブ
      neg: true
      items:
      - lowres
```

## ライセンス / License
MIT
