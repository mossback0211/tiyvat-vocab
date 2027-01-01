# 第三方数据与许可

本项目学习侧数据（`english/`）建立在下列来源之上；`raw/` 原文库不受词典数据影响。

## ECDICT

- 来源：<https://github.com/skywind3000/ECDICT>
- 用途：提取中文释义、词性、`exchange` 词形链接，以及 `zk`/`gk`/`cet4`/`cet6`/`ky`/`toefl`/`ielts`/`gre` 考纲标签，用于释义补充、词形归并和五级难度分类。
- 许可：MIT License，Copyright (c) 2025 Linwei。
- 本项目使用其 CSV 中的 `word`、`translation` 等字段，解析/精简后写入 `data/word_meta.jsonl` 和 `app/data.js`。

## vocab-wordbank（C3H3-AI）

- 来源：<https://github.com/C3H3-AI/vocab-wordbank>
- 用途：初中英语、高中英语、高考核心 3500、Michael 高考词汇的词头名单，合并后写入 `annotations/exam_lists/simple.txt`、`gaokao.txt`。
- 许可：MIT License，Copyright (c) 2026 C3H3-AI。
- 上游词表来自 KyleBing、lilinji 等公开资料；本项目只保留词头名单用于难度分层。

## DictionaryData（LinXueyuanStdio）

- 来源：<https://github.com/LinXueyuanStdio/DictionaryData>
- 用途：`5·3中考英语核心词汇`、`初中英语词汇乱序版`、`星火最新高考词汇必背乱序版` 的词头名单，合并后写入 `annotations/exam_lists/simple.txt`、`gaokao.txt`。
- 许可：Apache License 2.0；许可证副本见 [`licenses/Apache-2.0.txt`](licenses/Apache-2.0.txt)。
- 本项目只保留词头名单用于难度分层，未复制其释义或其他内容。

## WordNet

- 来源：Princeton University WordNet 3.0，经 NLTK 数据包 <https://github.com/nltk/nltk_data> 获取。
- 用途：构建时判断一个词形是否本身是独立名词/动词，并补充 ECDICT 词形链接的缺口（比较级、最高级、复数等）；运行应用不需要 WordNet。
- 许可：WordNet 3.0 License；许可证副本见 [`licenses/WordNet-3.0.txt`](licenses/WordNet-3.0.txt)。

## ipa-dict

- 来源：<https://github.com/open-dict-data/ipa-dict>
- 用途：`en_UK.txt`、`en_US.txt` 提供英式/美式 IPA。
- 许可：MIT License，Copyright (c) 2016 dohliam。

### MIT License 文本

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## NLTK

- 来源：<https://www.nltk.org/>，Apache License 2.0。
- 用途：构建时对例句做词性标注，用于挑选与例句词性匹配的释义和识别无谓语的短语式片段；运行应用不需要 NLTK。
- 当前工作区的 `english/.deps/` 是构建时使用的本地依赖，不随网页应用加载。

## 有道词典 / 有道发音

- 来源：<https://dict.youdao.com/>（公开词典 JSON 接口与发音接口）。
- 用途：为可学词条提供主要的完整中文义项、英/美音标（与在线单词发音音频同源），并补足词条的多词性释义。网页端在英/美音标均来自有道时优先请求其音频，否则回退到浏览器系统语音。
- 有道数据/音频并非本项目自有或 MIT 数据；本项目未将完整有道词库重新分发，只保留学习所需的音标/释义字段和构建缓存。若公开分发或商业使用，请自行核验有道及游戏文本相关条款。

## 游戏文本

《原神》游戏文本、名称及相关内容的权利归其权利人所有；本项目为非官方个人学习工具，与米哈游无关联。
