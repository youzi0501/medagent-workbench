# 桌面版构建（Linux / Windows）

工作台是 Tauri 2 桌面应用（非网页版）：`pnpm dev` 只是开发预览，
真正的桌面程序按下面构建。

## Linux（实验室/服务器侧构建机）

```bash
# 1) 依赖（Debian/Ubuntu；Fedora/Arch 见 tauri 官网 prerequisite）
sudo apt update && sudo apt install -y \
  libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev

# 2) Rust（已装可跳过）
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# 3) 构建
git clone git@github.com:youzi0501/medagent-workbench.git
cd medagent-workbench && pnpm install
cd apps/desktop && npx tauri build
# 产物：src-tauri/target/release/medagent-workbench（AppImage/deb 在 target/release/bundle）
```

> 仓库内 `scripts/build-linux.sh` 为上述流程的脚本化版本（服务器网络通后
> 直接 `bash scripts/build-linux.sh`）。

## Windows（本机）

```powershell
cd apps/desktop
npx tauri build --no-bundle     # 只编译主程序（跳过安装器）
npx tauri build                 # 完整 NSIS 安装包
```

注意：原仓库的科研 sidecar（opencode/uv/osd 二进制）为可选组件，
医学六页面不依赖它们；`--no-bundle` 可绕过 externalBin 校验直接出可执行。

## 与服务器模型的连接

桌面版无浏览器 CORS 限制，模型配置直接填：
`http://10.163.4.60:11434/v1`（医学 medgemma / 总结 qwen2.5-med）。

## Windows 本机构建的已知阻塞（2026-11-27 实测）

本机开启了 **Smart App Control**（智能应用控制，注册表
`CI\Policy\VerifiedAndReputablePolicyState=1`），系统会拦截一切
新编译的未签名 exe（Rust 构建脚本报 os error 4551）。MSVC 工具链与
`build-desktop.bat`（自动加载 vcvars64）都已就绪，只差这一步：

```powershell
# 管理员 PowerShell（注意：SAC 关闭后无法重新开启，需重装系统）
Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy" `
  -Name VerifiedAndReputablePolicyState -Value 0
# 重启后：cd apps/desktop && cmd /c build-desktop.bat
```

推荐路线：按项目定位**在 Linux 侧构建**（见上文 Linux 章节 / 服务器），
Windows 仅作开发预览（pnpm dev）。
