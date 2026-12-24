# 提交格式

按[约定式提交 1.0.0](https://www.conventionalcommits.org/zh-hans/v1.0.0/)（Conventional Commits）来写：

```
类型(范围): 一句话说清改了什么

- 细节放正文，分条写；一句话够了就不写正文
```

比如 `feat: 标签栏右键能加进稍后读`、`fix(search): 修好退格补网址`。

- **类型：** `feat` 新功能，`fix` 修问题，`refactor` 重构，`perf` 提速，`style` 只动代码排版，`docs` 文档和许可，`test` 测试，`build` 构建和依赖，`chore` 其他杂事。界面样式的改动算 `feat` 或 `fix`，不算 `style`。
- **范围：** 可以不写。要写就用英文小写，和 `src` 里的目录对得上，比如 `search`、`wallpaper`、`popup`。
- **标题：** 用中文，尽量不超过 30 个字，结尾不加句号。装不下就拆成几个提交，或者把细节挪到正文。
- **不兼容的改动：** 在冒号前加 `!`，正文末尾另起一段写 `BREAKING CHANGE: 会影响什么`。
- **署名：** 作者和提交者都是 1Dot，不加 `Co-authored-by`。
