# GitHub Pages 部署说明

GitHub Pages 以静态文件提供仓库首页。若仓库所有者已选定公开范围和许可证，可在 Settings → Pages 选择部署分支与根目录。保留根目录的 .nojekyll。私有仓库的可用性与访问范围取决于计划和设置，见 [GitHub 官方文档](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)。

| 页面 | 静态站点 |
|---|---|
| 模块和单文件分析、汇报、详图 | 仓库内资源。导出时浏览器下载文件。 |
| 敏感性 | 读取预计算数据，可现场重算。本地 Python 服务可另存计算结果。 |
| 三维动画与自动检查 | 可看实时动画并执行测试。帧和结果写入目录时需本地服务。 |
| 全部工况、图表数据、任务书叠合 | 使用本地服务。叠合页还需任务书和 PDF.js CDN。 |

仓库发布前需确认衍生成果的公开许可和 Git 作者邮箱。source/task.pdf 与新复现输出由 .gitignore 排除。独立审查使用本地静态服务器测试了项目子路径，部署配置见仓库所有者的 GitHub 设置。
