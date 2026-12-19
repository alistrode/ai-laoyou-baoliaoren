# 运行时静态镜像（不入库）

`issue.json` 是 `data/issue.json` 的静态镜像，供服务在尚未准备就绪时兜底；它由 `npm run collect` 在运行时生成。仓库不提交该镜像。
