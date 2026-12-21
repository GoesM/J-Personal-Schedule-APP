# J人日程APP 私有同步服务

每个实例对应一个人的数据空间。管理员为不同设备签发不同授权码。每个有效授权码都能读写整个空间，可单独吊销。服务端保存设备令牌的 SHA-256 摘要。应用数据在 HTTPS 通道中传输，数据库及备份为明文，主机管理员能读取。请限制主机、快照和备份权限。

## 部署分支

主仓库的 `.github/workflows/deploy.yml` 在 main 更新 server/ 或工作流文件时测试并发布 deploy 分支。也可在 GitHub Actions 里从 main 手动运行 Publish server branch。分支根目录直接对应 server/，提交消息记录来源版本。不需要将服务器 SSH 密钥、地址、证书或数据放到 GitHub。

分支只负责分发服务端代码。服务器管理员审核差异后执行安装，GitHub Actions 不登录生产主机。首次可从主仓库 server/ 直接部署，后续可使用以下命令。

```bash
git clone --single-branch --branch deploy https://github.com/GoesM/J-Personal-Schedule-APP.git jschedule-src
cd jschedule-src
git log -1 --oneline
```

## 首次安装

适用于带 systemd、Python 3.10+、Gunicorn 和 Nginx 的 Ubuntu。先准备一个可访问的 HTTPS 站点及匹配地址的有效证书。示例路径须换成实际站点文件。Nginx 工作进程组为 www-data。仅向外提供 HTTPS，Gunicorn 使用本机 Unix 套接字。

```bash
sudo apt-get install python3 gunicorn nginx curl
sudo bash install.sh /etc/nginx/sites-available/calendar
sudo systemctl status jschedule --no-pager
curl -fsS https://calendar.example.org/jschedule/health
```

私有证书可在健康检查时使用 `curl --cacert /path/to/server.crt`。正常响应为 `{"ok":true}`。匿名访问 `/jschedule/v1/status` 应收到 401。

安装脚本先测试，备份原配置到 /etc/jschedule/，已有数据库会创建在线快照。脚本为单一 HTTPS server 块插入专用 include 并运行 nginx -t。若同一文件有多个 server 块，请手工在目标 TLS 块内加入下面这行，保留行首四个空格，再执行安装。已有宽泛路由时请确认没有抢先匹配 /jschedule/。

```nginx
    include /etc/nginx/snippets/jschedule.conf;
```

代码在 /opt/jschedule，数据库在 /var/lib/jschedule/schedule.sqlite3。服务以 jschedule 系统用户启动。检查日志用 `sudo journalctl -u jschedule -n 40`。安装失败时检查脚本打印的配置备份位置，确认原站点可访问。

## 签发、吊销与备份

在可信终端使用以下命令。将输出的地址和设备授权码两行一起粘贴到客户端设置。每次签发都会生成新令牌，只在签发时显示一次。请勿将命令输出发送到聊天、CI 日志或提交到源码仓库。

```bash
set -euo pipefail
manage() { sudo -u jschedule python3 -B /opt/jschedule/manage.py "$@"; }
url=https://calendar.example.org/jschedule
pin=ca
# 使用自签证书时，取消下一行注释并填入服务器实际公开叶证书路径。
# pin=$(sudo openssl x509 -in /path/to/server.crt -outform DER | sha256sum | cut -d' ' -f1)
printf '%s\njs1.%s.%s\n' "$url" "$pin" "$(manage issue phone)"
```

公共 CA 模式使用系统信任链。私有证书使用 DER 指纹，同时核验有效期及地址。证书换发后，使用新的指纹重新配对并吊销旧设备码。建议在证书到期前安排续期。更换主机时先验证新证书和备份，确保数据空间一致。

```bash
manage list
# 仅在核对设备数字 ID 后执行
# manage revoke 3
manage backup "/var/lib/jschedule/backups/$(date -u +%Y%m%dT%H%M%SZ).sqlite3"
```

吊销阻止下次请求，无法清除已离线缓存在设备上的记录。备份包含授权状态，应保存加密异机副本。恢复前停止服务，保留当前库及 WAL/SHM 文件的完整副本，移开这些旧文件后再把已校验快照恢复到原路径，属主 jschedule、权限 0600。启动后检查健康、设备列表和数据，重新吊销快照之后已失效的授权。若客户端提示云端进度回退，先核对备份及本机待上传内容，再重新配对。

## 更新

```bash
git fetch origin deploy
git diff HEAD..origin/deploy
git merge --ff-only origin/deploy
sudo bash install.sh /etc/nginx/sites-available/calendar
```

## 协议与测试

- GET /health 只返回健康状态。其余接口需要 Authorization Bearer 设备令牌。外部访问时在接口前加 /jschedule。
- GET /v1/status 只返回 instance 与 cursor。POST /v1/sync 接收 instance、cursor 和 changes，响应包含下一页 cursor、more 和 changes。空 changes 只拉取。
- 每次最多 128 条、3 MiB。操作使用 kind 和 op.id 唯一标识，重复提交不重复写入。不同内容共用同一 ID 时整批回滚并返回 409。客户端通过版本父子关系识别并发编辑。
- 在本目录执行 `python3 -B -m unittest -v test_api`。测试只创建临时数据库。
