"""Three-way merge of the generated section of a customer's host instructions."""
import ast
import difflib
import hashlib
import re


def digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def legacy_base(source, values, expected):
    """Recover the previous template before replacing an older installed skill.

    Older receipts only stored the digest. Read literal fragments and known
    placeholders from the installed renderer, without importing customer code.
    """
    if not source.is_file() or source.is_symlink():
        return None
    try:
        tree = ast.parse(source.read_text(encoding='utf-8'))
        function = next(node for node in tree.body if isinstance(node, ast.FunctionDef)
                        and node.name == 'instruction_block')
        result = next(node.value for node in function.body if isinstance(node, ast.Return))
        fragments = []
        for part in result.values:
            if isinstance(part, ast.Constant) and isinstance(part.value, str):
                fragments.append(part.value)
            elif (isinstance(part, ast.FormattedValue) and isinstance(part.value, ast.Name)
                  and part.conversion == -1 and part.format_spec is None):
                fragments.append(values[part.value.id])
            else:
                return None
        baseline = ''.join(fragments).rstrip('\n')
        return baseline if digest(baseline) == expected else None
    except (SyntaxError, AttributeError, StopIteration, KeyError, UnicodeError):
        return None


def edits(base, version):
    matcher = difflib.SequenceMatcher(None, base, version, autojunk=False)
    return [(start, stop, version[left:right]) for tag, start, stop, left, right
            in matcher.get_opcodes() if tag != 'equal']


def apply_region(base, start, stop, changes):
    result = []
    cursor = start
    for left, right, replacement in changes:
        result.extend(base[cursor:left])
        result.extend(replacement)
        cursor = right
    return result + base[cursor:stop]


def merge_rules(base, local, incoming):
    """Return merged content, retry base and differences that need a decision."""
    if local == base or local == incoming:
        return incoming, incoming, []
    if incoming == base:
        return local, incoming, []
    # One paragraph can contain several independent Chinese instructions.
    def split(text):
        return re.findall(r'[^。；\n]+[。；]?|[。；]|\n', text)

    return merge_parts(base, local, incoming, split,
                       lambda _, ours, theirs: '客户规则：' + ''.join(ours) + '\n新版规则：' + ''.join(theirs))


def merge_lines(base, local, incoming):
    """Merge source lines without printing any customer code in conflict reports."""
    return merge_parts(base, local, incoming, lambda text: text.splitlines(keepends=True),
                       lambda start, *_: start + 1)


def merge_parts(base, local, incoming, split, describe):
    original = split(base)
    changes = sorted((start, stop, side, replacement)
                     for side, version in enumerate((local, incoming))
                     for start, stop, replacement in edits(original, split(version)))
    merged, baseline, conflicts = [], [], []
    cursor = index = 0
    while index < len(changes):
        start, stop = changes[index][:2]
        sides = [[], []]
        while index < len(changes):
            left, right, side, replacement = changes[index]
            if left >= stop and (left, right) != (start, stop):
                break
            sides[side].append((left, right, replacement))
            stop = max(stop, right)
            index += 1
        old = original[start:stop]
        ours, theirs = [apply_region(original, start, stop, side) for side in sides]
        conflict = ours != old and theirs != old and ours != theirs
        merged.extend(original[cursor:start] + (theirs if ours == old else ours))
        baseline.extend(original[cursor:start] + (old if conflict else theirs))
        if conflict:
            conflicts.append(describe(start, ours, theirs))
        cursor = stop
    return (''.join(merged + original[cursor:]), ''.join(baseline + original[cursor:]), conflicts)
