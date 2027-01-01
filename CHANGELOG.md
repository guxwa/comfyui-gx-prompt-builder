# Changelog

## 1.1.0
- Add 434 basic words in 33 categories, and 5 categories that combine them at random (`samples/Wildcards/basic-wildcards.yaml`). They are copied on first use only; see the README to add them to an existing setup

## 1.0.2
- Security: folders can no longer be changed from the ComfyUI screen. Edit `settings.json` instead; ⚙ shows the folders and where the file is
- `settings.json` is created on first use, and ⚙ shows a message if it has a mistake
- A relative `presets_dir` now starts from the folder of `settings.json`

## 1.0.1
- Add an icon for the Comfy Registry

## 1.0.0
First release
- Sidebar, search, favorites, file editing with backups
- Five nodes: Prompt Builder, Tag, Wildcard, Saved Prompt, Section
- 11 editable templates
- English, Simplified Chinese, Traditional Chinese and Japanese interface
- Sample data, three sample workflows and a tutorial
- Folder settings from ⚙
