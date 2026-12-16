<script setup lang="ts">
import { uiText } from '../../i18n/index';

import type { EngineeringState, UnitProcess } from '../../domain/processEngineering';
defineProps<{
  id: string;
  unit: UnitProcess;
  reference: boolean;
  blocked: boolean;
  restoreEnabled: boolean;
  mounting?: EngineeringState['mounting'][string];
  firstPass?: EngineeringState['firstPass'][string];
  batchResult?: string;
  preResult?: string;
}>();
defineEmits<{ save: []; restore: []; mount: []; capture: [] }>();
</script>

<template>
  <aside class="phase-detail" :aria-label="uiText(id + ' 相位操作与读回')">
    <header class="phase-detail-heading">
      <h3>{{ uiText(id) }}</h3>
      <span>{{ uiText(reference ? '基准色组' : '参与色组') }}</span>
    </header>
    <div class="phase-roller">
      <span>{{ uiText("版辊") }}</span><strong>{{ uiText(unit.rollerId) }}</strong>
    </div>
    <fieldset :disabled="blocked" class="phase-detail-actions">
      <template v-if="!reference">
        <button :aria-label="uiText('保存 ' + id)" @click="$emit('save')">{{ uiText("保存相位") }}</button>
        <button v-if="restoreEnabled" :aria-label="uiText('恢复 ' + id)" @click="$emit('restore')">{{ uiText(" 恢复相位 ") }}</button>
      </template>
      <button :aria-label="uiText('装版定位 ' + id)" @click="$emit('mount')">{{ uiText("装版定位") }}</button>
      <button v-if="!unit.secondPass" :aria-label="uiText('记录首遍基准 ' + id)" @click="$emit('capture')">{{ uiText(" 记录首遍基准 ") }}</button>
    </fieldset>
    <p v-if="reference" class="phase-reference-note">{{ uiText("基准组不适用相位保存、恢复与补偿。") }}</p>
    <dl class="phase-readback">
      <div>
        <dt>{{ uiText("装版读回") }}</dt>
        <dd>
          {{
            uiText(mounting
              ? `${mounting.angle.toFixed(2)}° · ${mounting.stoppedAtPoint ? '定点停止已读回' : '定位已读回'}`
              : '未定位')
          }}
        </dd>
      </div>
      <div>
        <dt>{{ uiText("首遍基准") }}</dt>
        <dd>{{ uiText(firstPass ? `${firstPass.phase.toFixed(3)} mm` : '未记录') }}</dd>
      </div>
      <div>
        <dt>{{ uiText("印刷遍次") }}</dt>
        <dd>{{ uiText(unit.secondPass ? '二次印刷' : '首遍') }}</dd>
      </div>
    </dl>
    <div v-if="batchResult || preResult" class="phase-target-result" role="status">
      <p v-if="batchResult">{{ uiText("批量相位：") }}{{ uiText(batchResult) }}</p>
      <p v-if="preResult">{{ uiText("预对版：") }}{{ uiText(preResult) }}</p>
    </div>
  </aside>
</template>

<style scoped>
.phase-detail {
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--ui-border);
  border-radius: 10px;
  background: var(--ui-surface);
}
.phase-detail-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.phase-detail .phase-detail-heading h3 {
  margin: 0;
  font-size: 24px;
}
.phase-detail-heading span {
  color: var(--ui-accent);
  font-size: 16px;
}
.phase-roller {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin: 10px 0 14px;
  overflow-wrap: anywhere;
}
.phase-roller span,
.phase-reference-note,
.phase-readback dt {
  color: var(--ui-muted);
  font-size: 16px;
}
.phase-roller strong {
  font-size: 18px;
  font-weight: 500;
}
.phase-detail-actions {
  border: 0;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  min-width: 0;
}
.phase-detail-actions button {
  min-height: 48px;
  padding: 8px;
  border: 1px solid var(--ui-border);
  border-radius: 7px;
  background: var(--ui-soft);
  color: var(--ui-text);
  font-size: 18px;
  cursor: pointer;
}
.phase-detail-actions button:disabled {
  opacity: 0.45;
  cursor: default;
}
.phase-detail-actions button:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}
.phase-detail-actions button:hover:not(:disabled) {
  background: var(--ui-hover);
  border-color: var(--ui-accent);
}
.phase-detail .phase-readback {
  display: block;
  margin: 14px 0 0;
  border-top: 1px solid var(--ui-border);
}
.phase-readback > div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  padding-top: 6px;
}
.phase-readback dd {
  margin: 0;
  text-align: right;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
.phase-target-result {
  margin-top: 10px;
  padding-top: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  border-top: 1px solid var(--ui-border);
  overflow-wrap: anywhere;
}
.phase-target-result p {
  margin: 0;
}
</style>
