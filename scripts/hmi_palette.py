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
    for suffix in ('', *(f'[data-hmi-palette="p{n}"]' for n in range(2, 10))):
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


def swatch(prefix, color):
    return f'![]({prefix}swatches/{color[1:]}.svg) `{color}`'


def replace_palette(doc, content):
    before, body = doc.read_text(encoding='utf-8').split(START)
    _, after = body.split(END)
    return doc, before + START + '\n\n' + content + '\n\n' + END + after


def samples():
    themes = list(palettes())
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
        names = ['雾蓝银白', '海军蓝与琥珀', '石墨冰蓝', '紫夜玫瑰', '松绿香槟', '麦田暖白', '冰灰靛青', '瓷灰孔雀蓝', '深灰熔橙']
        rows = ['| 用途 | CSS 变量 | ' + ' | '.join(f'配色{n} · {name}' for n, name in enumerate(names, 1)) + ' |',
                '| ' + ' | '.join(['---'] * (len(names) + 2)) + ' |']
        for name, label in COLORS.items():
            cells = [label, f'`--theme-{name}`']
            cells.extend(swatch(prefix, theme[name]) for theme in themes)
            rows.append('| ' + ' | '.join(cells) + ' |')
        yield replace_palette(doc, '\n'.join(rows))


if __name__ == '__main__':
    for path, content in samples():
        if path.exists() and path.read_text(encoding='utf-8') == content:
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding='utf-8')
