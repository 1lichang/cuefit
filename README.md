# CueFit · 离线字幕校时

手里的 SRT 很早就显示，声音却过了一会儿才出现。CueFit 用已有字幕和同一版本的音频估算整体偏移。它还可以手动平移、用两个同步点纠正线性漂移、检查相邻重叠和过短字幕。所有解析、匹配与时间映射均由 MoonBit 完成。

## 试用

用桌面版 Edge 或 Chrome 打开构建出的 `dist/CueFit.html`。无需启动服务器，也没有联网请求。内置六段测试音的字幕人为提前了 720 毫秒。点“自动校时”，预期读到 +720 ms。播放后对比原始与校正后的字幕，确认后点“导出 SRT”。不会改写输入文件。

1. 分别选择或拖入 UTF-8 SRT 和音频。只有字幕也能手动校正。推荐 WAV 或 MP3，实际解码能力由浏览器决定。音频限 3 秒至 30 分钟、80 MiB 以内。字幕限 4 MiB 且不超过 200 万个 UTF-16 码元。大音频会被整段解码，内存不足时请先切成短片段。
2. 自动校时从原始字幕计算。正值让字幕出现得晚，负值让字幕出现得早。每次都以原始时间为基准。多峰、静音、弱相关、匹配越界等情况会提示并保留参数。相关系数不等于正确率。
3. 如果越播越偏，选“两点校正”。例如早期的原字幕第 5 秒应在第 6 秒显示，后期第 105 秒应在第 107 秒显示，依次填 5、6 和 105、107。两个点之间以及外部都沿同一直线换算。中途剪掉片段要分段处理。
4. 默认保留重叠。勾选修剪会缩短前句，同起点且重叠时拒绝。部分跨过零点的字幕起点会截至零，整条早于零点、超出 99:59:59,999 或丢失时长会拒绝导出。网页另存为带 BOM 的 UTF-8、CRLF 字幕。

### 文件替换与试听检查

桌面端可选中一份 SRT 和一份音频，拖到任意一个文件入口。只要其中一份无效，两份都不会替换。若使用两个入口分开导入，读取失败的一侧需要重新选择，或核对页面上保留的文件名后点击“保留当前内容”。出现错误提示时暂停自动校时和导出。

以下操作可在断网浏览器中复核。

- 用内置示例自动校时后，在播放时间 0.9 秒左右暂停。点“对比原字幕”应显示第一句，再点减号，偏移变为 +620 ms，应回到校正轨，此时第一句还未开始。
- 将一份可用的 SRT 和一份损坏的音频一起拖入。两处文件名和偏移均应保持不变，导出按钮禁用。点“保留当前内容”后可继续原来的工作。
- 单独选择一份有错误的 SRT，再单独换一份可用的音频。字幕错误仍应可见，直至选择有效字幕或确认保留。反过来操作也应如此。

## 构建与验证

需要 [MoonBit 工具链](https://docs.moonbitlang.com/zh-cn/latest/tutorial/tour.html) 和 Node.js 24。无第三方运行库，不需要 npm install。仓库根目录运行以下命令。

```sh
moon check
moon info
moon test --target wasm-gc
moon test --target js
moon run cmd/demo
moon build --target js --release
node scripts/smoke.mjs
node scripts/build.mjs
moon package --list
```

命令行直接校正 PCM16 WAV 时，先完成上面的 JS 编译，再运行下面的命令。输出文件必须尚不存在。静音、歧义匹配、自相矛盾的时间轴或无法支持的编码都会终止操作。第四个参数可选，单位为毫秒。

```sh
node scripts/align.mjs input.srt input.wav corrected.srt 10000
```

命令行示例应输出 Delay: 720 ms 和三条新字幕。脚本测试覆盖单独编译的 ES 模块、三种采样率、反相立体声、正负延时、静音、边界、Unicode 及两点校正。网页构建仅拼装本地代码与可复现的测试信号。持续集成定义见 [.github/workflows/ci.yml](.github/workflows/ci.yml)。

可选的真实朗读回归使用 [Vosk 的 test.wav](https://github.com/alphacep/vosk-api/blob/master/python/example/test.wav)。自行取得该测试文件后运行 `node scripts/speech.mjs /path/to/test.wav`。脚本用 SHA-256 验证固定样本，测试手工标注的三段时间以及人工施加的两组偏移，在 dist 生成对应字幕供浏览器导入。录音没有收录到此仓库中。手工边界有误差，此小样本不能代表其他录音。

另一个回归使用微软 Azure Samples 的 [katiesteve.wav](https://github.com/Azure-Samples/cognitive-services-speech-sdk/blob/master/sampledata/audiofiles/katiesteve.wav)。运行 `node scripts/dialogue.mjs /path/to/katiesteve.wav`。样本不随包分发。`examples/dialogue-late.srt` 用简短的中文提示标记话轮，按独立划定的对白区间整体延后 860 毫秒。将原 WAV 与该字幕导入网页，预期校正 −860 毫秒。换成脚本在 dist 中生成的前置 1340 毫秒静音的 WAV，预期 +480 毫秒。脚本保留 40 毫秒容差。所有测试录音只在本地使用。

## 库接口

所有时间为整数毫秒。包的公开接口见 [pkg.generated.mbti](pkg.generated.mbti)，用法见 [cmd/demo/main.mbt](cmd/demo/main.mbt)。

- `parse_srt` 接受带编号或省略编号的 SRT，可用逗号或小数点分隔毫秒，保留多行及标记。不支持 ASS、VTT、定位后缀和乱序时间。省略编号时按位置补号。无法解析会返回行号。
- `wav_energy` 直接处理小端 RIFF/WAVE 中的 16 位整数 PCM，支持 8 至 96 kHz、单声道或立体声。按各声道功率均值计算，反相信号不会相互抵消。
- `estimate_delay` 接收有序字幕和每 20 毫秒一帧的 RMS 整数 dBFS，限制在 −100 至 0。核心最多接受 3 小时，搜索半径 0.5 至 60 秒，步长 20 毫秒。调用者应先检查 Result，再检查 reliable。
- `shift`、`align_two` 和 `encode_srt` 生成新字幕。编码默认使用 LF。网页适配层单独处理 BOM 和换行符。
- `bridge/` 将核心编译为浏览器可调用的 ES 模块。标准 PCM16 WAV 直接交给 MoonBit 解析并计算帧能量，其他格式尝试浏览器解码，本地 JS 计算帧能量后交给同一个 MoonBit 校时函数。

## 算法与适用范围

用能量直方图的第 12 和 95 百分位估算背景与响度，填平不超过 100 毫秒的短间隙。将字幕区间合并后，对每个候选偏移用前缀和统计两种活动区间的交集。对越出录音的部分按未匹配计分。时间复杂度 O(帧数 + 字幕数 + 合并区间数 × 候选数)。候选与区间的乘积有上限。

至少需要三段由停顿隔开的字幕。若最优相关分低于 0.25、与相距至少 440 毫秒的次峰分差小于 0.045、保留覆盖率不足 90% 或结果落在边界，就拒绝自动应用。上述阈值为工程经验值。方法只看活动区间，不识别文字或说话人。连续配乐、多人重叠、片源剪辑不同及字幕长时间满屏均可能误判。建议试听片头、片中和片尾。

## 开发与许可

采用 MIT 许可，见 [LICENSE](LICENSE)。此项目用 Codex 辅助设计、开发、编写测试和文档。示例测试音由仓库内的确定性程序生成。构建结果包含 MoonBit core 的编译代码，随附其 [许可证](third_party/moonbit-core/LICENSE) 及 [声明](third_party/moonbit-core/NOTICE)，网页页脚也可展开查阅。开发中使用了临时命名空间，正式发布前请先核对注册表权限、仓库地址和版本号。
