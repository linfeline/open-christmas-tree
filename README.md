# 🎄 Open Christmas Tree · 圣诞快乐

张开手，圣诞树散成一片星光。握拳，星光又聚成树。比个耶，拆开树下的礼盒，读一封写给你的贺卡。

**[点亮圣诞树](https://linfeline.github.io/open-christmas-tree/)** · [观看 23 秒演示 · GitHub Pages](https://linfeline.github.io/open-christmas-tree/docs/preview.mp4) · [下载完整源码](https://github.com/linfeline/open-christmas-tree/archive/refs/heads/main.zip) · [下载单文件观赏版](https://github.com/linfeline/open-christmas-tree/raw/refs/heads/main/standalone.html)

[![拆开礼盒，读一张圣诞贺卡。点击观看演示](docs/gift.webp)](https://linfeline.github.io/open-christmas-tree/docs/preview.mp4)

[在 GitHub 仓库中查看或下载演示视频](docs/preview.mp4)

## 选一棵喜欢的树

| 鎏金星河 | 冰晶螺旋 |
| :---: | :---: |
| ![金色粒子树](docs/golden-tree.jpg) | ![冰蓝螺旋树](docs/ice.webp) |
| **玫瑰心愿** | **雪夜松林** |
| ![粉色爱心](docs/rose.webp) | ![雪松绿圣诞树](docs/pine.webp) |

拖动旋转，点空白处放烟花。右上角的设置里可以换主题、选背景、编辑贺卡、添加照片和更换音乐。

## 伸手试试

<img src="docs/guide.webp" alt="五个手势的操作示意" width="260" align="right">

打开 **设置 → 开启手势**，允许使用摄像头，再关掉设置面板。手掌放在画面中央，每个动作稍停一下。

| 手势 | 效果 | 键盘 |
| --- | --- | --- |
| 🖐️ 张开手掌 | 散开 | S |
| ✊ 握拳 | 聚树 | T |
| ✌️ 比耶 | 拆礼盒、读贺卡 | G |
| 👌 比 OK | 打开相册，松开再比翻页 | P、←、→ |
| 双手食指交叉成 × | 回到主页 | Esc 关闭弹窗 |

没有摄像头也能玩，打开「手势指南」直接点图标。空格切换散开和聚树，F 放烟花，M 播放或暂停音乐。

<br clear="both">

## 把照片放进烟花

1. 在「照片」里删掉不需要的示例插画，添加自己的照片。含示例最多 10 张，每张不超过 10 MB。
2. 在「烟花」里选出想展示的照片，点「预览照片烟花」。
3. 在「贺卡」里写好称呼、祝福和署名，保存后拆开礼盒。还可以选一首本地音乐，文件不超过 30 MB。

**照片、贺卡和音乐保存在当前浏览器。** 手势识别在设备上运行，网页不会上传摄像头画面或你选的文件。把网址发给朋友，对方看到的是默认内容。清除站点数据会删除本地设置和照片。

## 在自己的电脑上运行

完整版需要支持 WebGL 的浏览器。下载源码并解压，在有 `index.html` 的目录打开终端，运行以下命令。

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Windows 也可以用 `py -m http.server 8000 --bind 127.0.0.1`。打开 [localhost:8000](http://localhost:8000/)，无需安装 npm 依赖。部署到其他设备访问时，请使用 HTTPS 才能开启摄像头。

- 想直接双击打开，选 `standalone.html`。它保留四个主题、礼盒、烟花和八音盒，不含手势、照片上传和贺卡编辑。
- 想在大屏上循环展示，打开 [自动演示模式](https://linfeline.github.io/open-christmas-tree/?demo=1)。设备较慢时可用 [低画质模式](https://linfeline.github.io/open-christmas-tree/?quality=low)。
- 想改默认祝福，编辑 [js/card.js](js/card.js)。主题和手势参数在 [js/config.js](js/config.js)，手势判断在 [js/handPose.js](js/handPose.js)。公开仓库里只放可以公开的内容。

## 来源与许可

基于 [Grand Luxury Tree](https://github.com/timo8848/gesture-Christmas_tree-3d_with_photo) 改编，感谢 Pan Wang。项目代码采用 [MIT 许可](LICENSE)。

3D 场景使用 Three.js，手势识别使用 MediaPipe Tasks Vision 和 Hand Landmarker。运行库、模型随仓库提供，首次开启手势时加载。第三方组件的来源和许可见 [NOTICE](js/vendor/NOTICE.txt)。
