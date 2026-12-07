import { filePath, projectAddress, readFile, readProject, toBlob } from './project-store.js';

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const root = new URL('./', self.location).pathname;
const runtimeRoot = root + 'runtime/';

function fileResponse(file, relative) {
  return new Response(toBlob(file, relative), {
    headers: {
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "sandbox; default-src 'none'",
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function projectResponse(event, url, relative) {
  const client = await self.clients.get(event.clientId);
  const id = new URL(client?.url ?? url.href).searchParams.get('project');
  if (id) {
    const project = await readProject(id);
    const file = project && readFile(project, filePath(relative));
    if (file !== undefined) return fileResponse(file, relative);
  }
  if (
    !/^(game\/(tex|animation|template)\/|game\/background\/WebGAL_New_Enter_Image\.webp$|game\/background\/WebGalEnter\.webp$|game\/userStyleSheet\.css$)/.test(
      relative,
    )
  ) {
    return new Response(null, { status: 404 });
  }
  return fetch(new URL('runtime/' + relative, self.location));
}

async function mediaResponse(url) {
  const { id, relative } = projectAddress(url.searchParams.get('path'));
  const project = await readProject(id);
  const file = project && relative && readFile(project, relative);
  if (file === undefined) return new Response(null, { status: 404 });
  return fileResponse(file, relative);
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  const notFound = () => new Response(null, { status: 404 });
  if (url.pathname === root + 'media') {
    event.respondWith(mediaResponse(url).catch(notFound));
    return;
  }
  const prefix = [runtimeRoot + 'game/', '/game/'].find((path) => url.pathname.startsWith(path));
  if (!prefix) return;
  event.respondWith(
    projectResponse(
      event,
      url,
      'game/' + decodeURIComponent(url.pathname.slice(prefix.length)),
    ).catch(notFound),
  );
});
