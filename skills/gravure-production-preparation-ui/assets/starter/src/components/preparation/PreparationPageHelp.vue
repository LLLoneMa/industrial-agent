<script setup lang="ts">
import { uiText } from '../../i18n/index';

import HelpPopover from "../HelpPopover.vue";
defineProps<{ section: string; engineering?: boolean }>();
const engineeringTitles: Record<string, string> = { quality: '色组微调与反馈', registration: '检测与套色', phase: '相位与预对版', coating: '涂布' };
const titles: Record<string, string> = {
  recipe: '工艺与配方', quality: '色组准备检查', reels: '卷材与张力', production: '启动与运行',
};
</script>

<template>
  <HelpPopover class="preparation-page-help" :title="uiText((engineering ? engineeringTitles[section] : titles[section]) || '操作帮助')" help-label="使用说明" content-class="preparation-help-content" wide>
      <template v-if="engineering">
        <template v-if="section === 'quality'">
          <section><h4>{{ uiText("选择与微调") }}</h4><p>{{ uiText("左侧选择参与色组，右侧核对运行设定后编辑并应用。微调仅影响当前运行，不自动写回已确认配方。") }}</p></section>
          <section><h4>{{ uiText("设定与反馈") }}</h4><p>{{ uiText("烘箱温度、刮刀压力为设定值；递墨输出为模拟反馈。自动模式按线速度跟随，具体模拟范围见参数说明。") }}</p></section>
          <section><h4>{{ uiText("修改配方") }}</h4><p>{{ uiText("需长期保存的参数请进入“更多 → 生产准备 → 工艺与配方”，保存、确认并应用。修改运行参数需要机长／工艺权限。") }}</p></section>
        </template>
        <template v-else-if="section === 'registration'">
          <section><h4>{{ uiText("检测与锁标") }}</h4><p>{{ uiText("选择色组进入检测曲线，核对检测窗、信号与锁标读回。基准组和未参与组的适用性以目标页提示为准。") }}</p></section>
          <section><h4>{{ uiText("返回上下文") }}</h4><p>{{ uiText("从检测页返回工艺调试；当前请求与异常由运行摘要持续显示，历史完成记录不代表当前状态。") }}</p></section>
        </template>
        <template v-else-if="section === 'phase'">
          <section><h4>{{ uiText("相位操作") }}</h4><p>{{ uiText("按目标色组保存、恢复或定位相位；提交后核对实际读回及完成状态。未完成或未知结果先核对，避免重复提交。") }}</p></section>
          <section><h4>{{ uiText("配方参数") }}</h4><p>{{ uiText("机械零位、料长、版周和走料方式在“生产准备 → 工艺与配方”编辑并应用；自动保存条件随配方生效。保存相位不运动，不是统一开机前提。") }}</p></section>
          <section><h4>{{ uiText("预对版规则") }}</h4><p>{{ uiText("A：料长对版周取余＋零位角弧长；B：试印补偿＋设定相位差（mm），停机执行。二次印刷叠加匹配版辊和版周的首遍基准。以上为 Mock 算法。") }}</p></section>
          <section><h4>{{ uiText("装版定位") }}</h4><p>{{ uiText("使用键槽角＋机械零位对应弧长；启用定点停止时属于启动准备条件。选择色组后在右侧操作并核对读回。") }}</p></section>
          <section><h4>{{ uiText("准备关联") }}</h4><p>{{ uiText("预对版及相位要求取决于当前运行配置与准备场景，完成后回生产准备重新核对适用条件。") }}</p></section>
        </template>
        <template v-else-if="section === 'coating'">
          <section><h4>{{ uiText("编辑与应用") }}</h4><p>{{ uiText("模式、辊径关系与周长仅停机可改；修改后应用涂布参数，并核对页面下方已应用值及辊面速度。") }}</p></section>
          <section><h4>{{ uiText("模拟响应") }}</h4><p>{{ uiText("模拟响应由线速度、系数、微调和异径版周比计算，不代表真实涂布测量或驱动标定。") }}</p></section>
        </template>
      </template>
      <template v-else-if="section === 'recipe'">
        <section><h4>{{ uiText("编辑与保存") }}</h4><p>{{ uiText("选择已有配方或新建配方，按参数分组编辑，保存作用于整份配方。保存结果显示在底部操作栏；保存只更新配方库，不改变设备设定。") }}</p></section>
        <section><h4>{{ uiText("核对与应用") }}</h4><p>{{ uiText("保存后核对与当前生效配方的差异，再确认应用。本版本已应用时直接继续准备检查；停用色组不会改变设备编号或安装数量。") }}</p></section>
        <section><h4>{{ uiText("草稿处理") }}</h4><p>{{ uiText("新建预填值为模拟示例，请逐项核对。切换配方时先保存或放弃修改；恢复的草稿和版本冲突需要复核，不会自动应用。") }}</p></section>
      </template>
      <template v-else-if="section === 'quality'">
        <section><h4>{{ uiText("核对范围") }}</h4><p>{{ uiText("主表显示当前生效配方的参与色组、版辊与参数快照，不包含未应用的草稿。展开参数可对照当前运行设定；未参与色组保持原安装编号。") }}</p></section>
        <section><h4>{{ uiText("修改配方") }}</h4><p>{{ uiText("逐组“查看参数”在本页展开生效快照，并对照当前运行设定。“修改配方参数”定位库中对应色组，保存后另行应用；“运行微调”进入当前组的运行设定，返回保留原组。") }}</p></section>
        <section><h4>{{ uiText("运行微调") }}</h4><p>{{ uiText("运行设定与生效配方不同时显示差异提示；恢复为相同值后提示消失。这是参数对照状态，不是待确认报警。") }}</p></section>
      </template>
      <template v-else-if="section === 'reels'">
        <section><h4>{{ uiText("区段张力") }}</h4><p>{{ uiText("点击数值编辑，核对旧值与新值后点击“应用设定”；取消恢复当前值，失焦不提交。投入／撤出仅停机操作；收卷设定由已应用曲线生成，单独调整会平移曲线端点。") }}</p></section>
        <section><h4>{{ uiText("张力曲线") }}</h4><p>{{ uiText("先确认各输入框的修改到草稿，再停机应用整条曲线；仍有未确认输入时不能应用。切换分区、离页及刷新保留本会话草稿；“放弃曲线草稿”恢复已应用值。") }}</p></section>
        <section><h4>{{ uiText("收放卷管理") }}</h4><p>{{ uiText("选择收卷／放卷及目标轴，停机设置卷径和到长报警长度，应用后核对读回。A/B轴选择仅切换查看对象，不改变活动轴或计长。") }}</p></section>
      </template>
      <template v-else-if="section === 'production'">
        <section><h4>{{ uiText("核对准备") }}</h4><p>{{ uiText("选择当前准备场景，投入四区段张力，再核对准备与启动预警。相位／预对版要求来自运行配置；未满足项可按提示前往处理。") }}</p></section>
        <section><h4>{{ uiText("启动顺序") }}</h4><p>{{ uiText("低速空转 → 联动走料 → 投入压辊 → 锁标／版修 → 升速。停机可设置检测窗；搜索色标与确认锁定在联动后完成。") }}</p></section>
        <section><h4>{{ uiText("调速与恢复") }}</h4><p>{{ uiText("调速按配方加减速时间执行；超过联动速度时重新检查升速条件。异常恢复前先停机、核对位置，再按恢复区提示处理；不会自动重新启动。") }}</p></section>
      </template>
      <footer>{{ uiText("本地 Mock · 操作结果以当前提示和实际读回为准。") }}</footer>
  </HelpPopover>
</template>
