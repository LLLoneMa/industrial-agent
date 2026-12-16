<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { ElSelect } from 'element-plus';

defineOptions({ inheritAttrs: false });
const select = ref<InstanceType<typeof ElSelect>>();
const anchor = () => select.value?.$el as HTMLElement | undefined;
const host = ref<HTMLElement>();
function allowDialogEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !anchor()?.closest('dialog[open]')) return;
  if (anchor()?.querySelector('input')?.getAttribute('aria-expanded') === 'false') {
    // A closed select must allow the browser's native dialog cancel action.
    event.stopImmediatePropagation();
  }
}
function syncTheme() {
  if (!anchor() || !host.value) return;
  const style = getComputedStyle(anchor()!.parentElement ?? anchor()!);
  for (let i = 0; i < style.length; i++) {
    const name = style[i];
    if (name.startsWith('--ui-')) host.value.style.setProperty(name, style.getPropertyValue(name));
  }
  host.value.style.colorScheme = style.colorScheme;
}
onMounted(() => {
  const portal = document.createElement('div');
  portal.className = 'hmi-element hmi-select-portal';
  (anchor()?.closest('dialog') ?? document.body).append(portal);
  host.value = portal;
  syncTheme();
});
onBeforeUnmount(() => host.value?.remove());
</script>

<template>
  <ElSelect ref="select" class="hmi-select" v-bind="$attrs" :teleported="!!host" :append-to="host" @visible-change="syncTheme" @keydown.capture="allowDialogEscape">
      <template v-for="(_, name) in $slots" #[name]="scope"><slot :name="name" v-bind="scope ?? {}" /></template>
  </ElSelect>
</template>

<style>
.hmi-select-portal { position: fixed; inset: 0; pointer-events: none; z-index: 6000; }
.hmi-select-portal > .el-popper { pointer-events: auto; }
.hmi-element .hmi-select .el-select__wrapper { font-size: 18px; }
</style>
