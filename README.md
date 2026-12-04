# VisionMaster 交付文档生成

用 VM 流程截图和操作说明制作客户培训及项目验收文档。站点首页直接进入交付文档编辑器。 [打开交付文档生成](https://fish404-yes.github.io/visionmaster-guide/)

## 学习资料

中文 VM 算子手册和应用案例依据 VisionMaster 4.4.3 整理，包含 22 个可检索算子和 3 个实操案例。

- [查算子](https://fish404-yes.github.io/visionmaster-guide/operators.html)
- [看实操案例](https://fish404-yes.github.io/visionmaster-guide/cases.html)

## 实操工具

- [双 Mark 调机台](https://fish404-yes.github.io/visionmaster-guide/debug.html) 可逐步检查正常轮次、点序接反、固定点复拍换算异常和缺 B 点。
- [项目选型](https://fish404-yes.github.io/visionmaster-guide/selector.html) 按动作目标、拍照张数和相机安装位置查看流程。
- [工位验收表](https://fish404-yes.github.io/visionmaster-guide/checklist.html) 可记录 XYR 公差和实测结果并打印成一页 A4。
- [现场坐标复算](https://fish404-yes.github.io/visionmaster-guide/review.html) 可核对标准件与当前件 A/B、对照 VM 读数、预览偏心抓取点，并把记录带入验收表。
- [客户交付文档](https://fish404-yes.github.io/visionmaster-guide/delivery.html) 可为截图加编号、箭头和框，保存或迁移项目包，带入验收记录，并检查缺项后导出 A4 PDF。
  调机时可在「待整理截图」连续粘贴图片、留下随手记，再拖入空图文卡或新建卡。待整理内容和随手记随草稿及项目包保存。
  每张图文卡可开启「正常／异常对照」，分别添加和标注两张截图。两张图在同一页 PDF 展示，关掉选项可用单图版式并保留草稿中的对照资料。
  填写项目资料时可实时预览 PDF 首页。开启阅读指引后，可按卡片定位到当前版式的页码，验收版也会列出已有验收记录。
  首页自动列出图文目录和页码，点击条目可跳转到相应内容。
  项目资料可从工位照片或现有图文卡选择封面主图。开启正常／异常对照的卡片会按处理手册排版，可补充异常判断和恢复条件。
  可以先套用六步双 Mark 模板，再一次导入多张截图。截图按文件名顺序填入无图的卡片，可以拖动左侧缩略图所在行排序。
  同一份草稿可导出培训版与验收版。培训版按相邻短卡合页，验收版附现场记录。编辑后自动保存到本浏览器，并恢复上次编辑的卡片。

## 案例

| 案例 | 练习内容 |
| --- | --- |
| 三圆点计数 | 图像源、Blob 分割、面积筛选和数量判定，提供 4 张 BMP |
| 两拍双 Mark 托盘定位 | 配对两次曝光、统一坐标、比较中点和方向角，提供接线图、两段 VM 脚本、5 张 BMP 和换算系数 |
| 胶路跟随与断胶检测 | 工件定位、位置修正、跟随找边、缺陷汇总，提供原创图解和既有 SDK 试验结果 |

案例页注明试验范围。样图、数值练习和既有本机 SDK 验证可以用来理解行为。现场精度、标定、光照和通信需要按工位联调。

## 本地预览和维护

在仓库根目录运行 `python -m http.server 5186 --bind 127.0.0.1`，打开 [本地预览](http://127.0.0.1:5186/)。发布使用 GitHub Pages 从 `main` 分支的根目录读取静态文件。

| 内容 | 维护入口 |
| --- | --- |
| 算子条目、手册页码、案例关联 | [assets/operators.js](assets/operators.js) |
| 案例流程、接线说明、参数与结果 | [assets/cases.js](assets/cases.js) |
| 现场问题与算子、案例的搜索关联 | [assets/search.js](assets/search.js) |
| Blob 样图切换和双 Mark 练习 | [assets/exercises.js](assets/exercises.js) |
| 可直接导入 VM 的合成样图 | [samples](samples/) |
| 页面样式 | [assets/site.css](assets/site.css) |

站点是独立学习资料。VisionMaster 及相关模块名称属于海康机器人。[海康机器人 VisionMaster 产品页](https://www.hikrobotics.com/en/machinevision/visionmaster/)
