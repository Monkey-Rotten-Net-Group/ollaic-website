const parameters = new URLSearchParams(location.search);
if (!localStorage.getItem('lang')) localStorage.setItem('lang', '0');
if (parameters.has('previewSession')) {
  // The following classic scripts precede the engine's module entry point.
  const ready = import('../debug-socket.js').then(({ installPreviewSocket }) => {
    installPreviewSocket(parameters.get('previewSession'));
  });
  window.ollaicRuntimeReady = ready;
}
