/**
 * 按需工具层的离线测试（0.3.0-rc.1 起改用 AgentToolRegistry 语义）。
 *
 * 0.3.0 移除了 `ctx.tools.register(def, { when })`（见 dsh 升级指南
 * `tool-registry-roots`），按需工具改为「把工具放进一层，按 Agent `set` 可见集」。
 * 覆盖十件事：
 *  1. `onDemand` 默认开 → 不逐个注册工具，而是 `ctx.tools.include(view)` 一层；
 *  2. skill 定义被注册、`name` 是 kebab-case、能被 `skill({ name })` 按名加载；
 *  3. 未加载 skill 时该 Agent 看不到工具；模型用 `skill` 工具加载后放行；
 *  4. 加载别的 skill 不放行；失败的 skill 调用不放行；
 *  5. 用户 `/android-emulator` 斜杠调用（`session/event` 的 `skill-invocation`）同样放行；
 *  6. resume / fork 兜底：请求头里已声明过本插件工具 → 放行；
 *  7. fail-open（该模式看不到 `skill` 工具）与 `onDemand: false`（常驻）都不门控；
 *  8. `normalizeConfig` 的 `onDemand` 默认 true、只有显式 false 才关；
 *  9. 兜底边界：`agent` 缺失时给全量、`requestHeader()` 抛错时按未激活处理、
 *     `agent/disposed` 清标记、`agent-preset/selected` 重算；
 * 10. `view` 的约定：unscoped 列出全部工具（catalog/restriction 可用），按 Agent 过滤。
 *
 * 全离线：只走 `apply()` 的接线（构建工具定义 + include 一层），**绝不启动模拟器、不调 adb**。
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { apply, normalizeConfig } from '../index.js';
import { SKILL_DEFINITION, SKILL_NAME } from '../lib/skill.mjs';
import { TOOL_NAMES } from './helpers/plugin.mjs';

/**
 * 造一个够 `apply()` 用的 mock ctx。
 *
 * @param {{
 *   config?: object,
 *   skillVisible?: boolean,
 * }} [options]
 *   `skillVisible=false` 模拟 minimal 这类没有 `skill` 工具的模式（fail-open）。
 * @returns {{
 *   registrations: object[],
 *   includes: Array<{ get: Function, getAll: Function }>,
 *   skills: object[],
 *   emit: (event: string, ...args: unknown[]) => void,
 *   base: object,
 *   view: { get: Function, getAll: Function } | undefined,
 * }} mock 与收集器。
 */
function mount(options = {}) {
  const registrations = [];
  const includes = [];
  const handlers = new Map();
  const skills = [];
  const skillVisible = options.skillVisible !== false;

  /** scoped（inject 回调里那个）与本体共享 effect/logger/tools。 */
  const base = {
    logger: { info: () => undefined, warn: () => undefined, debug: () => undefined },
    tools: {
      /**
       * 注册工具定义（0.3.0 起签名只有一个参数：注册选项 `{ when }` 已移除）。
       *
       * @param {object} tool 工具定义。
       * @returns {() => void} disposer。
       */
      register(tool) {
        registrations.push(tool);
        return () => {
          const index = registrations.indexOf(tool);
          if (index >= 0) registrations.splice(index, 1);
        };
      },
      /**
       * 把另一层注册表挂进本 scope（0.3.0 的按需机制）。
       *
       * @param {object} view `{ get, getAll }`。
       * @returns {() => void} disposer。
       */
      include(view) {
        includes.push(view);
        return () => {
          const index = includes.indexOf(view);
          if (index >= 0) includes.splice(index, 1);
        };
      },
      /**
       * 该 agent 自己 scope 的可见工具查询——fail-open 的判据就看这里。
       *
       * @param {string} toolName 工具名。
       * @returns {object | undefined} `skill` 可见时返回占位对象。
       */
      get(toolName) {
        if (toolName !== 'skill') return undefined;
        return skillVisible ? { name: 'skill' } : undefined;
      },
    },
    effect(callback) {
      const cleanup = callback();
      return () => {
        if (typeof cleanup === 'function') cleanup();
      };
    },
    on(event, handler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return () => {
        const index = list.indexOf(handler);
        if (index >= 0) list.splice(index, 1);
      };
    },
    /** `skills` 给 inject 用；`agents` 给斜杠调用 / 切模式 / 已有 Agent 初始化用。 */
    get(serviceName) {
      if (serviceName === 'skills') return { register: () => () => {} };
      if (serviceName === 'agents') {
        return { get: (id) => base.__agents.get(id), list: () => [...base.__agents.values()] };
      }
      return undefined;
    },
    inject(_serviceNames, callback) {
      const scoped = {
        ...base,
        skills: {
          register(definition) {
            skills.push(definition);
            return () => {};
          },
        },
      };
      callback(scoped);
    },
    __agents: new Map(),
  };

  apply(base, options.config ?? {});

  /** 触发某个事件的全部监听器。 */
  const emit = (event, ...args) => {
    for (const handler of [...(handlers.get(event) ?? [])]) handler(...args);
  };

  return { registrations, includes, skills, emit, base, view: includes[0] };
}

/** 一个够用的假 agent（带可配置的 requestHeader）。 */
function createAgent(headerTools = []) {
  return {
    session: {
      id: 'session-test',
      requestHeader: () => ({ tools: headerTools }),
    },
  };
}

test('0.3：默认 onDemand 开 → include 一层，不逐个注册', () => {
  const { registrations, includes, view } = mount();
  assert.equal(includes.length, 1, '应 include 恰好一层工具视图');
  assert.equal(registrations.length, 0, '不应再逐个 ctx.tools.register');
  assert.equal(view.getAll().length, TOOL_NAMES.length, `unscoped 视图应列出 ${TOOL_NAMES.length} 个工具（catalog 可见）`);
  assert.deepEqual(
    view.getAll().map((tool) => tool.name).sort(),
    [...TOOL_NAMES].sort(),
    '视图里的工具名必须与契约工具表完全一致',
  );
});

test('0.3：skill 已注册 —— name 是 kebab-case、能被 skill({ name }) 按名加载', () => {
  const { skills } = mount();
  assert.equal(skills.length, 1, '应注册 1 个 skill');
  const definition = skills[0];
  assert.equal(definition.name, SKILL_NAME);
  assert.equal(SKILL_NAME, 'android-emulator');
  assert.match(definition.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'skill 名必须是 kebab-case');
  assert.equal(definition.source, 'runtime', '运行时 skill 的 source 必须是 runtime');
  assert.equal(definition.invocation?.modelInvocable, true, '模型必须能加载它');
  assert.equal(definition.invocation?.userInvocable, true, '用户斜杠调用也要支持');
  // 触发词（按需工具层下，模型靠 description / whenToUse 决定要不要加载）。
  for (const keyword of ['安卓模拟器', 'APK', 'logcat', '截图']) {
    assert.ok(
      definition.description.includes(keyword) || definition.whenToUse.includes(keyword),
      `skill 触发词应包含「${keyword}」`,
    );
  }
  assert.ok(definition.whenToUse.includes('不涉及安卓'), 'whenToUse 要写清什么情况下不要加载');
  assert.match(definition.whenToUse, /computer-use/u, 'whenToUse 要写明内置 computer-use 技能的边界');
  assert.match(definition.whenToUse, /cua_run_code/u, 'whenToUse 要写明非 Android 本机 GUI 用 cua_run_code');
  assert.match(definition.whenToUse, /不是 cua 工具/u, 'whenToUse 要说明 android_* 不是 cua 工具');
  // 正文必须讲清「工具是按需的」以及主线（status → 启动 → 装包 → 操作 → 截图/logcat）。
  assert.ok(definition.content.includes('工具是按需加载的'), '正文必须说明工具按需出现');
  assert.ok(definition.content.includes('下一个模型步'), '正文必须说明从下一步出现');
  assert.ok(definition.content.includes('chat 预设'), '正文必须说明 chat 预设的根注册表边界');
  assert.ok(definition.content.includes('UNKNOWN_TOOL'), '正文必须说明 chat 中调用返回 UNKNOWN_TOOL');
  assert.ok(definition.content.includes('computer-use'), '正文必须说明内置 computer-use 技能的分工');
  for (const toolName of ['android_status', 'android_emulator_start', 'android_apk_install',
    'android_ui_dump', 'android_screenshot', 'android_logcat']) {
    assert.ok(definition.content.includes(toolName), `正文应提到 ${toolName}`);
  }
  assert.ok(definition.content.includes('maxInstances'), '正文应提到 maxInstances 磁盘保护');
  assert.ok(definition.content.includes('--<sessionShort>') || definition.content.includes('sessionShort'),
    '正文应说明会话专属 AVD 命名');
  assert.ok(definition.content.includes('translated'), '正文应说明 translated 不要用耗时判性能');
  // 防止正文超长被工具结果修剪器截断（头 4096 + 尾 1024）。
  assert.ok(definition.content.length < 8192, `skill 正文 ${definition.content.length} 字符，超过 8192 会被截断`);
  assert.equal(definition, SKILL_DEFINITION, '注册的必须是同一份定义对象');
});

test('0.3：未加载 skill 时工具不可见；加载后该 agent 放行', () => {
  const { view, emit } = mount();
  const agent = createAgent();
  assert.deepEqual(view.getAll(agent), [], '刚开的会话不该看见工具');

  // 模拟模型调用 skill 工具成功（tools/result 的载荷形态）。
  emit('tools/result', { name: 'skill', agent, arguments: { name: SKILL_NAME } }, { isError: false });
  assert.equal(view.getAll(agent).length, TOOL_NAMES.length, '加载 skill 后应放行');

  // 另一个 agent 不受影响（标记是按 agent 的，不是全局开关）。
  assert.deepEqual(view.getAll(createAgent()), [], '别的 agent 不该跟着放行');
});

test('0.3：加载别的 skill 不放行；失败的 skill 调用不放行', () => {
  const { view, emit } = mount();
  const other = createAgent();
  emit('tools/result', { name: 'skill', agent: other, arguments: { name: 'some-other-skill' } }, { isError: false });
  assert.deepEqual(view.getAll(other), [], '别的 skill 不该放行');

  const failed = createAgent();
  emit('tools/result', { name: 'skill', agent: failed, arguments: { name: SKILL_NAME } }, { isError: true });
  assert.deepEqual(view.getAll(failed), [], '失败的 skill 调用不该放行');
});

test('0.3：用户 /android-emulator 斜杠调用也放行（session/event 路径）', () => {
  const { view, emit, base } = mount();
  const session = { id: 'session-slash' };
  const agent = { ...createAgent(), session };
  base.__agents.set(session.id, agent);

  emit('session/event', session, {
    type: 'user/message',
    data: { source: { kind: 'skill-invocation', name: SKILL_NAME } },
  });
  assert.equal(view.getAll(agent).length, TOOL_NAMES.length, '斜杠调用后应放行');
});

test('0.3：resume/fork 兜底 —— 请求头里已声明本插件工具则放行', () => {
  const { view, emit } = mount();
  // 真实放行发生在 agent/created（新 Agent 建立时算初始可见集）。
  const resumed = createAgent([{ name: 'android_status', description: '', parameters: {} }]);
  emit('agent/created', { agent: resumed });
  assert.equal(view.getAll(resumed).length, TOOL_NAMES.length, '历史请求头已有声明时应放行');

  const unrelated = createAgent([{ name: 'read', description: '', parameters: {} }]);
  emit('agent/created', { agent: unrelated });
  assert.deepEqual(view.getAll(unrelated), [], '请求头只有别人的工具时不该放行');
});

test('0.3：fail-open —— 该模式没有 skill 工具时不门控', () => {
  const { view, emit } = mount({ skillVisible: false });
  const agent = createAgent();
  // 未走过初始化的 agent 默认为空（与官方 AgentToolRegistry 一致：added 里没有就是空）。
  assert.deepEqual(view.getAll(agent), [], '未走过初始化的 agent 默认不可见');
  // 真实路径：agent/created 时判定，fail-open 给全量。
  emit('agent/created', { agent });
  assert.equal(view.getAll(agent).length, TOOL_NAMES.length, '没有 skill 工具的模式应保持常驻');
});

test('0.3：onDemand:false 时直接常驻注册（老行为）', () => {
  const { registrations, includes } = mount({ config: { onDemand: false } });
  assert.equal(includes.length, 0, 'onDemand:false 不应 include 视图层');
  assert.equal(registrations.length, TOOL_NAMES.length, `应逐个注册 ${TOOL_NAMES.length} 个工具`);
});

test('0.3：normalizeConfig 的 onDemand 默认 true、显式 false 才关', () => {
  assert.equal(normalizeConfig({}).onDemand, true);
  assert.equal(normalizeConfig({ onDemand: false }).onDemand, false);
  assert.equal(normalizeConfig({ onDemand: true }).onDemand, true);
  // 非布尔的垃圾值不生效，仍按默认开。
  assert.equal(normalizeConfig({ onDemand: 'no' }).onDemand, true);
  assert.equal(normalizeConfig(null).onDemand, true);
  // 不因为加了 onDemand 而破坏既有字段的默认值。
  const defaults = normalizeConfig({});
  assert.equal(defaults.perSession, true);
  assert.equal(defaults.maxInstances, 2);
  assert.equal(defaults.avdName, 'dsh_android');
});

test('0.3：兜底边界 —— agent 缺失给全量、requestHeader 抛错按未激活、dispose 后清标记', () => {
  const { view, emit } = mount();
  assert.equal(view.getAll().length, TOOL_NAMES.length, '没有 agent 上下文（非会话调用）时给全量');

  // requestHeader 抛错（会话已 dispose）：按「未激活」处理，不向上抛。
  const broken = {
    session: {
      id: 'session-broken',
      requestHeader() {
        throw new Error('session disposed');
      },
    },
  };
  emit('agent/created', { agent: broken });
  assert.deepEqual(view.getAll(broken), [], 'requestHeader 抛错时按未激活处理');

  // agent 被 dispose 后，之前的内存标记必须清掉（否则对象被复用时会误放行）。
  const agent = createAgent();
  emit('tools/result', { name: 'skill', agent, arguments: { name: SKILL_NAME } }, { isError: false });
  assert.equal(view.getAll(agent).length, TOOL_NAMES.length, '标记后放行');
  emit('agent/disposed', { agent });
  assert.deepEqual(view.getAll(agent), [], 'dispose 后标记应清除');
});

test('0.3：切换 preset 后重算（session/event 的 agent-preset/selected）', () => {
  // 先从「有 skill 的标准模式」放行，再切到没有 skill 工具的模式：重算后 fail-open 给全量。
  const mounted = mount();
  const session = { id: 'session-switch' };
  const agent = { ...createAgent(), session };
  mounted.base.__agents.set(session.id, agent);
  mounted.emit('tools/result', { name: 'skill', agent, arguments: { name: SKILL_NAME } }, { isError: false });
  assert.equal(mounted.view.getAll(agent).length, TOOL_NAMES.length, '先放行');

  // 另一个 view：skill 不可见（切到 minimal）时，切模式事件必须触发重算 → 全量。
  const minimal = mount({ skillVisible: false });
  const minimalSession = { id: 'session-minimal' };
  const minimalAgent = { ...createAgent(), session: minimalSession };
  minimal.base.__agents.set(minimalSession.id, minimalAgent);
  minimal.emit('session/event', minimalSession, { type: 'agent-preset/selected', data: { agentPreset: 'minimal' } });
  assert.equal(minimal.view.getAll(minimalAgent).length, TOOL_NAMES.length, '切模式后应重算为 fail-open 全量');
});

test('0.3：view 的 get() 契约 —— 按 Agent 过滤、unscoped 命中（dispatch 用）', () => {
  const { view, emit } = mount();
  const agent = createAgent();
  assert.equal(view.get('android_status', agent), undefined, '未放行的 agent 取不到');
  assert.equal(view.get('android_status')?.name, 'android_status', 'unscoped 必须解析得到（catalog/无 agent 调用）');
  emit('tools/result', { name: 'skill', agent, arguments: { name: SKILL_NAME } }, { isError: false });
  assert.equal(view.get('android_status', agent)?.name, 'android_status', '放行后按名解析得到');
  // 未注册的名字永远取不到（include 层的 get 不能凭空造定义）。
  assert.equal(view.get('read', agent), undefined, '别人的工具不在这一层');
});
