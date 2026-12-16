import { compatibilityErrors, exportCompatibility, MOCK_OBJECT_DICTIONARY } from '../domain/configCompatibility';
import { validateMenus } from '../domain/menuConfiguration';
import { pageShapeErrors } from "../domain/pages";
import {
  clone,
  DEFAULT_WIDGETS,
  validateConfig,
  type HmiConfig,
  type Release,
} from "../domain/config";
import { presentationBindingShapeValid } from "../domain/presentation";

export interface Publication {
  candidate: Release;
  /** Independent Mock runtime evidence; null means no configuration loaded. */
  runtime: Release | null;
}
export interface ConfigurationState {
  draft: HmiConfig;
  published: Release | null;
  history: Release[];
  revision: number;
  publication?: Publication;
}
export interface ConfigurationService {
  recordRestore?(version: number): void;
  markUnknown?(): void;
  load(): ConfigurationState | null;
  save(draft: HmiConfig, revision: number): ConfigurationState;
  begin(draft: HmiConfig, revision: number, actor: string): ConfigurationState;
  observeRuntime(revision: number, loaded: boolean): ConfigurationState;
  complete(revision: number): ConfigurationState;
  cancel(revision: number): ConfigurationState;
}
type StoragePort = Pick<Storage, "getItem" | "setItem">;

function validRelease(value: unknown): value is Release {
  const r = value as Release;
  return (
    !!r &&
    Number.isInteger(r.version) &&
    r.version > 0 &&
    typeof r.actor === "string" &&
    typeof r.time === "string" &&
    validateConfig(r.config).length === 0
  );
}

/** Draft layout errors are editable state, not damaged storage. */
function validDraft(c: HmiConfig): boolean {
  return (
    !!c &&
    compatibilityErrors(c).length === 0 &&
    presentationBindingShapeValid(c.presentationBindings) &&
    pageShapeErrors(c.pages).length === 0 &&
    validateMenus(c).length === 0 &&
    (c.pages === undefined || c.schemaVersion === 2) &&
    Array.isArray(c.widgets) &&
    [1, 2].includes(c.widgets.length) &&
    c.widgets.every(
      (w) =>
        !!w &&
        typeof w.id === "string" &&
        typeof w.title === "string" &&
        ["machine", "summary"].includes(w.type) &&
        [w.x, w.y, w.width, w.height].every(Number.isFinite),
    ) &&
    (c.moduleHeights === undefined ||
      (!!c.moduleHeights &&
        typeof c.moduleHeights === "object" &&
        !Array.isArray(c.moduleHeights) &&
        Object.values(c.moduleHeights).every(Number.isFinite))) &&
    (c.canvasLayout === undefined ||
      (!!c.canvasLayout &&
        typeof c.canvasLayout === "object" &&
        !Array.isArray(c.canvasLayout) &&
        Object.values(c.canvasLayout).every(
          (r) => !!r && [r.x, r.y, r.width, r.height].every(Number.isFinite),
        ))) &&
    validateConfig({
      ...c,
      // A draft may retain a broken object reference after a structure
      // change. It remains visible and blocks preview/publish, but must be
      // saveable so the administrator can repair it.
      presentationBindings: undefined,
      name: c.name || "未命名草稿",
      widgets: DEFAULT_WIDGETS,
      moduleHeights: undefined,
      canvasLayout: undefined,
      pages: undefined,
      // Menu references must be checked against the real page directory above.
      menus: undefined,
    }).length === 0
  );
}

/** Browser-only Mock implementation. This is not a device configuration service. */
export class BrowserMockConfigurationService implements ConfigurationService {
  private readonly key: string;
  constructor(
    private readonly storage: StoragePort,
    deviceId: string,
  ) {
    // Retains the v1 storage key and accepts existing records without a publication journal.
    this.key = `gravure-workspace-demo:${deviceId.toLowerCase()}:config:v1`;
  }
  load(): ConfigurationState | null {
    const raw = this.storage.getItem(this.key);
    if (!raw) return null;
    try {
      const s = JSON.parse(raw) as ConfigurationState;
      for (const config of [s?.draft, s?.published?.config, ...(Array.isArray(s?.history) ? s.history.map(r => r?.config) : []), s?.publication?.candidate?.config, s?.publication?.runtime?.config]) {
        if (!config) continue;
        const errors = compatibilityErrors(config);
        if (errors.length) throw new Error(errors.join("；"));
      }
      if (
        !validDraft(s.draft) ||
        !Number.isInteger(s.revision) ||
        s.revision < 0 ||
        !Array.isArray(s.history) ||
        !s.history.every(validRelease) ||
        (s.published !== null && !validRelease(s.published))
      )
        throw new Error();
      if (s.publication) {
        const p = s.publication;
        if (
          !validRelease(p.candidate) ||
          (p.runtime !== null && !validRelease(p.runtime)) ||
          p.candidate.version !== (s.published?.version ?? 0) + 1 ||
          (JSON.stringify(p.runtime) !== JSON.stringify(s.published) &&
            JSON.stringify(p.runtime) !== JSON.stringify(p.candidate))
        )
          throw new Error();
      }
      return s;
    } catch (error) {
      throw new Error(
        `浏览器配置损坏或不兼容，未自动覆盖。请保留原始配置并核对。${error instanceof Error ? error.message : ""}`,
      );
    }
  }
  private current(revision: number): ConfigurationState | null {
    const s = this.load();
    if ((s?.revision ?? 0) !== revision)
      throw new Error(
        "其他标签页已保存新版本。请先导出当前草稿，再刷新核对；未覆盖已有内容。",
      );
    return s;
  }
  private write(s: ConfigurationState): ConfigurationState {
    const next = clone({ ...s, revision: s.revision + 1 });
    this.storage.setItem(this.key, JSON.stringify(next));
    return next;
  }
  private bind(draft: HmiConfig): HmiConfig {
    return clone({ ...draft, compatibility: exportCompatibility(draft), objectDictionaryVersion: MOCK_OBJECT_DICTIONARY });
  }
  save(draft: HmiConfig, revision: number): ConfigurationState {
    const s = this.current(revision);
    if (!validDraft(draft)) throw new Error("草稿格式无效");
    return this.write({
      ...s,
      draft: this.bind(draft),
      published: s?.published ?? null,
      history: s?.history ?? [],
      revision,
    });
  }
  begin(draft: HmiConfig, revision: number, actor: string): ConfigurationState {
    const s = this.current(revision);
    if (s?.publication) throw new Error("上次发布结果待核对，请先查询运行版本");
    const errors = validateConfig(draft);
    if (errors.length) throw new Error(errors.join("；"));
    const published = s?.published ?? null;
    return this.write({
      draft: this.bind(draft),
      published,
      history: s?.history ?? [],
      revision,
      publication: {
        candidate: {
          version: (published?.version ?? 0) + 1,
          config: this.bind(draft),
          actor,
          time: new Date().toISOString(),
        },
        runtime: published,
      },
    });
  }
  observeRuntime(revision: number, loaded: boolean): ConfigurationState {
    const s = this.current(revision);
    if (!s?.publication) throw new Error("没有待核对的发布请求");
    return this.write({
      ...s,
      publication: {
        ...s.publication,
        runtime: loaded ? s.publication.candidate : s.published,
      },
    });
  }
  complete(revision: number): ConfigurationState {
    const s = this.current(revision);
    if (!s?.publication) throw new Error("没有待核对的发布请求");
    const runtime = s.publication.runtime;
    const loaded = runtime?.version === s.publication.candidate.version;
    return this.write({
      ...s,
      published: runtime,
      history: loaded ? [...s.history, runtime!] : s.history,
      publication: undefined,
    });
  }
  cancel(revision: number): ConfigurationState {
    const s = this.current(revision);
    if (!s?.publication) throw new Error("没有待核对的发布请求");
    if (JSON.stringify(s.publication.runtime) !== JSON.stringify(s.published))
      throw new Error("运行版本已变化，结果待核对");
    return this.write({ ...s, publication: undefined });
  }
}
