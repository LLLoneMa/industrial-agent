import { demoSamples, referenceIssue, structureIssues, unitIds } from './model.mjs';

const ink = ['#547fa4', '#ae557b', '#b59238', '#515e65', '#73947c', '#937e9e', '#b07a5e', '#648e93'];

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
}

function axes(count) {
  return count === 2 ? '双轴' : '单轴';
}

function terminal(label, count) {
  return `<li class="terminal" aria-label="${label}，${axes(count)}">
    <span class="reels" aria-hidden="true"><i></i>${count === 2 ? '<i></i>' : ''}</span>
    <b>${label}</b><small>${axes(count)}</small></li>`;
}

function line(config) {
  const { units, unwind, rewind } = config.structure;
  if (structureIssues(config).length) return '<p class="empty">输入有效结构后可查看走料路径。</p>';
  const stations = unitIds(units).map((id, index) =>
    `<li class="station" data-unit-id="${id}" style="--ink:${ink[index % ink.length]}">
      <span class="roller" aria-hidden="true"></span><b>${id}</b></li>`);
  return `<div class="line-scroll" tabindex="0" aria-label="走料路径，可横向滚动">
    <ol class="machine-line" aria-label="走料顺序">
      ${terminal('放卷', unwind)}${stations.join('')}${terminal('收卷', rewind)}
    </ol></div>`;
}

export function linePanel(config) {
  return `<section class="line-panel" aria-label="设备结构图">
    <div class="panel-heading"><h2>设备结构图</h2><span>走料方向 <b aria-hidden="true">→</b></span></div>
    ${line(config)}</section>`;
}

function choice(value, label, current) {
  return `<option value="${escapeHtml(value)}"${value === current ? ' selected' : ''}>${escapeHtml(label)}</option>`;
}

function axisField(id, label, value) {
  return `<div class="field"><label for="${id}">${label}</label><select id="${id}">${choice(1, '单轴', value)}${choice(2, '双轴', value)}</select></div>`;
}

export function targetOptions(config) {
  const ids = unitIds(config.structure.units);
  const current = config.bindings.registration;
  const missing = !ids.includes(current) ? choice(current, current + '（待修复）', current) : '';
  return missing + ids.map(id => choice(id, id, current)).join('');
}

export function problems(config) {
  const issues = structureIssues(config);
  if (!issues.length && referenceIssue(config)) issues.push(referenceIssue(config));
  return issues;
}

export function editor(config, runtime, failure) {
  return `<div id="line">${linePanel(config)}</div><div id="diff">${changePanel(config, runtime)}</div>
    <form id="config-form" novalidate>
      <section class="settings" aria-labelledby="structure-title">
        <header><h2 id="structure-title">设备结构</h2><p>按本机安装情况填写。</p></header>
        <div class="fields">
          <div class="field"><label for="units">色组数量</label><input type="number" id="units" min="3" max="14" step="1" value="${escapeHtml(config.structure.units ?? '')}" aria-describedby="count-hint">
          <small id="count-hint">3–14 个印刷单元</small></div>
          ${axisField('unwind', '放卷轴数', config.structure.unwind)}
          ${axisField('rewind', '收卷轴数', config.structure.rewind)}
        </div>
      </section>
      <section class="settings" aria-labelledby="binding-title">
        <header><h2 id="binding-title">对象引用</h2><p>指定套准监测页置顶显示的对象。</p></header>
        <div class="field"><label for="registration">套准监测对象</label>
          <select id="registration" aria-describedby="issues">${targetOptions(config)}</select>
          <p id="issues" class="issue" aria-live="polite"></p></div>
      </section>
      <p class="conditions"><b>Mock 发布条件</b> 演示管理员 · 设备已停机</p>
      <div class="action-bar">
        <div class="mock-field"><label for="simulate">模拟加载结果</label>
          <select id="simulate">${choice('ok', '加载成功', failure)}${choice('fail', '加载失败', failure)}</select></div>
        <div class="actions"><button id="save" type="submit">保存草稿</button>
          <button id="publish" type="button" class="primary">发布配置</button></div>
      </div>
    </form>`;
}

export function structureSummary(config) {
  const { units, unwind, rewind } = config.structure;
  return `<dl class="summary" aria-label="结构读回">
    <div><dt>色组数量</dt><dd>${escapeHtml(units ?? '—')} <small>色</small></dd></div>
    <div><dt>放卷轴数</dt><dd>${axes(unwind)}</dd></div>
    <div><dt>收卷轴数</dt><dd>${axes(rewind)}</dd></div>
    <div><dt>套准监测对象</dt><dd>${escapeHtml(config.bindings.registration)}</dd></div>
  </dl>`;
}

export function registrationView(runtime) {
  const target = runtime.bindings.registration;
  // Deterministic illustrative values, keyed by installed PU, never by display order.
  const rows = demoSamples(runtime).map(({ id, longitudinal, lateral }) => `<tr data-unit-id="${id}">
    <th scope="row">${id}</th><td>${id === target ? '监测对象' : '已安装'}</td>
    <td>${longitudinal}</td><td>${lateral}</td></tr>`);
  return `<section class="watch"><span>套准监测对象</span><strong>${escapeHtml(target)}</strong></section>
    <div class="table-scroll"><table><caption>逐色组套准示例读数</caption><thead><tr>
    <th scope="col">印刷单元</th><th scope="col">引用状态</th><th scope="col">纵向偏差 (mm)</th><th scope="col">横向偏差 (mm)</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>`;
}

function unitRange(start, end) {
  return start === end ? 'PU' + start : 'PU' + start + '–PU' + end;
}

export function changePanel(config, runtime) {
  const before = runtime.structure;
  const after = config.structure;
  const changes = [];
  if (unitIds(after.units).length && before.units !== after.units) {
    changes.push(['色组数量', before.units + ' → ' + after.units]);
    if (after.units < before.units) changes.push(['退出色组', unitRange(after.units + 1, before.units) + ' · 发布后保留历史读数']);
    else changes.push(['新增色组', unitRange(before.units + 1, after.units)]);
  }
  for (const [field, label] of [['unwind', '放卷轴数'], ['rewind', '收卷轴数']]) {
    if (before[field] !== after[field]) changes.push([label, axes(before[field]) + ' → ' + axes(after[field])]);
  }
  if (config.bindings.registration !== runtime.bindings.registration) {
    changes.push(['套准监测对象', runtime.bindings.registration + ' → ' + config.bindings.registration]);
  }
  const rows = changes.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
  const empty = structureIssues(config).length ? '请先填写有效的设备结构。' : '结构与引用均无变化。';
  return `<section class="changes" aria-label="相对运行版的变化"><header><h2>相对运行版的变化</h2>
    <span>运行基线 R${runtime.revision}</span></header>${rows ? '<dl>' + rows + '</dl>' : '<p>' + empty + '</p>'}</section>`;
}

export function historyPanel(history) {
  if (!history.length) return '';
  const records = history.slice().reverse().map(({ runtime, samples }) =>
    `<details><summary>R${runtime.revision} · ${runtime.structure.units} 色 · 套准监测对象 ${escapeHtml(runtime.bindings.registration)}</summary>
      <p>放卷${axes(runtime.structure.unwind)} · 收卷${axes(runtime.structure.rewind)}</p>
      <table><caption>R${runtime.revision} 归档的 Demo 读数</caption><thead><tr>
        <th>印刷单元</th><th>纵向偏差 (mm)</th><th>横向偏差 (mm)</th></tr></thead><tbody>
      ${samples.map(row => `<tr><th scope="row">${escapeHtml(row.id)}</th><td>${escapeHtml(row.longitudinal)}</td><td>${escapeHtml(row.lateral)}</td></tr>`).join('')}
      </tbody></table></details>`);
  return `<section class="archive" aria-label="运行历史"><h2>运行历史</h2>${records.join('')}</section>`;
}
