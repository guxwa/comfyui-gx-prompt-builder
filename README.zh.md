# comfyui-gx-prompt-builder

[English](README.md) | [日本語](README.ja.md) | **[教程](docs/TUTORIAL.zh.md)**

ComfyUI 的提示词组合工具。在侧边栏浏览通配符和标签文件（YAML / TXT），把需要的行放进各个分区，输出正面和负面提示词。

第一次使用？**[介绍页面](https://prompt-builder.omeso.jp/)**（日文）配有界面截图，还可以在浏览器中试用通配符。

![界面](docs/images/overview_zh.png)

界面语言跟随 ComfyUI 的语言设置：简体中文、繁体中文、英文、日文。其他语言显示英文。

## 安装
### 使用 ComfyUI Manager（推荐）
1. 打开 ComfyUI 右上角的 **管理扩展**
2. 搜索 `gx Prompt Builder`，按 **安装**
3. 重启 ComfyUI

按钮的名称和位置可能因 ComfyUI 版本而异。

### 使用 Git
```
cd ComfyUI/custom_nodes
git clone https://github.com/guxwa/comfyui-gx-prompt-builder.git
```
重启 ComfyUI 即可。

无需安装其他内容。

第一次使用时，通配符、标签和提示词的示例会复制到 ComfyUI 的 `user/gx-prompt-builder` 文件夹，马上就能试用。

`basic-wildcards.yaml` 收录了 434 个基础词汇（英文，全年龄），包括发型、服装、姿势、场景、光线、画风等。如果从 1.0.2 或更早的版本开始使用，不会自动添加：请把本节点文件夹中的 `samples/Wildcards/basic-wildcards.yaml` 复制到自己的通配符文件夹，然后按侧边栏的 **↻**。

## 快速开始
打开 ComfyUI 左侧的 **模板**，在左侧列表最下方展开 **扩展**，选择 **comfyui-gx-prompt-builder**，再打开示例工作流：

| 工作流 | 内容 | 模型 |
|---|---|---|
| `1_quick_start` | 分区与通配符 | 不需要 |
| `2_text_to_image_sdxl` | Illustrious / SDXL 完整出图流程 | 需要自备 SDXL 模型 |
| `3_tags_and_saved_prompts` | 标签权重、按顺序输出成品提示词 | 不需要 |

每一步的说明请看[教程](docs/TUTORIAL.zh.md)。

要读取自己的文件夹，请修改 `settings.json`（见[设置](#设置)）。

## 节点
| 节点 | 作用 | 输出 |
|---|---|---|
| gx Prompt Builder | 自由添加、重命名、排序分区，分正面和负面。支持模板，可用逗号或自然语言连接 | positive / negative |
| gx Tag Prompt | 按原样输出标签，每行可设权重，可去掉重复标签 | positive / negative |
| gx Wildcard Prompt | 从分类中随机选取，并由本节点直接展开。也会展开前面所连接的文本 | positive / negative |
| gx Saved Prompt | 固定、按顺序或随机输出已保存的提示词，也可从收藏中选取 | positive / negative / name |
| gx Prompt Section | 每个节点一个分区，串联使用 | text |

## 功能
- **搜索**：同时搜索所有文件的分类名称和内容
- **模板**：Illustrious、NoobAI、Anima、Krea 2、Z-Image，可修改，也可添加自己的模板
- **收藏**（☆）：行、分类、文件和成品提示词都可收藏，支持文件夹和拖动排序。不会改动原文件
- **编辑文件**：在侧边栏直接修改。尽可能只改写所编辑的行，每个文件保留最近 10 次的备份
- **保存**：分区可存为预设，行可存为标签或通配符，整个节点可存为成品提示词

## 通配符写法
| 写法 | 含义 |
|---|---|
| `__TOP/category__` | 从分类中选一行 |
| `{a\|b\|2::c}` | 选一个。`2::` 表示出现概率加倍 |
| `{2-3$$, $$a\|b\|c}` | 选 2～3 个，用 `, ` 连接 |
| `<!lowres!>` | 把这部分移到负面提示词 |

## 文件
- `.yaml` / `.yml`：层级不限。也可写成 `显示名称: 值`，只有值会进入提示词
- `.txt`：每行一项

成品提示词的写法：
```yaml
分类:
  标题:
    style: prose          # 可省略：以句子方式连接各分区
    sections:
    - name: 主体
      items:
      - 1boy, black hair
      - {text: glasses, on: false}   # 已关闭的项目
    - name: 负面
      neg: true
      items:
      - lowres
```

## 设置
要读取自己的文件夹，请修改 `user/gx-prompt-builder/settings.json`：

1. 按侧边栏的 **⚙**，查看设置文件的位置
2. 用记事本等打开它，把 `path` 改成自己的文件夹并保存。路径请用 `/` 分隔，不要用 `\`
3. 按侧边栏的 **↻**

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

出于安全考虑，不能在 ComfyUI 界面中更改文件夹。如果本节点自己的文件夹中有 `settings.json`，则优先使用它。

| 项目 | 含义 |
|---|---|
| `roots[].label` / `roots[].path` | 侧边栏中显示的名称和文件夹。相对路径以 `settings.json` 所在文件夹为准 |
| `roots[].wildcard` | `true`：可用 `__名称__` 调用 |
| `roots[].prompts` | `true`：存放成品提示词的文件夹 |
| `presets_dir` | 预设、收藏、模板修改和备份的保存位置。相对路径的规则同上 |

## 许可证
MIT
