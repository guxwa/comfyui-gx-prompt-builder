# comfyui-gx-prompt-builder

[日本語](README.ja.md)

A prompt-building toolkit for ComfyUI. Browse your wildcard and tag files (YAML / TXT) in a sidebar, collect lines into named sections, and output positive and negative prompts.

> **Note:** The interface is currently in Japanese. The table under [Interface words](#interface-words) lists what the main buttons mean.

## Install
```
cd ComfyUI/custom_nodes
git clone https://github.com/guxwa/comfyui-gx-prompt-builder.git
```
Restart ComfyUI. There is nothing else to install.

On first use, sample wildcards, tags and prompts are copied to `user/gx-prompt-builder` inside your ComfyUI folder, so you can try everything right away.

## Quick start
1. Add the node **gx Prompt Builder** (menu: gx / Prompt Builder).
2. Click a section in the node. The green frame marks where new lines go.
3. Open **gx Prompt Builder** in the left sidebar, open a file, and press **＋** (or drag a line onto the node).
4. Connect `positive` and `negative` to your text encoders.
5. If you use wildcards, pass the text through **gx Wildcard Prompt**, which expands them.

To load your own folders, press **⚙** in the sidebar. For safety, folders can only be changed from the PC that runs ComfyUI.

## Nodes
| Node | What it does | Outputs |
|---|---|---|
| gx Prompt Builder | Free sections: add, rename, reorder, positive or negative. Templates, comma or prose joining | positive / negative |
| gx Tag Prompt | Outputs the chosen tags as they are, with a weight per row. Can drop duplicates | positive / negative |
| gx Wildcard Prompt | Picks random lines from categories and expands them by itself, including text from connected nodes | positive / negative |
| gx Saved Prompt | Outputs saved prompts: fixed, in order, or random. Can pick from favorites | positive / negative / name |
| gx Prompt Section | One section per node, chained together | text |

## Features
- **Search** in category names and contents, across all files
- **Templates** for Illustrious, NoobAI, Anima, Krea 2 and Z-Image. You can edit them or add your own
- **Favorites** (☆) for lines, categories, files and prompts, with folders and drag sorting. Your files are not changed
- **File editing** from the sidebar. Only the edited lines are rewritten where possible, and the last 10 versions of each file are kept as backups
- **Saving** sections as presets, lines as tags or wildcards, and whole nodes as finished prompts

## Wildcard syntax
| Syntax | Meaning |
|---|---|
| `__TOP/category__` | Pick one line from a category |
| `{a\|b\|2::c}` | Pick one. `2::` makes it twice as likely |
| `{2-3$$, $$a\|b\|c}` | Pick two or three and join them with `, ` |
| `<!lowres!>` | Move this part to the negative prompt |

## Files
- `.yaml` / `.yml`: any depth. A line can also be `label: value`; only the value goes into the prompt
- `.txt`: one item per line

Finished prompts look like this:
```yaml
Category:
  Title:
    style: prose          # optional: join sections as sentences
    sections:
    - name: Subject
      items:
      - 1boy, black hair
      - {text: glasses, on: false}   # switched off
    - name: Negative
      neg: true
      items:
      - lowres
```

## Settings
Settings are saved in `user/gx-prompt-builder/settings.json`. A `settings.json` in this node's own folder is used first if there is one.

| Key | Meaning |
|---|---|
| `roots[].label` / `roots[].path` | Name shown in the sidebar, and the folder. Relative paths start from the folder of `settings.json` |
| `roots[].wildcard` | `true`: lines can be called as `__name__` |
| `roots[].prompts` | `true`: the folder holds finished prompts |
| `presets_dir` | Where presets, favorites, template changes and backups are saved |

## Interface words
| Japanese | English |
|---|---|
| 欄 | Section |
| ひな形 | Template |
| つなぎ：タグ / 文章 | Join: tags / prose |
| 保存 / 呼出 | Save / Load |
| 完成文 | Finished (saved) prompt |
| お気に入り | Favorites |
| 編集 | Edit files |
| 控え | Backups |
| 固定 / 順番 / ランダム | Fixed / In order / Random |

## License
MIT
