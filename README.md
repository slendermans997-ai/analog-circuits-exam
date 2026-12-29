# 模拟电路 · 期末刷题台

把《模拟电路》复习题里的 **选择、填空、判断** 抽出来，按原书 7 个章节重排的静态刷题网站。

- 在线访问：[https://slendermans997-ai.github.io/analog-circuits-exam/](https://slendermans997-ai.github.io/analog-circuits-exam/)
- 本地使用：直接双击 `index.html` 即可，不需要安装或启动服务。
- 原复习题：`source/analog-circuits-review-questions.docx`
- 答案解析：`source/analog-circuits-questions-answers.pdf`（46 页）

![首页预览](docs/preview-home.png)

![章节刷题界面](docs/preview-chapter.png)

## 初版功能

- 首页 7 个章节入口，显示每章题量、题型分布和已答进度。
- 章节页按原书知识板块展示题目，可用「全部 / 填空 / 选择 / 判断」筛选。
- 每道题下面有「显示答案 / 隐藏答案」按钮；答案下面同时显示原书 **解析**。
- 页面顶部有「显示所有答案」和「清除所有答案」：
  - 显示所有答案会把整章答案和解析一起展开（再点一次收起）。
  - 清除所有答案会清掉本章已选选项、已填文本，并收起答案。
- 选择题点选项，判断题选“正确 / 错误”，填空题按空输入文本。
- 作答和填空文本会保存在浏览器 `localStorage`，刷新不丢；顶部显示已答进度。
- 支持桌面和手机响应式布局。

## 题库构成

共 **361** 道（原书 401 道编号题中的选择、填空、判断）：

| 题型 | 数量 |
| --- | ---: |
| 选择题 | 150 |
| 填空题 | 111 |
| 判断题 | 100 |

按 7 个章节划分：

| 章节 | 主题 | 题量 |
| --- | --- | ---: |
| 01 | 半导体二极管、三极管 | 66 |
| 02 | 整流、滤波与稳压电路 | 40 |
| 03 | 基本放大电路 | 80 |
| 04 | 反馈放大器 | 38 |
| 05 | 集成运算放大器 | 60 |
| 06 | 功率放大器 | 55 |
| 07 | 电子实验基础 | 22 |

> 原书 40 道「分析计算题」不在本版刷题列表中。

## 数据与提取

- `data/questions.json` / `data/questions.js`：整理后的题库数据（`window.ANALOG_BANK`）。
- `assets/q/image*.jpg|png`：原复习题 DOCX 中的 12 张图片，按题号挂到对应题目下。
- `scripts/build_bank.py`：从两个原始文件生成题库的脚本。

提取与合并方式：

1. 以《模拟电路复习题_答案与解析》为题干、答案、解析的来源；
2. 选择题的 A/B/C/D 选项从原复习题 DOCX 中提取，并与答案字母对齐；
3. 填空题用题干里的连续下划线分空，与答案（按顶层分号切分）对齐；
4. 原 DOCX 中的电路图、示波器截图等按文档顺序定位到题目；像“同上图”这类题共用同一张图；
5. 清洗选项末尾粘连的答题括号，并把 Word Symbol 字体里的 `μ` 等符号还原。

重新生成数据：

```powershell
pip install pymupdf python-docx
python scripts/build_bank.py
```

对应依赖也写在 `scripts/requirements.txt` 里。

> 原书个别题目本身存在表述或答案口径上的小差异；本版按《答案与解析》原文录入。如与老师讲义不一致，以课程要求为准。

## 目录

```text
index.html                 页面入口
styles.css                 界面样式
app.js                     路由、章节渲染、答案显示、作答保存
data/questions.json        整理后的题库（JSON）
data/questions.js          同上的浏览器脚本版本
assets/q/                  原 DOCX 里用到的 12 张题目配图
assets/favicon.svg         站点图标
source/                    原复习题 DOCX 与答案解析 PDF
scripts/build_bank.py      PDF + DOCX → 题库的生成脚本
```

## 部署

网站是纯静态文件，仓库已开启 GitHub Pages，从 `main` 分支根目录发布。
推送到 `main` 后等一分钟左右即可在
[https://slendermans997-ai.github.io/analog-circuits-exam/](https://slendermans997-ai.github.io/analog-circuits-exam/)
看到更新。

需要重新开启时，在仓库的 **Settings → Pages → Source** 中选择
**Deploy from a branch → main → / (root)** 即可。

## 后续可加

- 自动判分 / 错题本
- 按已答 / 未答、章节内小节进一步筛选
- 随机抽题 / 模拟考试
- 把 40 道分析计算题也做成可练习模式
