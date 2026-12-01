window.VM_CASES = [
  {
    id: "blob-count",
    title: "三圆点计数",
    category: "存在性与数量检测",
    keywords: ["圆点计数", "找黑点", "Blob 数量", "面积筛选"],
    excerpt: "在灰度图上分割黑色区域，按面积剔除杂点，用数量条件判定恰好三个。",
    cover: "assets/case-blob.png",
    coverAlt: "灰底图像中有三个黑色圆点",
    operators: ["image-source", "blob"],
    flow: [
      { label: "输入", nodes: [["图像源", "加载 640 × 480 灰度图", "image-source"]] },
      { label: "提取", nodes: [["Blob分析", "按灰度分割并筛选面积", "blob"]] },
      { label: "判断", nodes: [["数量判断", "Blob 数量等于 3 时为 OK", "blob"]] },
    ],
    sections: [
      {
        id: "setup", title: "在 VM 里接线",
        html: `
          <ol>
            <li>添加<strong>图像源</strong>，选本地图像，载入下方 3 点 BMP，先单次运行验证图像源。</li>
            <li>添加<strong>Blob分析</strong>，在输入图像处订阅图像源的输出图像。让 ROI 盖住所有可能的圆点。</li>
            <li>按下表设置阈值、面积和数量范围。运行整个流程，打开 Blob 模块的结果，查看连通域轮廓、数量和模块状态。</li>
          </ol>
          <div class="table-wrapper" tabindex="0" role="region" aria-label="Blob 参数表">
            <table>
              <thead><tr><th scope="col">设置</th><th scope="col">样图值</th><th scope="col">观察什么</th></tr></thead>
              <tbody>
                <tr><th scope="row">灰度范围</th><td>0 ～ 128</td><td>三个黑点进入前景，灰色背景留在前景外。</td></tr>
                <tr><th scope="row">面积范围</th><td>5000 ～ 8000 px²</td><td>单个圆点实测 6493 px²。面积太小或太大的区域被过滤。</td></tr>
                <tr><th scope="row">数量判断</th><td>启用，下限 3，上限 3</td><td>满足数量范围时，模块状态为 OK。</td></tr>
              </tbody>
            </table>
          </div>`,
      },
      {
        id: "samples", title: "切换样图看结果",
        exercise: "blob",
        html: `
          <p>切换图像，看这组参数在本机 VM 4.4.3 SDK 的结果。下载 BMP 后可以在 VM 的图像源里逐张运行。</p>`,
      },
      {
        id: "debug", title: "只改一个条件试试",
        html: `
          <p>换成 2 点图，保持灰度和面积范围不动，只把数量上下限都改为 2。再次运行，<strong>BlobNum 仍是 2，模块状态由 NG 变为 OK</strong>。这样能单独验证数量条件。</p>
          <p>若明明有圆却输出 0，先看分割预览里还有没有圆。分割后有、筛选后才消失时，再查 ROI 和面积范围。若两个点粘成一块，先观察阈值和图上有没有连通，再调整光照或分割。</p>
          <p class="source-note">样图均为合成灰度图。3、2、4、0 点在既有方案的保存前、重载后及新进程中得到相同数量，四组 ErrorCode 都为 0。</p>`,
      },
    ],
  },
  {
    id: "dual-mark",
    title: "两拍双 Mark 托盘定位",
    category: "腕上相机定位",
    keywords: ["两张照片各一个Mark", "两张图两个Mark", "标定映射", "拍照位置", "示教基准", "中点偏移", "P−F", "缺B点", "双点定位"],
    excerpt: "相机分两次拍 A、B。先把两个圆心放到同一坐标系，再比较中点和 A→B 的方向。",
    cover: "assets/case-marks.png",
    coverAlt: "标准 A 到 B 基线和一条轻微旋转的当前基线",
    operators: ["image-source", "blob", "script", "condition-branch", "point-to-point", "circle", "calib-transform", "calculator", "send-data"],
    flow: [
      { label: "两次曝光", nodes: [["第 1 拍", "图像 A + 当时 TCP 的 P_A", "image-source"], ["第 2 拍", "图像 B + 当时 TCP 的 P_B", "image-source"]] },
      { label: "两路取点与换算", nodes: [["Blob分析", "每路取得一个有效质心", "blob"], ["脚本", "按 P − F 换成公共 XY", "script"]] },
      { label: "合成基线", nodes: [["条件分支", "两点有效才继续", "condition-branch"], ["点点测量", "点 1 接 A，点 2 接 B", "point-to-point"]] },
      { label: "按模式处理", nodes: [["示教", "保存 M₀、R₀", "script"], ["生产", "检查基准并输出 ΔX、ΔY、ΔR", "script"]] },
    ],
    sections: [
      {
        id: "wiring", title: "VM 接线图与端口",
        html: `
          <div class="lesson-action">
            <div><h3>两路找点，共用一套测量</h3><p>A、B 同一轮有效才合流。测量之后由 Mode 决定存基准还是算偏移。</p></div>
            <a class="button button-primary" href="diagrams/dual-mark-wiring.html">打开接线图</a>
          </div>
          <div class="table-wrapper" tabindex="0" role="region" aria-label="双 Mark 模块订阅表">
            <table class="wiring-table" role="table">
              <thead role="rowgroup"><tr role="row"><th scope="col">模块</th><th scope="col">订阅什么</th><th scope="col">运行时看什么</th></tr></thead>
              <tbody role="rowgroup">
                <tr role="row"><th scope="row" role="rowheader">1 Blob找MarkA<br>3 Blob找MarkB</th><td role="cell" data-label="订阅">分别订阅 0 图像源A 和 2 图像源B 的输出图像。</td><td role="cell" data-label="查看">两路各找到一个质心。查看 BlobNum、CentroidX、CentroidY。</td></tr>
                <tr role="row"><th scope="row" role="rowheader">4 坐标换算与校验</th><td role="cell" data-label="订阅">从两路 Blob 订阅数量、模块状态和质心 XY。</td><td role="cell" data-label="查看">本轮成立时 PairOK 为 1，输出 AX、AY、BX、BY。</td></tr>
                <tr role="row"><th scope="row" role="rowheader">5 两点有效</th><td role="cell" data-label="订阅">订阅坐标换算的 PairOK。</td><td role="cell" data-label="查看">PairOK 为 1 时进入点点测量。任一 Mark 缺失时，OffsetValid 保持为 0。</td></tr>
                <tr role="row"><th scope="row" role="rowheader">6 点点测量</th><td role="cell" data-label="订阅">点 1 的 XY 接 AX、AY，点 2 的 XY 接 BX、BY。</td><td role="cell" data-label="查看">PointMidX、PointMidY、P2P1Angle、P2P1Dist。</td></tr>
                <tr role="row"><th scope="row" role="rowheader">7 示教或检测</th><td role="cell" data-label="订阅">订阅点点测量的状态、中点、方向角和距离。读取全局变量 Mode。</td><td role="cell" data-label="查看">示教写 BaseX、BaseY、BaseR。生产查看 DX、DY、DR 与 OffsetValid。</td></tr>
              </tbody>
            </table>
          </div>`,
      },
      {
        id: "vm-practice", title: "按三组样图走一遍",
        html: `
          <div class="lesson-action">
            <div><h3>下载跟做资料</h3><p>离线接线图、两段 VM 脚本、五张合成 BMP 和测试步骤。</p></div>
            <a class="button" href="samples/dual-mark/dual-mark-materials.zip" download>下载跟做资料 ZIP</a>
          </div>
          <ol>
            <li><strong>示教。</strong> 选标准 A、标准 B，把 Mode 设为 0 后单次执行。预期 BaseX = 90 mm、BaseY = 0 mm、BaseR = 0°，BaselineValid 变为 1。</li>
            <li><strong>生产。</strong> 两路分别换成当前 A 和当前 B，把 Mode 设为 1 后单次执行。预期 OffsetValid = 1，DX = +4 mm、DY = −3 mm、DR ≈ +4.94°。</li>
            <li><strong>验证异常分支。</strong> 保持当前 A，把 B 换成缺点图，再执行一轮。预期 B 的候选数为 0，OffsetValid 变为 0。重新换回当前 B 可以用已保存的基准继续计算。</li>
          </ol>
          <p class="callout">先在 VM 的模块结果里核对候选数，再看全局变量。OffsetValid 为 1 时，偏移才属于本轮有效数据。</p>`,
      },
      {
        id: "capture", title: "把两张图和拍照位配成一轮",
        html: `
          <ol>
            <li>机械手移到第一拍位置，等到位后曝光，把 A 图与当次 TCP 的 X、Y 绑定到一起。第二拍同样保存 B 图和对应的 X、Y。</li>
            <li>用同一轮编号收齐两次结果。VM 可分别做 A、B 取点分支，等两个圆心都有效，再进入合成计算。若缺图、找不到点或长度超限，本轮判为无效。</li>
            <li>本练习两拍时工具姿态与拍照高度固定，机械手只在 XY 平移。样图分别用 Blob 提取唯一亮区域的中心，阈值 150，面积 200 ～ 1400 px²。视觉条件合适时，也可以用圆查找输出的圆心。</li>
          </ol>
          <p class="callout">A、B 分开拍，各图的圆心像素都以自己的图像原点计数。先统一物理坐标，再连成同一根 A→B 箭头。</p>`,
      },
      {
        id: "calibration", title: "为什么样例用 P − F",
        html: `
          <p><strong>P</strong> 是实际拍照时的 TCP 坐标。标定时，机械手带着相机在 XY 平面平移，多次拍同一个固定 Mark。每次记录圆心像素和拍照 TCP。用这些配对数据拟合 <strong>F</strong>，就能查出某个像素位置对应的等效 TCP 坐标。从标准到当前，P−F 的变化表示 Mark 在公共 XY 中的相对移动。</p>
          <pre class="formula">F_x = 180 − 0.25 × u      F_y = 47.5 + 0.25 × v
A   = P_A − F_A          B   = P_B − F_B</pre>
          <p>以标准 A 为例，圆心像素是 (320, 210)，代入得到 F_A = (100, 100) mm。P_A 同样是 (100, 100) mm，两者相减得到 A = (0, 0) mm。标准 B 算得 (180, 0) mm。</p>
          <p>现场使用自己的标定文件。若标定已经输出同一基座中的 Mark 坐标，直接用该坐标。若标定输出的是相机局部坐标，则按相机安装关系和曝光时机器人位姿换算到共同坐标。这里的 F 系数只配套这组样图。</p>`,
      },
      {
        id: "measure", title: "同一套测量，示教存基准、生产做差",
        html: `
          <p>点点测量让点 1 一直接 A、点 2 一直接 B，选择 −180° 至 180° 的输出范围。示教与生产调用同一组测量参数。示教成功后保存当时的中点 M₀ 和方向角 R₀。生产时读当前 M、R，和示教值做差。</p>
          <pre class="formula">M  = ((A_x + B_x) / 2, (A_y + B_y) / 2)
V  = (B_x − A_x, B_y − A_y)
R  = atan2(V_y, V_x) × 180 / π
ΔX = M_x − M₀_x       ΔY = M_y − M₀_y
D  = R − R₀
ΔR = D − 360 × floor((D + 180) / 360)</pre>
          <p>公式采用图中 X 向右、Y 向上的约定。用 VM 角度输出联调时，示教与生产保持同一设置。让托盘做一次已知方向的小角度转动，确认它对应的 VM 角度和机器人角度符号。比如标准 179°、当前 −179°，规整后的角差是 +2°。</p>
          <p>如果标准放料点 G₀ 离中点有一段距离，先把这段偏移 G₀−M₀ 按 ΔR 转过去，再加到当前中点 M。这样托盘原地转动时，偏心的放料点也会跟着转。</p>`,
      },
      {
        id: "experiment", title: "改坐标，观察中点和角差",
        exercise: "marks",
        html: `
          <p>输入当次拍照 TCP 的 X、Y 和圆心像素 u、v，观察两根基线怎样分开。标准基线始终为 A₀ = (0, 0) mm、B₀ = (180, 0) mm。</p>
          <p><a href="debug.html?scene=order&amp;step=3">去调机台单步检查点序、标定和缺 B 点</a></p>
          <p><a href="review.html">用自己工位的坐标复算，并查看偏心抓取点</a></p>`,
      },
      {
        id: "downloads", title: "下载样图和两拍记录",
        html: `
          <div class="table-wrapper" tabindex="0" role="region" aria-label="双 Mark 样图下载表">
            <table>
              <thead><tr><th scope="col">输入组</th><th scope="col">第一拍</th><th scope="col">第二拍</th><th scope="col">预期结果</th></tr></thead>
              <tbody>
                <tr><th scope="row">标准托盘</th><td><a href="samples/dual-mark/standard-a.bmp" download>标准 A</a></td><td><a href="samples/dual-mark/standard-b.bmp" download>标准 B</a></td><td>M₀ = (90, 0) mm，R₀ = 0°</td></tr>
                <tr><th scope="row">偏移托盘</th><td><a href="samples/dual-mark/shifted-a.bmp" download>当前 A</a></td><td><a href="samples/dual-mark/shifted-b.bmp" download>当前 B</a></td><td>+4 mm、−3 mm、+4.935304°</td></tr>
                <tr><th scope="row">缺 B 点</th><td><a href="samples/dual-mark/shifted-a.bmp" download>当前 A</a></td><td><a href="samples/dual-mark/missing-b.bmp" download>缺失 B</a></td><td>本轮无效</td></tr>
              </tbody>
            </table>
          </div>
          <div class="related-links"><a class="button" href="samples/dual-mark/pairs.json" download>下载拍照 XY 记录</a><a class="button" href="samples/dual-mark/calibration.json" download>下载样例标定系数</a></div>
          <p class="source-note">既有本机测试覆盖 VM 4.4.3 SDK、合成图、模拟拍照位和本机通信。转到现场时，用工位标定、真实拍照位置和已知移动量复核。</p>`,
      },
    ],
  },
  {
    id: "glue-tracking",
    title: "胶路跟随与断胶检测",
    category: "点胶质量检测",
    keywords: ["胶线断了", "缺胶", "偏胶", "胶宽", "胶路卡尺", "ROI跟随"],
    excerpt: "先定位工件，再让卡尺沿着胶路找两侧边缘，区分胶线偏位、变细和断开。",
    cover: "assets/case-glue.png",
    coverAlt: "沿弯曲蓝色胶线排列的横向卡尺示意",
    operators: ["image-source", "fast-match", "position-correction", "edge-pair-defect", "condition-branch"],
    flow: [
      { label: "输入", nodes: [["图像源", "每轮采集当前工件", "image-source"]] },
      { label: "定位", nodes: [["快速匹配", "用稳定的孔位或金属边找工件", "fast-match"], ["位置修正", "生成与工件位姿对应的参考", "position-correction"]] },
      { label: "沿路找边", nodes: [["边缘对模型缺陷检测", "按示教路径分路布置卡尺", "edge-pair-defect"]] },
      { label: "汇总", nodes: [["条件检测", "定位有效且各路满足工艺条件"]] },
    ],
    sections: [
      {
        id: "principle", title: "先跟工件，再在局部找边",
        html: `
          <p>把工件上的稳定孔位或轮廓设成匹配模板。位置修正让胶路检测的 ROI 随工件整体平移、旋转。在当前图中，每个卡尺横过胶路，找胶线的两条边。两条边之间的距离用于看宽度，两条边的中间用于看偏胶。</p>
          <figure class="example-figure">
            <img src="assets/glue-explainer.png" width="1080" height="430" alt="左图的胶线连续但略有弯曲，卡尺大多同时找到两侧边。右图出现间隙，连续几把卡尺找不到胶线边缘。">
            <figcaption>原创示意。横线代表沿路径布置的卡尺，橙色区域是连续找不到两侧边的部位。</figcaption>
          </figure>
          <p class="callout">画面上胶线略弯时，两条边仍能在搜索带内找到。若有一段连续找不到边缘，再结合最小缺口长度判定断胶。</p>`,
      },
      {
        id: "setup", title: "先调通一条，再展开多路",
        html: `
          <ol>
            <li>在一张合格图上训练<strong>快速匹配</strong>。选孔位、边缘等稳定特征，抓取平移或旋转后的图片复查匹配位置。</li>
            <li>把匹配位姿交给<strong>位置修正</strong>。让检测模块订阅当前图像与位置修正结果，观察 ROI 是否随工件一起走。</li>
            <li>加<strong>边缘对模型缺陷检测</strong>。沿一条胶路示教完整起止范围，布置横向找边，结合黑白过渡方向检查两边的叠加结果。再用一张有缺口的图核查断胶位置。</li>
            <li>一条胶路稳定后，按路径或工艺规格复制为多路，用定位与各路检测结果汇总。本例有 7 条胶路。</li>
          </ol>
          <div class="table-wrapper" tabindex="0" role="region" aria-label="胶路试验参数">
            <table>
              <thead><tr><th scope="col">项目</th><th scope="col">既有试验配置</th><th scope="col">调试依据</th></tr></thead>
              <tbody>
                <tr><th scope="row">卡尺间距</th><td>约 5 px</td><td>结合最短缺口和有效采样密度选择。</td></tr>
                <tr><th scope="row">横向搜索总宽</th><td>内胶 144 px，外圈 88 px</td><td>覆盖允许的胶线横移，避开相邻结构边。</td></tr>
                <tr><th scope="row">连续异常阈值</th><td>8</td><td>本机试验约对应 8 个连续异常截面，实际须用缺口样件测。</td></tr>
                <tr><th scope="row">胶宽比例范围</th><td>局部示教宽度的 40% ～ 190%</td><td>用合格胶宽波动和工艺公差收敛上下限。</td></tr>
              </tbody>
            </table>
          </div>`,
      },
      {
        id: "results", title: "怎样验证胶路真的跟上了",
        html: `
          <div class="table-wrapper" tabindex="0" role="region" aria-label="胶路实测结果">
            <table>
              <thead><tr><th scope="col">既有试验输入</th><th scope="col">VM 原生结果</th><th scope="col">应看到的现象</th></tr></thead>
              <tbody>
                <tr><th scope="row">完整工件平移 (+65, −42) px</th><td><span class="result-ok">OK</span></td><td>ROI 随工件移动。</td></tr>
                <tr><th scope="row">完整胶线局部弯曲约 ±22 px</th><td><span class="result-ok">OK</span></td><td>两边仍在有效搜索区。</td></tr>
                <tr><th scope="row">胶线局部横移约 48 px</th><td><span class="result-ng">NG</span></td><td>原生模块报偏胶。</td></tr>
                <tr><th scope="row">已有四处断口或缺端的样件图</th><td><span class="result-ng">NG</span></td><td>工件整体旋转并平移后，仍检出同四处。</td></tr>
              </tbody>
            </table>
          </div>
          <p>整条路径一起错位时，先看匹配位姿到位置修正的订阅。只有某一段报错时，检查该段卡尺有没有抓到旁边的结构边。给搜索范围、边缘阈值、允许偏位各留一次单独的试验。</p>
          <p class="source-note">表格来自既有七路方案的本机 VM 4.4.3 SDK 受控试验，案例插图用于讲解。样品公差、光照变化和毫米精度需在实际工位验收。</p>`,
      },
    ],
  },
];
