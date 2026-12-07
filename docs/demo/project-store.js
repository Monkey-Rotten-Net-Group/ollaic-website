const PROJECTS = 'projects';
let database;

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('ollaic-website-demo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PROJECTS);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

function transact(mode, run) {
  return openDatabase().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(PROJECTS, mode);
        const store = transaction.objectStore(PROJECTS);
        let value;
        let failure;
        transaction.oncomplete = () => resolve(value);
        transaction.onabort = () => reject(failure ?? transaction.error);
        try {
          run(
            store,
            (result) => {
              value = result;
            },
            (error) => {
              failure = error;
              transaction.abort();
            },
          );
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      }),
  );
}

export function readProject(id) {
  return transact('readonly', (store, result) => {
    const request = store.get(id);
    request.onsuccess = () => result(request.result);
  });
}

export function addProject(project) {
  return transact('readwrite', (store) => store.add(project, project.id));
}

export function updateProject(id, update) {
  return transact('readwrite', (store, result, abort) => {
    const request = store.get(id);
    request.onsuccess = () => {
      try {
        if (!request.result) throw new Error('找不到项目');
        const project = request.result;
        result(update(project));
        store.put(project, id);
      } catch (error) {
        abort(error);
      }
    };
  });
}

export function filePath(value) {
  if (typeof value !== 'string') throw new Error('无效的文件路径');
  const parts = value.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || /[\\\u0000]/.test(part))) {
    throw new Error('无效的文件路径');
  }
  return value;
}

export function projectAddress(path) {
  const match =
    typeof path === 'string' && path.match(/^\/projects\/([\w-]+)\/([^/]+)(?:\/(.+))?$/);
  if (!match) throw new Error('请在浏览器中打开 WebGAL 项目');
  const [, id, name, relative] = match;
  return { id, name, relative: relative ? filePath(relative) : undefined };
}

export function projectPath(project) {
  return `/projects/${project.id}/${project.name}`;
}

export function readFile(project, path) {
  return Object.hasOwn(project.files, path) ? project.files[path] : undefined;
}

export function fileText(file) {
  if (typeof file === 'string') return file;
  if (file instanceof Blob) return file.text();
  throw new Error('找不到文件');
}

export function toBlob(file, path) {
  if (file instanceof Blob && file.type) return file;
  const mime =
    {
      txt: 'text/plain; charset=utf-8',
      json: 'application/json',
      css: 'text/css',
      webp: 'image/webp',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      avif: 'image/avif',
      gif: 'image/gif',
      svg: 'image/svg+xml',
      mp3: 'audio/mpeg',
      ogg: 'audio/ogg',
      wav: 'audio/wav',
      mp4: 'video/mp4',
      webm: 'video/webm',
    }[path.split('.').pop().toLowerCase()] ?? 'application/octet-stream';
  return new Blob([file], { type: mime });
}
