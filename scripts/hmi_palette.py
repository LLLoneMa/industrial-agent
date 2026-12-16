"""Refresh the offline Markdown color samples from the HMI stylesheet."""
from pathlib import Path
import re


REFERENCES = Path(__file__).resolve().parents[1] / 'references'
HMI = REFERENCES / 'hmi'
COLORS = {
    'canvas': '画布底色',
    'panel': '面板底色',
    'primary': '选中与主操作',
    'series': '图表第二序列',
    'on-primary': '主操作文字',
    'text': '正文与读数',
    'text-secondary': '辅助文字',
    'nav': '深色导航底',
    'on-nav': '导航文字',
    'focus': '焦点轮廓',
    'running': '● 运行',
    'warning': '▲ 预警',
    'fault': '◆ 故障',
    'offline': '— 离线',
}
START, END = '<!-- hmi-palette:start -->', '<!-- hmi-palette:end -->'


def palettes():
    css = (HMI / 'index.css').read_text(encoding='utf-8')
    # Read every palette root block, resolving direct aliases after overrides.
    base = {}
    for suffix in ('', *(f'[data-hmi-palette="p{n}"]' for n in range(2, 11))):
        block = css.split(':root' + suffix + ' {', 1)[1].split('}', 1)[0]
        values = base | dict(re.findall(r'--theme-([\w-]+):\s*([^;]+);', block))
        if not suffix:
            base = values
        result = {}
        for name in COLORS:
            value = values[name]
            alias = re.fullmatch(r'var\(--theme-([\w-]+)\)', value)
            if alias:
                value = values[alias[1]]
            if not re.fullmatch(r'#[\dA-Fa-f]{6}', value):
                raise ValueError(f'Expected a hex color for --theme-{name}, got {value}')
            result[name] = value.upper()
        yield result



def palette_examples(themes):
    """Minimal, identical interface fragments for engineers comparing themes."""
    names = ['雾蓝银白', '海军蓝与琥珀', '石墨冰蓝', '紫夜玫瑰', '松绿香槟',
             '麦田暖白', '冰灰靛青', '瓷灰孔雀蓝', '深灰熔橙', '深青荧绿']
    parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="560" viewBox="0 0 1000 560" role="img" aria-labelledby="title desc">',
             '<title id="title">十组 HMI 配色微型界面对照</title>',
             '<desc id="desc">每组使用相同的画布、面板、读数、主操作按钮与双序列线，示例读数不是生产数据。</desc>',
             '<rect width="1000" height="560" fill="#F6F7F9"/>',
             '<g font-family="system-ui, Microsoft YaHei, PingFang SC, sans-serif">']
    for i, (t, name) in enumerate(zip(themes, names)):
        x, y = 16 + (i % 2) * 492, 12 + (i // 2) * 110
        parts.extend([
            f'<g transform="translate({x} {y})">',
            f'<rect width="476" height="98" rx="8" fill="{t["canvas"]}" stroke="#8494A7" stroke-opacity=".35"/>',
            f'<text x="14" y="24" font-size="16" font-weight="600" fill="{t["text"]}">配色{i+1} · {name}</text>',
            f'<rect x="14" y="34" width="448" height="52" rx="5" fill="{t["panel"]}"/>',
            f'<text x="26" y="54" font-size="12" fill="{t["text-secondary"]}">线速度 · 示例</text>',
            f'<text x="26" y="75" font-size="20" font-weight="600" fill="{t["text"]}">128.6 <tspan font-size="12">m/min</tspan></text>',
            f'<path d="M190 68 L212 58 L236 61 L262 49 L290 53 L314 44" fill="none" stroke="{t["primary"]}" stroke-width="2.5"/>',
            f'<path d="M190 75 L212 69 L236 72 L262 62 L290 65 L314 58" fill="none" stroke="{t["series"]}" stroke-width="2"/>',
            f'<rect x="354" y="45" width="94" height="30" rx="5" fill="{t["primary"]}"/>',
            f'<text x="401" y="65" text-anchor="middle" font-size="13" font-weight="600" fill="{t["on-primary"]}">主操作</text>',
            '</g>'])
    return '\n'.join(parts + ['</g></svg>\n'])


def swatch(prefix, color):
    return f'![]({prefix}swatches/{color[1:]}.svg) `{color}`'


def replace_palette(doc, content):
    before, body = doc.read_text(encoding='utf-8').split(START)
    _, after = body.split(END)
    return doc, before + START + '\n\n' + content + '\n\n' + END + after


def samples():
    themes = list(palettes())
    yield HMI / "palette-examples.svg", palette_examples(themes)
    for color in sorted({value for theme in themes for value in theme.values()}):
        yield HMI / 'swatches' / f'{color[1:]}.svg', (
            '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="14" viewBox="0 0 32 14">\n'
            f'  <rect x=".5" y=".5" width="31" height="13" rx="3" fill="{color}" '
            'stroke="#8494A7" stroke-opacity=".55"/>\n</svg>\n'
        )
    primary = '　'.join(f"{label} {swatch('references/hmi/', themes[0][key])}"
                       for key, label in [('canvas', '画布'), ('panel', '面板'), ('primary', '主操作')])
    yield replace_palette(REFERENCES.parent / 'README.md', '**配色1 · 雾蓝银白（默认）**　' + primary)
    for doc, prefix in ((REFERENCES / 'hmi.md', 'hmi/'), (HMI / 'README.md', '')):
        names = ['雾蓝银白', '海军蓝与琥珀', '石墨冰蓝', '紫夜玫瑰', '松绿香槟', '麦田暖白', '冰灰靛青', '瓷灰孔雀蓝', '深灰熔橙', '深青荧绿']
        rows = [' · '.join(f'[配色{n} · {name}](#palette-{n})'
                           for n, name in enumerate(names, 1)), '']
        sources = ['P1-mist.png', 'P2-amber.png', 'P3-graphite.png',
                   'large-screen/S14-crystal.webp', 'large-screen/S5-regional.webp',
                   'large-screen/S9-schedule.webp', 'large-screen/S13-lithography.webp',
                   'large-screen/S15-sorting.webp', 'large-screen/S11-machine-energy.webp',
                   'large-screen/S12-wafer-transfer.webp']
        for n, (title, theme, source) in enumerate(zip(names, themes, sources), 1):
            rows.extend([f'<a id="palette-{n}"></a>', '', f'#### 配色{n} · {title}', '',
                         f'[查看来源参考]({prefix}{source}) · '
                         f'主题：`data-hmi-palette="p{n}"`' + ('（默认）' if n == 1 else ''), '',
                         '| 用途 | 色块与 HEX | CSS 变量 |', '| --- | --- | --- |'])
            for name, label in COLORS.items():
                rows.append(f'| {label} | {swatch(prefix, theme[name])} | `--theme-{name}` |')
            rows.append('')
        yield replace_palette(doc, '\n'.join(rows))


if __name__ == '__main__':
    for path, content in samples():
        if path.exists() and path.read_text(encoding='utf-8') == content:
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')
