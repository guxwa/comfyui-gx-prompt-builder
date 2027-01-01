# comfyui-gx-prompt-builder

[中文](README.zh.md) | [日本語](README.ja.md) | **[Tutorial](docs/TUTORIAL.md)**

A prompt-building toolkit for ComfyUI. Browse your wildcard and tag files (YAML / TXT) in a sidebar, collect lines into named sections, and output positive and negative prompts.

New here? The **[introduction page](https://prompt-builder.omeso.jp/)** (in Japanese) shows the main features with screenshots and lets you try wildcards in your browser.

![Overview](docs/images/overview_en.png)

The interface follows your ComfyUI language: English, Simplified Chinese, Traditional Chinese or Japanese. Other languages show English.

## Install
### With ComfyUI Manager (recommended)
1. Open **Manage extensions** at the top right of ComfyUI
2. Search for `gx Prompt Builder` and press **Install**
3. Restart ComfyUI

Button names and positions may differ depending on your ComfyUI version.

### With Git
```
cd ComfyUI/custom_nodes
git clone https://github.com/guxwa/comfyui-gx-prompt-builder.git
```
Restart ComfyUI.

There is nothing else to install.

On first use, sample wildcards, tags and prompts are copied to `user/gx-prompt-builder` inside your ComfyUI folder, so you can try everything right away.

`basic-wildcards.yaml` holds 434 basic words for hair, outfits, poses, places, light, art styles and more (all ages). If you have used version 1.0.2 or earlier, it is not added automatically: copy `samples/Wildcards/basic-wildcards.yaml` from this node's folder to your wildcard folder, then press **↻** in the sidebar.

## Quick start
Open **Templates** in the left sidebar of ComfyUI and expand **Extensions** at the bottom of the list on the left. Choose **comfyui-gx-prompt-builder** and open a sample workflow:

| Workflow | What it shows | Model |
|---|---|---|
| `1_quick_start` | Sections and wildcards | Not needed |
| `2_text_to_image_sdxl` | A full image workflow for Illustrious / SDXL | Your own SDXL checkpoint |
| `3_tags_and_saved_prompts` | Tag weights and saved prompts in order | Not needed |

The [tutorial](docs/TUTORIAL.md) explains each step.

To load your own folders, edit `settings.json` (see [Settings](#settings)).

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
To load your own folders, edit `user/gx-prompt-builder/settings.json`:

1. Press **⚙** in the sidebar to see where the file is
2. Open it in a text editor, change each `path` to your folder and save. Write paths with `/`, not `\`
3. Press **↻** in the sidebar

```json
{
  "roots": [
    {"label": "Wildcards", "path": "D:/prompts/Wildcards", "wildcard": true},
    {"label": "Tags", "path": "D:/prompts/Tags"},
    {"label": "Prompts", "path": "D:/prompts/Prompts", "prompts": true}
  ],
  "presets_dir": "Presets"
}
```

For safety, folders cannot be changed from the ComfyUI screen. A `settings.json` in this node's own folder is used first if there is one.

| Key | Meaning |
|---|---|
| `roots[].label` / `roots[].path` | Name shown in the sidebar, and the folder. Relative paths start from the folder of `settings.json` |
| `roots[].wildcard` | `true`: lines can be called as `__name__` |
| `roots[].prompts` | `true`: the folder holds finished prompts |
| `presets_dir` | Where presets, favorites, template changes and backups are saved. Relative paths work as above |

## License
MIT
