# GitHub 上传与 Pages 部署说明（Windows）

## 1. 本地仓库

桌面上的 `Intelligent-Rehabilitation-Unit` 文件夹已经是 Git 仓库（`main` 分支）。以后修改文件后，在该文件夹中打开 Git Bash 或 PowerShell：

```bash
git add -A
git commit -m "说明这次改了什么"
git push
```

不会上传的内容（见 `.gitignore`）：
- `source/` 下的任务书 PDF；
- `exports/` 中的运行时输出（`sensitivity.json` 除外）；
- Python 缓存。

## 2. 远程仓库

- 地址：`https://github.com/Andreaspider/Intelligent-Rehabilitation-Unit`（私有）。
- 第一次推送时，Git Credential Manager 会在浏览器中弹出 GitHub 登录，由本人完成。

## 3. 转为公开前的检查

1. 组员同意公开，并确认是否添加许可证（如 MIT）。
2. 仓库中没有任务书原件、个人信息与密钥：
   - 用 `git log --format="%an %ae"` 确认提交作者信息；
   - 确认 `source/` 中只有 README。
3. 在 `docs/AI辅助开发说明.md` 中填写小组分工。

转为公开的位置：仓库 Settings → General → Danger Zone → Change visibility。

## 4. GitHub Pages 在线演示

GitHub Free 只能为**公开**仓库发布 Pages。

1. 仓库 Settings → Pages → Build and deployment，Source 选 "Deploy from a branch"，Branch 选 `main`、目录 `/ (root)`，保存。
2. 一两分钟后网址为 `https://andreaspider.github.io/Intelligent-Rehabilitation-Unit/`。首页是仓库根目录的 `index.html`。
3. 根目录有 `.nojekyll` 文件，防止 Pages 用 Jekyll 处理文件。

在线版本能做与不能做的：

| 页面 | 在线版本 |
|---|---|
| `web/standalone/` 两个单文件版 | 完全可用，不依赖外部 CDN |
| `web/index.html`、`present.html`、`sensitivity.html`、`drawings.html`、`anim3d.html` | 可浏览；Three.js 从仓库内 `vendor/` 加载；"导出"或"保存"按钮需要本地服务，在线不可用 |
| `tests/tests.html` | 可运行，结果只显示在页面上，不会保存 |
| `scenarios/run_all.html` | 能计算，但结果需要写入本地文件，请在本地运行 |
| `web/overlay.html` | 需要任务书 PDF（未公开），在线不可用 |

本仓库内已用本地静态服务器模拟过 Pages 环境（不提供保存接口），结果见 `docs/复现与测试说明.md`。真正的 Pages 网址要等仓库公开后才能访问和验证。

## 5. 课堂演示的备用方案

网络不稳定时，直接双击 `web/standalone/` 中的 HTML 文件，或运行 `start_windows.bat` 后访问 `http://localhost:8765/`。两种方式都不需要联网。
