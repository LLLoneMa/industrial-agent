"""Attach only Copilot's assistant folder; preserve unrelated JSONC workspace text."""
import json
from pathlib import Path
import re
import tempfile


class Document:
    def __init__(self, text):
        self.text = text
        self.masked = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*|/\*.*?\*/',
                             lambda m: m.group(1) or re.sub(r'[^\r\n]', ' ', m.group()), text, flags=re.S)
        clean = re.sub(r'("(?:\\.|[^"\\])*")|,\s*(?=[}\]])', lambda m: m.group(1) or '', self.masked)
        self.data = json.loads(clean)
        self.tokens = list(re.finditer(r'"(?:\\.|[^"\\])*"|true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\]:,]', self.masked))

    def end(self, index):
        if self.tokens[index].group() not in ('{', '['):
            return index
        depth = 0
        for cursor in range(index, len(self.tokens)):
            value = self.tokens[cursor].group()
            depth += (value in ('{', '[')) - (value in ('}', ']'))
            if depth == 0:
                return cursor
        raise ValueError('workspace 结构不完整')

    def object_at(self, keys):
        index = 0
        for key in keys:
            if self.tokens[index].group() != '{':
                raise ValueError('workspace 设置必须是对象')
            cursor, matches = index + 1, []
            while self.tokens[cursor].group() != '}':
                name = json.loads(self.tokens[cursor].group())
                value = cursor + 2
                if name == key:
                    matches.append(value)
                cursor = self.end(value) + 1
                if self.tokens[cursor].group() == ',':
                    cursor += 1
            if len(matches) != 1:
                raise ValueError('workspace 属性缺失或重复：' + key)
            index = matches[0]
        return index

    def append(self, keys, fragment):
        index = self.object_at(keys)
        closing = self.tokens[self.end(index)].start()
        opening = self.tokens[index].end()
        inside = self.masked[opening:closing].rstrip()
        separator = ',' if inside and not inside.endswith(',') else ''
        newline = '\r\n' if '\r\n' in self.text else '\n'
        return self.text[:closing] + separator + newline + '  ' + fragment + newline + self.text[closing:]

    def remove_folder(self, root, parent):
        start = self.object_at(['folders'])
        cursor = start + 1
        for folder in self.data['folders']:
            end = self.end(cursor)
            if isinstance(folder, dict) and isinstance(folder.get('path'), str) and (parent / folder['path']).resolve() == root:
                first, last = self.tokens[cursor].start(), self.tokens[end].end()
                if self.tokens[end + 1].group() == ',':
                    last = self.tokens[end + 1].end()
                elif self.tokens[cursor - 1].group() == ',':
                    first = self.tokens[cursor - 1].start()
                return self.text[:first] + self.text[last:]
            cursor = end + 1
            if self.tokens[cursor].group() == ',':
                cursor += 1
        return self.text


def attach_assistant(workspace_file, business_root, dry_run=False, native_root=False):
    path = Path(workspace_file).absolute()
    root = Path(business_root).resolve()
    if path.is_symlink() or not path.is_file() or not root.is_dir():
        raise ValueError('需要已有业务根目录及非符号链接 workspace 文件')
    original = path.read_bytes()
    text = original.decode('utf-8-sig')
    document = Document(text)
    if not isinstance(document.data, dict) or not isinstance(document.data.get('folders'), list):
        raise ValueError('workspace 必须含 folders 数组')
    original_backup = path.with_name(path.name + '.industrial-agent.bak')
    removed = False
    # Remove the former parent entry only if the legacy install backup proves it was added.
    def has_root(data, target):
        return any(isinstance(f, dict) and isinstance(f.get('path'), str)
                   and (path.parent / f['path']).resolve() == target for f in data.get('folders', []))
    if has_root(document.data, root) and original_backup.is_file() and not original_backup.is_symlink():
        old = Document(original_backup.read_text(encoding='utf-8-sig')).data
        if isinstance(old, dict) and isinstance(old.get('folders'), list) and not has_root(old, root):
            text = document.remove_folder(root, path.parent)
            removed = True
    folder = root / '.github'
    workspace_folder = root if native_root else folder
    document = Document(text)
    if not has_root(document.data, workspace_folder):
        text = document.append(['folders'], json.dumps({'name': 'industrial-agent', 'path': str(workspace_folder)}, ensure_ascii=False))
    document = Document(text)
    settings = document.data.get('settings', {})
    if not isinstance(settings, dict):
        raise ValueError('workspace settings 必须是对象')
    if settings.get('chat.useAgentSkills') is False or settings.get('github.copilot.chat.codeGeneration.useInstructionFiles') is False:
        raise ValueError('工作区显式禁用技能或指令；保留用户设置，不自动启用')
    if 'settings' not in document.data:
        text = document.append([], '"settings": {}')
    locations_to_add = [('chat.instructionsFilesLocations', 'instructions'), ('chat.agentFilesLocations', 'agents')]
    if not native_root:
        locations_to_add.append(('chat.agentSkillsLocations', 'skills'))
    for key, suffix in locations_to_add:
        document = Document(text)
        locations = document.data['settings'].get(key, {})
        if not isinstance(locations, dict):
            raise ValueError(key + ' 必须是路径映射对象')
        location = str(folder / suffix)
        if locations.get(location) is False:
            raise ValueError('路径已被用户禁用，保留设置：' + location)
        if key not in document.data['settings']:
            text = document.append(['settings'], json.dumps(key) + ': {}')
        if locations.get(location) is not True:
            text = Document(text).append(['settings', key], json.dumps(location, ensure_ascii=False) + ': true')
    Document(text)  # Validate before any write.
    changed = text != original.decode('utf-8-sig')
    if changed and not dry_run:
        backup = path.with_name(path.name + '.assistant-folders.bak')
        if backup.is_symlink():
            raise ValueError('备份路径为符号链接，保留 workspace')
        if not backup.exists():
            with backup.open('xb') as handle:
                handle.write(original)
        if path.read_bytes() != original:
            raise ValueError('workspace 已被其他操作修改，请重新读取')
        encoded = text.encode('utf-8')
        if original.startswith(b'\xef\xbb\xbf'):
            encoded = b'\xef\xbb\xbf' + encoded
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(encoded)
        try:
            temporary.chmod(path.stat().st_mode & 0o777)
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)
    return {'changed': changed, 'folder': str(folder), 'removed_legacy_root': removed,
            'retained_existing_root': has_root(Document(text).data, root) and not native_root,
            'native_root': native_root, 'workspace_folder': str(workspace_folder)}
