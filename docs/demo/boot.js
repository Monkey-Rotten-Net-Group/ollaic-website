import { callCore } from './core.js';
import { installPreviewSocket } from './debug-socket.js';
import {
  download,
  getAssetBlob,
  importFiles,
  projectCommands,
  SAMPLE_ID,
  seedExample,
  textEntries,
} from './project-commands.js';
import { projectAddress, updateProject } from './project-store.js';

const RUNTIME = new URL('./runtime/', import.meta.url);
const VERSION = new URL('build.json', import.meta.url);
const session = crypto.randomUUID();
const files = new Map();
const callbacks = new Map();
const listeners = new Map();
let callbackId = 0;
let activeProject;
let engine;
const currentConfig = new Map();

const desktopServiceMessage = '此功能需要运行 Ollaic 桌面版的服务。';

function invokeListener(id, value) {
  const callback = callbacks.get(id);
  if (!callback) return;
  if (callback.once) callbacks.delete(id);
  callback.run(value);
}

function selectFiles(options) {
  if (options.directory && /导出/.test(options.title ?? '')) return Promise.resolve('/Downloads');
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = !!options.multiple;
  input.accept =
    options.filters?.flatMap((filter) => filter.extensions.map((ext) => '.' + ext)).join(',') ?? '';
  if (options.directory) input.webkitdirectory = true;
  return new Promise((resolve, reject) => {
    input.addEventListener('cancel', () => resolve(null), { once: true });
    input.addEventListener(
      'change',
      async () => {
        const selected = [...input.files];
        if (!selected.length) return resolve(null);
        try {
          if (options.directory) {
            const entries = selected.map((file) => [file.webkitRelativePath, file]);
            const project = await importFiles(await textEntries(entries), 'WebGAL 项目');
            resolve(project.path);
            return;
          }
          const paths = selected.map((file) => {
            const path = `/selected/${crypto.randomUUID()}/${file.name}`;
            files.set(path, file);
            return path;
          });
          resolve(options.multiple ? paths : paths[0]);
        } catch (error) {
          reject(error);
        }
      },
      { once: true },
    );
    input.click();
  });
}

function assetUrl(path) {
  const location = new URL('media', import.meta.url);
  location.searchParams.set('path', path);
  return location.href;
}

async function showInBrowser(url) {
  const external = new URL(url, location.href);
  if (!['http:', 'https:', 'blob:'].includes(external.protocol)) {
    throw new Error(desktopServiceMessage);
  }
  window.open(external.href, '_blank', 'noopener,noreferrer');
}

function runtimeInfo() {
  return { installed: true, path: RUNTIME.href, version: engine.webgal };
}

function runtimeUrl() {
  const url = new URL('index.html', RUNTIME);
  url.searchParams.set('project', activeProject);
  url.searchParams.set('previewSession', session);
  return url.href;
}

function broadcast(message) {
  const channel = new BroadcastChannel(`ollaic-webgal:${session}`);
  channel.postMessage(message);
  channel.close();
}

async function configureAi(command, config) {
  // The website has no AI provider service or credential store.
  if (config.api_key?.trim()) throw new Error(desktopServiceMessage);
  currentConfig.set(command, config);
}

async function getAiConfig(type) {
  if (currentConfig.has(type)) return currentConfig.get(type);
  const providers = await callCore(4, '');
  const option = providers[type][0];
  return { provider: option.value, model: option.defaultModel, api_key: '', base_url: '' };
}

function browserCommands() {
  const project = projectCommands(files);
  return {
    ...project,
    'plugin:dialog|open': ({ options }) => selectFiles(options),
    'plugin:dialog|save': ({ options }) =>
      '/Downloads/' + (options.defaultPath?.split(/[\\/]/).pop() || 'ollaic.txt'),
    'plugin:dialog|message': ({ message }) => window.alert(message),
    'plugin:dialog|confirm': ({ message }) => window.confirm(message),
    'plugin:event|listen': ({ event, handler }) => {
      listeners.set(handler, event);
      return handler;
    },
    'plugin:event|unlisten': ({ eventId }) => {
      listeners.delete(eventId);
      callbacks.delete(eventId);
    },
    'plugin:event|emit': ({ event, payload }) => {
      for (const [id, name] of listeners) {
        if (name === event) invokeListener(id, { event, id, payload });
      }
    },
    read_file_text: async (args) => {
      if (files.has(args.path)) return files.get(args.path).text();
      return project.read_file_text(args);
    },
    write_file_text: (args) => {
      if (args.path.startsWith('/Downloads/')) {
        download(
          new Blob([args.content], { type: 'text/plain;charset=utf-8' }),
          args.path.split('/').at(-1),
        );
        return;
      }
      return project.write_file_text(args);
    },
    'plugin:fs|read_file': async ({ path }) => {
      const file = files.get(path) ?? (await getAssetBlob(path));
      return new Uint8Array(await file.arrayBuffer());
    },
    set_runtime_project: ({ projectPath }) => {
      activeProject = projectPath ? projectAddress(projectPath).id : undefined;
    },
    get_runtime_info: runtimeInfo,
    get_runtime_url: runtimeUrl,
    install_runtime: runtimeInfo,
    set_runtime_template_dir: ({ templateDir }) => {
      if (templateDir && templateDir !== RUNTIME.href) throw new Error(desktopServiceMessage);
    },
    set_runtime_preview_entry: ({ script }) => {
      if (!activeProject) throw new Error('请先打开项目');
      return updateProject(activeProject, (project) => {
        const path = 'game/scene/__ollaic_preview_entry__.txt';
        if (script === null) delete project.files[path];
        else project.files[path] = script;
      });
    },
    runtime_broadcast: ({ message }) => broadcast(message),
    open_in_browser: ({ url }) => showInBrowser(url),
    list_ai_providers: () => callCore(4, ''),
    get_ai_config: () => getAiConfig('chat'),
    get_ai_image_config: () => getAiConfig('image'),
    get_ai_tts_config: () => getAiConfig('tts'),
    set_ai_config: ({ config }) => configureAi('chat', config),
    set_ai_image_config: ({ config }) => configureAi('image', config),
    set_ai_tts_config: ({ config }) => configureAi('tts', config),
    get_ai_provider_capability: () => ({
      chat_tools: false,
      json_mode: false,
      streaming_cancellation: false,
    }),
    list_ai_provider_profiles: () => ({ chat: {}, image: {}, tts: {} }),
    list_ai_logs: () => [],
    pipeline_get_capabilities: () => ({
      chatError: desktopServiceMessage,
      assetError: desktopServiceMessage,
    }),
    pipeline_get_state: () => null,
    pipeline_get_plan: () => null,
    pipeline_list_runs: () => [],
    asset_queue_get: () => null,
  };
}

function installBrowserIpc(commands) {
  window.isTauri = true;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback(run, once = false) {
      const id = ++callbackId;
      callbacks.set(id, { run, once });
      return id;
    },
    unregisterCallback(id) {
      callbacks.delete(id);
    },
    convertFileSrc(path) {
      return assetUrl(path);
    },
    async invoke(command, args = {}) {
      if (!Object.hasOwn(commands, command)) throw new Error(desktopServiceMessage);
      return commands[command](args);
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener(_event, id) {
      listeners.delete(id);
      callbacks.delete(id);
    },
  };
}

async function startWorker() {
  if (!navigator.serviceWorker) throw new Error('请在 HTTPS 或本地服务器中打开网页演示');
  await navigator.serviceWorker.register(new URL('project-worker.js', import.meta.url), {
    type: 'module',
  });
  if (navigator.serviceWorker.controller) return;
  await new Promise((resolve, reject) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      reject(new Error('项目存储初始化失败，请重新加载页面'));
    }, 5000);
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        clearTimeout(timeout);
        resolve();
      },
      { once: true, signal: controller.signal },
    );
  });
}

async function seedHome() {
  const info = await seedExample();
  const projects = localStorage.getItem('webgal-projects');
  if (!localStorage.getItem('ollaic-website-example-seeded')) {
    const example = {
      id: SAMPLE_ID,
      name: info.config.Game_name,
      description: '编辑对白，试玩夏川站台的两条剧情分支。',
      lastModified: '',
      path: info.path,
      isFavorite: false,
      sceneCount: info.scenes.length,
    };
    const list = projects ? JSON.parse(projects) : [];
    if (!Array.isArray(list) || !list.some(({ id }) => id === SAMPLE_ID)) {
      localStorage.setItem(
        'webgal-projects',
        JSON.stringify([example, ...(Array.isArray(list) ? list : [])]),
      );
    }
    localStorage.setItem('ollaic-website-example-seeded', '1');
  }
  localStorage.setItem(`project-path-${SAMPLE_ID}`, info.path);
}

function showCompactScriptFirst() {
  const compact = matchMedia('(max-width: 767px), (max-width: 1023px) and (pointer: coarse)');
  if (!compact.matches || !/^#\/editor\/[^/?]+(?:\?|$)/.test(location.hash)) {
    return;
  }

  const root = document.querySelector('#root');
  // At compact widths the native Agent dock overlays the script. Use its existing
  // toggle once on launch so the visitor starts in the script editor.
  const observer = new MutationObserver(() => {
    const toggle = root.querySelector('button[aria-label="收起 Agent 面板"][aria-expanded="true"]');
    if (!toggle) return;
    observer.disconnect();
    clearTimeout(timeout);
    toggle.click();
  });
  const timeout = setTimeout(() => observer.disconnect(), 8000);
  observer.observe(root, { childList: true, subtree: true });
}

export async function start(entry) {
  try {
    const response = await fetch(VERSION);
    if (!response.ok) throw new Error('找不到桌面前端构建');
    engine = await response.json();
    await Promise.all([startWorker(), seedHome()]);
    installPreviewSocket(session);
    installBrowserIpc(browserCommands());
    showCompactScriptFirst();
    await import(new URL(entry, import.meta.url).href);
  } catch (error) {
    document.querySelector('#root').textContent =
      error instanceof Error ? error.message : String(error);
  }
}
