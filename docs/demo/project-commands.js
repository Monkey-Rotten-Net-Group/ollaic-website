import { callCore } from './core.js';
import {
  addProject,
  filePath,
  fileText,
  projectAddress,
  projectPath,
  readFile,
  readProject,
  toBlob,
  updateProject,
} from './project-store.js';

export const SAMPLE_ID = 'ollaic-example';
const SAMPLE_NAME = '末班车';
const SCENES = 'game/scene/';
const metadataFile = 'game/config/asset-metadata.json';
const characterFile = 'game/config/characters.json';
const memoryFile = 'game/ai-memory.json';
const uploadsFile = '.ollaic/web-uploads.json';
const roots = ['background', 'figure', 'bgm', 'vocal', 'video', 'animation', 'tex'];
const projectMetadataFile = 'project-metadata.json';
const alias = { scene: 'background', character: 'figure', music: 'bgm', sfx: 'vocal' };

function categoryFolder(category) {
  const path = Object.hasOwn(alias, category) ? alias[category] : filePath(category);
  const [root, ...tail] = path.split('/');
  if (
    (!roots.includes(root) && !['reference', 'cover', 'cg'].includes(root)) ||
    (tail.length && !['figure', 'reference'].includes(root))
  )
    throw new Error('无效的素材分类');
  return path;
}

function decodeBinary(encoded) {
  return Uint8Array.from(atob(encoded), (value) => value.charCodeAt(0));
}

function encodeBinary(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.split(',', 2)[1]);
    reader.readAsDataURL(blob);
  });
}
const emptyMetadata = {
  aliases: {},
  descriptions: {},
  tags: {},
  references: {},
  sceneCards: {},
  cgCards: {},
  voiceCards: {},
  deletedSceneCards: [],
  deletedCgCards: [],
  deletedVoiceCards: [],
};

function gameConfig(name, id) {
  return { Game_name: name, Game_key: id, Title_img: 'WebGAL_New_Enter_Image.webp' };
}

function makeProject(name, id = crypto.randomUUID()) {
  const clean = name.trim();
  if (!clean || /[\\/\u0000]/.test(clean) || clean === '.' || clean === '..')
    throw new Error('请输入有效的项目名称');
  return { id, name: clean, config: gameConfig(clean, id), files: {}, snapshots: [] };
}

function configText(config) {
  return Object.entries(config)
    .map(([key, value]) => `${key}:${value};\n`)
    .join('');
}

function saveGameConfig(project, config) {
  project.config = config;
  project.files['game/config.txt'] = configText(config);
}

function sceneNames(project, prefix = SCENES) {
  return Object.keys(project.files)
    .filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length))
    .filter(
      (path) =>
        path.endsWith('.txt') && !path.includes('/') && path !== '__ollaic_preview_entry__.txt',
    )
    .sort();
}

function getInfo(project) {
  return { path: projectPath(project), config: project.config, scenes: sceneNames(project) };
}

async function getProject(path) {
  const { id } = projectAddress(path);
  const project = await readProject(id);
  if (!project) throw new Error('找不到项目');
  return project;
}

function mutate(path, update) {
  return updateProject(projectAddress(path).id, update);
}

async function getPathFile(path) {
  const project = await getProject(path);
  return readFile(project, projectAddress(path).relative);
}

async function projectText(path) {
  return fileText(await getPathFile(path));
}

async function parseJson(file, fallback) {
  return file === undefined ? fallback : JSON.parse(await fileText(file));
}

async function readJson(path, relative, fallback) {
  return parseJson(readFile(await getProject(path), relative), fallback);
}

function fileRecord(project, relative, data) {
  project.files[filePath(relative)] = data;
}

function writeText(path, text) {
  return mutate(path, (project) => fileRecord(project, projectAddress(path).relative, text));
}

function writeJson(path, relative, data) {
  return mutate(path, (project) => fileRecord(project, relative, JSON.stringify(data)));
}

function deleteFile(path) {
  return mutate(path, (project) => {
    const { relative } = projectAddress(path);
    delete project.files[relative];
  });
}

function fileName(value) {
  if (filePath(value).includes('/')) throw new Error('请输入文件名');
  return value;
}

async function fetchSample(name, binary = false) {
  const response = await fetch(new URL('sample/' + name, import.meta.url));
  if (!response.ok) throw new Error('示例工程加载失败');
  return binary ? response.blob() : response.text();
}

export async function seedExample() {
  let project = await readProject(SAMPLE_ID);
  if (!project) {
    project = makeProject(SAMPLE_NAME, SAMPLE_ID);
    saveGameConfig(project, { ...project.config, Title_img: 'station.png' });
    const names = ['start.txt', 'train.txt', 'goodbye.txt'];
    const [station, ...scripts] = await Promise.all([
      fetchSample('station.png', true),
      ...names.map((name) => fetchSample(name)),
    ]);
    project.files['game/background/station.png'] = station;
    names.forEach((name, index) => {
      project.files[SCENES + name] = scripts[index];
    });
    project.files[characterFile] = JSON.stringify({
      characters: [
        {
          id: 'rin',
          name: '凛',
          aliases: [],
          description: '每天搭末班车往返夏川站。',
          personality: '说话直接，很少把告别拖得太长。',
          stance: '中立',
          keywords: ['夏川站'],
          dialogueStyle: '用短句。',
          gender: '女',
          age: '',
          sprites: [],
          relations: [],
          notes: '',
        },
      ],
    });
    project.files[memoryFile] = JSON.stringify({
      worldSetting: '夏川站的末班车会沿海岸线行驶。',
      writingStyle: '短句，留出停顿，让声音和动作推动情节。',
      userPreferences: '',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    try {
      await addProject(project);
    } catch (error) {
      if (error.name !== 'ConstraintError') throw error;
      project = await readProject(SAMPLE_ID);
    }
  }
  return getInfo(project);
}

async function createProject(name) {
  const project = makeProject(name);
  saveGameConfig(project, project.config);
  project.files[SCENES + 'start.txt'] = '开始创作你的故事。;\n';
  await addProject(project);
  return getInfo(project);
}

export async function importFiles(entries, fallbackName) {
  const config = entries.find(([path]) => /(?:^|\/)game\/config\.txt$/.test(path));
  if (!config) throw new Error('所选项目缺少 game/config.txt');
  const prefix = config[0].slice(0, -'game/config.txt'.length);
  const configData = Object.fromEntries(
    (await fileText(config[1])).split(/\r?\n/).flatMap((line) => {
      const match = line.match(/^\s*([^:;]+):\s*(.*?)\s*;?\s*$/);
      return match ? [[match[1].trim(), match[2]]] : [];
    }),
  );
  const project = makeProject(prefix.split('/').filter(Boolean).at(-1) || fallbackName);
  project.config = configData;
  project.files = Object.fromEntries(
    entries
      .filter(([path]) => path.startsWith(prefix) && !path.endsWith('/'))
      .map(([path, file]) => [filePath(path.slice(prefix.length)), file])
      .filter(([path]) => path.startsWith('game/') || path === projectMetadataFile),
  );
  if (sceneNames(project).length === 0) throw new Error('所选项目缺少场景脚本');
  await addProject(project);
  return getInfo(project);
}

async function assetList(path, category) {
  const project = await getProject(path);
  const scope = category ? categoryFolder(category) : null;
  return Object.entries(project.files).flatMap(([key, file]) => {
    const [game, folder, ...rest] = key.split('/');
    if (
      game !== 'game' ||
      !rest.length ||
      (scope ? !key.startsWith(`game/${scope}/`) : !roots.includes(folder))
    )
      return [];
    const name = scope?.includes('/') ? key.slice(`game/${scope}/`.length) : rest.join('/');
    const size = toBlob(file, key).size;
    return [
      {
        name,
        path: `${projectPath(project)}/${key}`,
        category: folder,
        size,
        extension: name.split('.').at(-1),
      },
    ];
  });
}

async function exportArchive(path, requestedPath) {
  const project = await getProject(path);
  const entries = await Promise.all(
    Object.entries(project.files)
      .filter(
        ([path]) =>
          (path.startsWith('game/') || path === projectMetadataFile) &&
          !path.endsWith('/__ollaic_preview_entry__.txt'),
      )
      .map(async ([path, file]) => ({ path, data: await encodeBinary(toBlob(file, path)) })),
  );
  const archive = await callCore(3, JSON.stringify(entries));
  const target = requestedPath?.split('/').at(-1);
  const name = target?.endsWith('.zip') ? target : `${project.name}.zip`;
  download(new Blob([decodeBinary(archive)], { type: 'application/zip' }), name);
  return { success: true, warnings: [], outputPath: name };
}

export function download(file, name) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function getSnapshot(project, id) {
  const snapshot = project.snapshots.find((item) => item.info.id === id);
  if (!snapshot) throw new Error('找不到快照');
  return snapshot;
}

function snapshot(project, label, kind, description) {
  const id = crypto.randomUUID();
  const info = {
    id,
    label: label || '项目快照',
    kind: kind || 'manual',
    description,
    createdAt: new Date().toISOString(),
    path: projectPath(project) + '/.ollaic/snapshots/' + id,
    includesEditorState: true,
    fileCount: Object.keys(project.files).length,
  };
  project.snapshots.unshift({ info, config: project.config, files: { ...project.files } });
  return info;
}

async function changeJson(path, relative, fallback, update) {
  // Editable JSON documents are held as strings, including imported copies.
  return mutate(path, (project) => {
    const file = readFile(project, relative);
    const value = file === undefined ? structuredClone(fallback) : JSON.parse(file);
    const result = update(value);
    fileRecord(project, relative, JSON.stringify(value));
    return result;
  });
}

function emptyMemory() {
  return { worldSetting: '', writingStyle: '', userPreferences: '', updatedAt: '' };
}

function mutateMemory(path, callback) {
  return changeJson(path, memoryFile, emptyMemory(), (memory) => {
    const time = new Date().toISOString();
    memory.entries ??= [
      ['worldSetting', 'world'],
      ['writingStyle', 'style'],
      ['userPreferences', 'preference'],
    ]
      .filter(([key]) => memory[key]?.trim())
      .map(([key, category]) => ({
        id: `legacy-${key}`,
        content: memory[key],
        category,
        enabled: true,
        source: 'user',
        createdAt: memory.updatedAt,
        updatedAt: memory.updatedAt,
      }));
    callback(memory.entries, time);
    memory.updatedAt = time;
    return structuredClone(memory);
  });
}

function memoryIndex(entries, id, expectedUpdatedAt) {
  const index = entries.findIndex((entry) => entry.id === id);
  if (index < 0) throw new Error('找不到这条项目记忆');
  if (expectedUpdatedAt && entries[index].updatedAt !== expectedUpdatedAt)
    throw new Error('项目记忆已被更改，请刷新后重试');
  return index;
}

export function projectCommands(selectedFiles) {
  const saveAsset = async (project, category, name, file) => {
    fileName(name);
    const folder = categoryFolder(category);
    await writeText(`${project}/game/${folder}/${name}`, file);
    return {
      name,
      category,
      path: `${project}/game/${folder}/${name}`,
      size: file.size,
      extension: name.split('.').at(-1),
    };
  };
  const characters = (projectPath) =>
    readJson(projectPath, characterFile, { characters: [] }).then((data) => data.characters);
  const findCharacter = (items, id) => {
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('找不到角色');
    return index;
  };
  return {
    get_project_storage: () => ({ managed: true }),
    create_managed_project: ({ name }) => createProject(name),
    init_project: ({ name }) => createProject(name),
    open_project: async ({ path }) => getInfo(await getProject(path)),
    save_config: ({ projectPath, config }) =>
      mutate(projectPath, (project) => saveGameConfig(project, config)),
    get_scene_path: ({ projectPath, sceneName }) =>
      `${projectPath}/${SCENES}${fileName(sceneName)}`,
    create_scene: ({ projectPath, sceneName }) =>
      mutate(projectPath, (project) => {
        const name = fileName(sceneName);
        const path = SCENES + (name.endsWith('.txt') ? name : name + '.txt');
        if (readFile(project, path) !== undefined) throw new Error('同名场景已存在');
        fileRecord(project, path, '');
        return `${projectPath}/${path}`;
      }),
    list_scenes: async ({ dir }) =>
      sceneNames(await getProject(dir), projectAddress(dir).relative + '/'),
    parse_scene: ({ source }) => callCore(0, source),
    serialize_scene: ({ nodes }) => callCore(1, JSON.stringify(nodes)),
    load_scene: async ({ path }) => callCore(0, await projectText(path)),
    save_scene: async ({ path, nodes }) =>
      writeText(path, await callCore(1, JSON.stringify(nodes))),
    read_file_text: ({ path }) => projectText(path),
    write_file_text: ({ path, content }) => writeText(path, content),
    delete_scene: ({ path }) => deleteFile(path),
    rename_scene: ({ path, newName }) =>
      mutate(path, (project) => {
        const { relative } = projectAddress(path);
        const original = readFile(project, relative);
        if (original === undefined) throw new Error('找不到场景');
        const next = SCENES + fileName(newName);
        if (next === relative) return path;
        if (readFile(project, next) !== undefined) throw new Error('同名场景已存在');
        fileRecord(project, next, original);
        delete project.files[relative];
        return `${projectPath(project)}/${next}`;
      }),
    import_project_archive: async ({ path }) => {
      const file = selectedFiles.get(path);
      if (!file || file.size > 25 * 1024 * 1024)
        throw new Error('请选择 25 MB 以内的 WebGAL 项目压缩包');
      const unpacked = await callCore(2, new Uint8Array(await file.arrayBuffer()));
      const entries = unpacked.map(([name, data]) => [name, toBlob(decodeBinary(data), name)]);
      return importFiles(await textEntries(entries), file.name.replace(/\.zip$/i, ''));
    },
    export_project: ({ projectPath, outputPath }) => exportArchive(projectPath, outputPath),
    read_project_metadata: ({ projectPath }) => readJson(projectPath, projectMetadataFile, null),
    save_project_metadata: ({ projectPath, metadata }) =>
      writeJson(projectPath, projectMetadataFile, metadata),
    list_project_snapshots: async ({ projectPath }) =>
      (await getProject(projectPath)).snapshots.map((item) => item.info),
    create_project_snapshot: ({ projectPath, label, kind, description }) =>
      mutate(projectPath, (project) => snapshot(project, label, kind, description)),
    rename_project_snapshot: ({ projectPath, snapshotId, label }) =>
      mutate(projectPath, (project) => {
        const item = getSnapshot(project, snapshotId);
        item.info.label = label;
        return item.info;
      }),
    delete_project_snapshot: ({ projectPath, snapshotId }) =>
      mutate(projectPath, (project) => {
        getSnapshot(project, snapshotId);
        project.snapshots = project.snapshots.filter((item) => item.info.id !== snapshotId);
      }),
    restore_project_snapshot: ({ projectPath, snapshotId }) =>
      mutate(projectPath, (project) => {
        const restore = getSnapshot(project, snapshotId);
        const backup = snapshot(project, '恢复前备份', 'beforeRestore');
        project.files = { ...restore.files };
        project.config = restore.config;
        return backup;
      }),
    list_characters: ({ projectPath }) => characters(projectPath),
    list_character_names: async ({ projectPath }) =>
      (await characters(projectPath)).map(({ id, name }) => ({ id, name })),
    get_character: async ({ projectPath, id }) => {
      const items = await characters(projectPath);
      return items[findCharacter(items, id)];
    },
    create_character: ({ projectPath, character }) =>
      changeJson(projectPath, characterFile, { characters: [] }, (data) => {
        const entry = { ...character, id: character.id || crypto.randomUUID() };
        if (data.characters.some((item) => item.id === entry.id || item.name === entry.name))
          throw new Error('角色已存在');
        data.characters.push(entry);
        return entry;
      }),
    update_character: ({ projectPath, character }) =>
      changeJson(projectPath, characterFile, { characters: [] }, (data) => {
        data.characters[findCharacter(data.characters, character.id)] = character;
        return character;
      }),
    delete_character: ({ projectPath, id }) =>
      changeJson(projectPath, characterFile, { characters: [] }, (data) => {
        data.characters.splice(findCharacter(data.characters, id), 1);
      }),
    save_characters: ({ projectPath, characters }) =>
      writeJson(projectPath, characterFile, { characters }),
    list_all_assets: ({ projectPath }) => assetList(projectPath),
    list_assets: ({ projectPath, category }) => assetList(projectPath, category),
    import_asset: ({ projectPath, category, sourcePath }) => {
      const file = selectedFiles.get(sourcePath);
      if (!file) throw new Error('找不到所选文件，请重新选择');
      return saveAsset(projectPath, category, file.name, file);
    },
    save_generated_asset: ({ projectPath, category, filename, base64Data }) =>
      saveAsset(projectPath, category, filename, toBlob(decodeBinary(base64Data), filename)),
    delete_asset: ({ projectPath, category, filename }) =>
      deleteFile(`${projectPath}/game/${categoryFolder(category)}/${filePath(filename)}`),
    rename_asset: ({ projectPath, category, oldName, newName }) =>
      mutate(projectPath, (project) => {
        const before = `game/${categoryFolder(category)}/${filePath(oldName)}`;
        const after = `game/${categoryFolder(category)}/${filePath(newName)}`;
        const file = readFile(project, before);
        if (file === undefined) throw new Error('找不到素材');
        if (before === after) return;
        if (readFile(project, after) !== undefined) throw new Error('同名文件已存在');
        fileRecord(project, after, file);
        delete project.files[before];
      }),
    find_asset_usages: async ({ projectPath, filename }) => {
      const project = await getProject(projectPath);
      const matches = await Promise.all(
        sceneNames(project).map(async (sceneFile) => {
          const source = await fileText(readFile(project, SCENES + sceneFile));
          const nodes = await callCore(0, source);
          return nodes.flatMap((node, index) =>
            [node.asset, node.voice, node.content].includes(filename)
              ? [
                  {
                    sceneFile,
                    lineNumber: index + 1,
                    lineContent: node.content,
                    command: node.type,
                  },
                ]
              : [],
          );
        }),
      );
      return matches.flat();
    },
    load_asset_metadata: ({ projectPath }) => readJson(projectPath, metadataFile, emptyMetadata),
    save_asset_metadata: ({ projectPath, metadata }) =>
      writeJson(projectPath, metadataFile, metadata),
    sync_scene_voice_cards: async ({ projectPath }) =>
      Object.values((await readJson(projectPath, metadataFile, emptyMetadata)).voiceCards ?? {}),
    fill_voice_card: ({ projectPath, voiceCardId, assetFilename }) =>
      changeJson(projectPath, metadataFile, emptyMetadata, (metadata) => {
        const card = metadata.voiceCards[voiceCardId];
        if (!card) throw new Error('找不到配音卡片');
        card.voiceAsset = assetFilename;
        return card;
      }),
    delete_voice_card: ({ projectPath, voiceCardId }) =>
      changeJson(projectPath, metadataFile, emptyMetadata, (metadata) => {
        delete metadata.voiceCards[voiceCardId];
        if (!metadata.deletedVoiceCards.includes(voiceCardId))
          metadata.deletedVoiceCards.push(voiceCardId);
      }),
    read_project_memory: ({ projectPath }) => readJson(projectPath, memoryFile, null),
    save_project_memory: ({ projectPath, memory }) => writeJson(projectPath, memoryFile, memory),
    add_project_memory_entry: ({ projectPath, category, content, source }) =>
      mutateMemory(projectPath, (entries, time) => {
        entries.push({
          id: crypto.randomUUID(),
          category,
          content,
          source,
          enabled: true,
          createdAt: time,
          updatedAt: time,
        });
      }),
    update_project_memory_entry: ({ projectPath, id, patch, source, expectedUpdatedAt }) =>
      mutateMemory(projectPath, (entries, time) => {
        const index = memoryIndex(entries, id, expectedUpdatedAt);
        entries[index] = { ...entries[index], ...patch, source, updatedAt: time };
      }),
    delete_project_memory_entry: ({ projectPath, id, expectedUpdatedAt }) =>
      mutateMemory(projectPath, (entries) => {
        entries.splice(memoryIndex(entries, id, expectedUpdatedAt), 1);
      }),
    list_ai_uploads: ({ projectPath }) => readJson(projectPath, uploadsFile, []),
    import_ai_upload: async ({ projectPath, sourcePath }) => {
      const file = selectedFiles.get(sourcePath);
      if (!file || file.size > 2 * 1024 * 1024) throw new Error('请选择 2 MB 以内的参考文本');
      const text = await file.text();
      const id = crypto.randomUUID();
      const storedName = id + '.txt';
      const entry = {
        id,
        name: file.name,
        storedName,
        extension: file.name.split('.').at(-1),
        size: file.size,
        charCount: [...text].length,
        lineCount: text.split('\n').length,
        summary: text.trim().split('\n')[0].slice(0, 120),
        importedAt: String(Date.now()),
      };
      await mutate(projectPath, (project) => {
        const entries = JSON.parse(readFile(project, uploadsFile) ?? '[]');
        fileRecord(project, '.ollaic/uploads/' + storedName, text);
        fileRecord(project, uploadsFile, JSON.stringify([...entries, entry]));
      });
      return entry;
    },
    read_ai_upload: async ({ projectPath, id, fromLine, maxLines, fromChar }) => {
      const project = await getProject(projectPath);
      const entries = await parseJson(readFile(project, uploadsFile), []);
      const entry = entries.find((item) => item.id === id);
      if (!entry) throw new Error('找不到参考文件');
      const source = await fileText(readFile(project, '.ollaic/uploads/' + entry.storedName));
      const lines = source.split('\n');
      const first = Math.max(1, fromLine ?? 1);
      const last = Math.min(lines.length, first + (maxLines ?? 100) - 1);
      const offset = Math.max(0, fromChar ?? 0);
      return {
        id,
        name: entry.name,
        text: lines
          .slice(first - 1, last)
          .join('\n')
          .slice(offset),
        fromLine: first,
        toLine: last,
        fromChar: offset,
        totalLines: lines.length,
        truncated: last < lines.length,
        nextLine: last < lines.length ? last + 1 : null,
        nextChar: null,
      };
    },
    delete_ai_upload: ({ projectPath, id }) =>
      mutate(projectPath, (project) => {
        const entries = JSON.parse(readFile(project, uploadsFile) ?? '[]');
        const entry = entries.find((item) => item.id === id);
        if (!entry) throw new Error('找不到参考文件');
        delete project.files['.ollaic/uploads/' + entry.storedName];
        fileRecord(project, uploadsFile, JSON.stringify(entries.filter((item) => item.id !== id)));
      }),
  };
}

export function textEntries(entries) {
  return Promise.all(
    entries.map(async ([path, file]) => [
      path,
      /\.(txt|json|css)$/i.test(path) ? await fileText(file) : file,
    ]),
  );
}

export async function getAssetBlob(path) {
  const file = await getPathFile(path);
  if (file === undefined) throw new Error('找不到素材');
  return toBlob(file, projectAddress(path).relative);
}
