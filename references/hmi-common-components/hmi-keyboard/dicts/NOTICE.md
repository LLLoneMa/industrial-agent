# 词组词库来源

`phrases.json` 转换自 [pinyin](https://github.com/hotoo/pinyin) 4.0.0 包中
`src/data/phrases-dict.ts`（发布包 source map 内的原始数据）。作者：闲耘 / hotoo。
原包声明 MIT 授权：https://hotoo.mit-license.org/ 。下附 MIT 授权声明。

转换保留中文词组的首个列出读音，去除声调，用 `'` 分隔音节；按首字母分组，
同音词以逗号分隔。`HmiKeyboard` 直接读取这一格式。
另补充世界、生产、速度、张力、设备、机组、参数、控制、温度、报警、确认、取消、印刷、控制中心。

约 4.1 万个词组；覆盖范围受原始数据限制，不表示包含所有常用词或全部多音字读法。
上游 chowder.json 本次下载失败，因此未将其不完整数据加入应用。

## MIT License

Copyright (c) hotoo (闲耘)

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
