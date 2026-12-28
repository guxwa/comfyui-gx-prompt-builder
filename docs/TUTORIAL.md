# Tutorial

[中文](TUTORIAL.zh.md) | [日本語](TUTORIAL.ja.md) | [Back to README](../README.md)

You can follow this with the bundled samples. Only step 6 needs a model.

![Overview](images/overview_en.png)

## 1. Open the sample workflow
Open **Templates** in the left sidebar of ComfyUI and expand **Extensions** at the bottom of the list on the left. Choose **comfyui-gx-prompt-builder**, then open `1_quick_start`. Press **Run**. The finished prompt appears in the preview, and it changes on each run.

## 2. Add lines from the sidebar
1. Click a section in **gx Prompt Builder**, for example *Subject*. It gets a green frame and becomes the **target**.
2. Open **gx Prompt Builder** in the left sidebar and open a file.
3. Use the buttons:

| Button | Result |
|---|---|
| **＋** on a line | Adds that exact text |
| **＋__** on a category | Adds the wildcard, so a random line is used each time |
| **🎲** | Shows examples without running |
| **📋** | Copies the text |

You can also drag lines onto a section. In a section, the checkbox turns a line on or off, and clicking the text lets you edit it.

## 3. Expand the wildcards
**gx Prompt Builder** leaves wildcards such as `__SAMPLE/hair__` as they are. Connect it to **gx Wildcard Prompt**, which replaces them with real text. *Last output* in that node shows what was used.

The same seed gives the same result.

## 4. Use a template
Press **Templates ▾** and choose one that fits your model. Templates replace the current sections, so you are asked first if they contain text.

![Templates](images/templates_en.png)

- **Tag models** (Illustrious, NoobAI, Anima): keep **Join: tags**. Lines are joined with commas.
- **Natural-language models** (Krea 2, Z-Image): use **Join: prose**. Sections are joined as sentences.

To keep your own layout, enter a name at the bottom of the list and press **Save**.

## 5. Save and reuse
| What you want to reuse | How |
|---|---|
| One line | **Save** on the line: stored as a tag |
| One section | **Save** on the section: a preset (same set) or a wildcard (one random line) |
| The whole node | **Save prompt** |
| Something you use often | **☆**: collected at the top of the sidebar |

Use saved prompts in **gx Saved Prompt**. *In order* gives the next one on each run, which is handy for batches. See `3_tags_and_saved_prompts`.

## 6. Make an image
Open `2_text_to_image_sdxl`, choose your checkpoint in **Load Checkpoint**, and press **Run**. In your own workflow, connect `positive` and `negative` to the `text` inputs of two **CLIP Text Encode** nodes.

## 7. Use your own files
Press **⚙** in the sidebar to see where `settings.json` is. Open it in a text editor, change `path` to your folder, save, and press **↻** in the sidebar. Write paths with `/`, like `D:/prompts/Wildcards`. See [Settings](../README.md#settings) for a full example.

| Type | Use | In `settings.json` |
|---|---|---|
| Wildcard | Lists you call with `__name__` | Add `"wildcard": true` |
| Tag | Words you pick by hand | Nothing to add |
| Saved prompt | Complete prompts | Add `"prompts": true` |

Example wildcard file:
```yaml
MY:
  coat:
  - red coat
  - long black coat
```
Call it with `__MY/coat__`.

Press **Edit** in the sidebar to change files without leaving ComfyUI. Each change keeps the previous version under **Backups**.

## Troubleshooting
| Problem | What to check |
|---|---|
| `__name__` stays in the prompt | Connect **gx Wildcard Prompt**. If it is listed under *Wildcards not found*, check the spelling and that the folder type is *Wildcard* |
| "No target section" | Click a section in the node once |
| A new file does not appear | Press **↻** in the sidebar |
