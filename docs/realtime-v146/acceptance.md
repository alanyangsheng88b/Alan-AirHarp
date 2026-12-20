# V1.46 极速扫弦 · 首批候选验收

基线：V1.45.0 main `dd97d77973f89ad127c9f48337a639ec86d1205c`，独立分支；不改生产或访问权限。见 [架构和线程边界](architecture.svg) 与 [机器可读契约](performance-contract.json)。

- 重现 1：手指先接触 y=.5 弦（.42→.48），下一真实采样点 .73。旧实现超半径丢弃接触并跳过扫掠，实际 2/3；候选在确认穿过旧锚点且未超时才回退扫掠，实际 3/3。正常弹性释放、反向撤回、丢帧和抖动另测，仍保留冷却与距离门槛。
- 重现 2：正时间间隔 3 ms 时原本每次先写入上一帧、再丢弃，实际 0/1；候选保留有效采样，实际 1/1。按运动方向扫 24 条连续显位直弦，旧版与候选都 24/24；这是保护已有功能，不是新发明。极快同弦重复仍受冷却限制，短轨迹未观测到的往返不会预测。
- 额外：仅把自由演奏直接单音/和弦统一到 +8 ms 音频时钟，Tone 全局 lookahead、量化器 snap.at、伴奏、球物理与音色包络不改。已默认为 +8 ms 的 Physical String 不能宣称快 92 ms。将手势调用搬到绘制闸门前，但仍在主线程，保留追踪器限速/帧去重；未承诺相机 30–60 FPS。
- 算法性能：同一云端 Node CPU 正反 A/B 三轮，每轮计时 1,000 个 24 弦扫掠（前 200 热身），旧 p95 0.197/0.251/0.206 ms，候选 0.218/0.288/0.156 ms。达本次合成预算，不宣称算法耗时下降。另首轮并行采样候选 p95 0.928 ms；保留不同负载下差异。细项见 `synthetic-ab.json`，没有将最大值与 p95 混用。
- L1/L2：`npm test` 和 `node --experimental-strip-types scripts/bench-realtime-v146.mjs`。L3：正常 V1.45 工作台浏览器回归加上 `AIRHARP_TEST_DIST=绝对路径 node scripts/browser-realtime-v146-pcm.mjs`；需 Playwright 与 Chromium。PCM 是浏览器母带轮询，不是声卡/扬声器测量；阈值以上首次观测，超出窗口记缺测，不从统计抹掉。
- L4 缺口：Alan 的真实摄像头、Mac/iPhone、同步声学延迟、双手/弯弦专项、60 分钟演奏和重视觉下的 P99；当前未承诺这些通过。若正式验收，保留同一前景、机位、尺寸、音色、音量，比较版本与速度档；高帧率视频及同期音频用于统一物理时间基线。浏览器高画质/均衡/极速设置下一批在有真机数据后再定。

## 浏览器 PCM 样本
正式版和候选使用同一 Chromium 与同一实际鼠标点击位置、同一个音色、原生母带 PCM 轮询阈值 .003。初次正式版 Superwave 观测中位 112.3 ms，候选 52.1 ms（均 5/5）。Physical String 已是低提前量，未证明改善。候选原始样本见 `pcm-candidate.json`。这不是摄像头或扬声器端到端结果，不作为物理延迟达标证据。参考 [Tone.js 时间接口](https://tonejs.github.io/docs/15.5.58/classes/Clock.html) 与 [视频帧回调文档](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback)；是否引入新的调度机制留待真机对照。
