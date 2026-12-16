<script setup lang="ts">
import { uiText } from '../../i18n/index';

import { ref } from 'vue';
import { useWorkbench } from '../../stores/workbench';
import TouchNumberField from './TouchNumberField.vue';
import { ElTable, ElTableColumn } from 'element-plus';
const s = useWorkbench();
const message = ref('');
function engage(id: string) {
  const z = s.processState.engineering.zones.find((z) => z.id === id)!;
  try {
    s.processAction({ type: 'tension', id: z.id, target: z.target, engaged: !z.engaged });
    message.value = `${z.name}请求已处理，请核对投入状态与实际张力。`;
  } catch (e) {
    message.value = (e as Error).message;
  }
}
</script>
<template>
  <div class="zone-page">
    <div class="zone-guidance"><span>{{ uiText("点击设定值编辑") }}</span><strong>{{ uiText("投入／撤出仅停机操作") }}</strong></div>
    <ElTable role="table" class="hmi-element" :data="s.processState.engineering.zones" row-key="id" :aria-label='uiText("四区段张力")'>
      <ElTableColumn :label='uiText("区段")' min-width="145"><template #default="{ row: z }"><span role="rowheader">{{ uiText(z.id) }} {{ uiText(z.name) }}</span></template></ElTableColumn>
      <ElTableColumn :label='uiText("设定 N")' min-width="185"><template #default="{ row: z }">
            <TouchNumberField
              :label="z.name + '张力设定 N'"
              :value="z.target"
              :min="1"
              :max="500"
              :disabled="
                s.snapshot.quality !== 'valid' ||
                (s.snapshot.running && (!z.engaged || z.quality !== 'valid'))
              "
              :apply="
                (value) =>
                  s.processAction({ type: 'tension', id: z.id, target: value, engaged: z.engaged })
              "
            />
      </template></ElTableColumn>
      <ElTableColumn :label='uiText("投入状态")' min-width="205"><template #default="{ row: z }">
            <button
              :disabled="s.snapshot.running || s.snapshot.quality !== 'valid'"
              @click="engage(z.id)"
            >
              {{ uiText(z.engaged ? '撤出' : '投入') }} {{ uiText(z.name) }}</button
            ><span>{{ uiText(z.engaged ? '已投入' : '未投入') }}</span>
      </template></ElTableColumn>
      <ElTableColumn :label='uiText("实际 N／质量")' min-width="205"><template #default="{ row: z }">
            {{ uiText(z.actual?.toFixed(2) ?? '—') }} / {{ uiText(z.quality === 'valid' ? '有效' : '无效')
            }}<strong
              v-if="
                z.actual !== null &&
                z.engaged &&
                Math.abs(z.actual - z.target) > Math.max(5, z.target * 0.1)
              "
            >{{ uiText(" · 偏差超限") }}</strong
            >
      </template></ElTableColumn>
      <ElTableColumn :label='uiText("摆辊 原始／%")' min-width="180"><template #default="{ row: z }">{{ uiText(z.dancerRaw ?? '—') }} / {{ uiText(z.dancerPercent?.toFixed(1) ?? '—') }}</template></ElTableColumn>
    </ElTable>
    <p role="status">{{ uiText(message) }}</p>
    <p class="zone-note">{{ uiText(" 收卷设定来自已应用曲线；单独调节会平移曲线端点。 ") }}</p>
  </div>
</template>
<style scoped>
.zone-guidance { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; padding: 12px 16px; border-radius: 8px; background: var(--ui-soft); color: var(--ui-muted); font-size: 16px; }
.zone-guidance strong { color: var(--ui-text); font-weight: 500; }
.zone-page :deep(.el-table) { width: 100%; margin: 8px 0; border: 1px solid var(--ui-border); }
.zone-page :deep(.el-table__cell span) {
  margin-left: 10px;
  font-size: 16px;
}
.zone-page p {
  margin: 8px 0;
}
.zone-note {
  color: var(--ui-muted);
}
</style>
