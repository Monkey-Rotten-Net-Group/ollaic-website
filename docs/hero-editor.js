(() => {
  const dialog = document.querySelector('#hero-editor');
  const media = dialog.closest('.hero-media');
  const plane = media.closest('.hero-plane');
  const expand = plane.querySelector('.hero-editor-expand');
  const dismiss = dialog.querySelector('.hero-editor-close');
  const frame = dialog.querySelector('iframe');
  const status = dialog.querySelector('.hero-editor-status');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const observedDocuments = new WeakSet();
  let rootObserver;
  let animation;
  let focusAfterClose = expand;

  function showLoadingError() {
    status.querySelector('[role="status"]').textContent = '编辑器暂时无法在此窗口打开。';
    status.querySelector('a').hidden = false;
  }

  function finishLoading(error = false) {
    clearTimeout(loadTimeout);
    rootObserver?.disconnect();
    status.hidden = !error;
    if (error) showLoadingError();
  }

  function watchEditor() {
    const editorDocument = frame.contentDocument;
    watchFrameEvents(editorDocument);
    if (status.hidden) return;

    const root = editorDocument?.querySelector('#root');
    if (!root) return;

    function checkRoot() {
      if (root.firstElementChild) finishLoading();
      else if (root.textContent.trim()) finishLoading(true);
    }

    rootObserver?.disconnect();
    rootObserver = new MutationObserver(checkRoot);
    rootObserver.observe(root, { childList: true });
    checkRoot();
  }

  function watchFrameEvents(editorDocument) {
    if (!editorDocument || observedDocuments.has(editorDocument)) return;
    observedDocuments.add(editorDocument);
    editorDocument.addEventListener('dblclick', (event) => {
      if (dialog.matches(':modal') || event.defaultPrevented) return;
      if (event.target.closest('input, textarea, [contenteditable]')) return;
      openEditor();
    });
    editorDocument.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.isComposing || !dialog.matches(':modal')) return;
      if (
        editorDocument.fullscreenElement ||
        editorDocument.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open]',
        )
      )
        return;
      // Let the editor finish handling Escape before closing the surrounding dialog.
      setTimeout(() => {
        if (!event.defaultPrevented) void closeEditor();
      }, 0);
    });
    // The WebGAL preview is another frame inside the editor.
    editorDocument.addEventListener(
      'load',
      (event) => {
        if (event.target.localName === 'iframe') watchFrameEvents(event.target.contentDocument);
      },
      true,
    );
    editorDocument.querySelectorAll('iframe').forEach((nested) => {
      watchFrameEvents(nested.contentDocument);
    });
  }

  function transformFromCard() {
    const card = media.getBoundingClientRect();
    const modal = dialog.getBoundingClientRect();
    const transform = getComputedStyle(plane).transform;
    const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
    const angle = Math.atan2(matrix.b, matrix.a) * (180 / Math.PI);
    const centerX = card.left + card.width / 2 - modal.left - modal.width / 2;
    const centerY = card.top + card.height / 2 - modal.top - modal.height / 2;
    return `translate(${centerX}px, ${centerY}px) rotate(${angle}deg) scale(${media.clientWidth / modal.width}, ${media.clientHeight / modal.height})`;
  }

  function openEditor() {
    if (dialog.matches(':modal')) return;
    focusAfterClose = document.activeElement === frame ? frame : expand;
    if (dialog.open) dialog.close();
    document.documentElement.classList.add('hero-editor-modal-open');
    dialog.showModal();
    if (!reducedMotion.matches) {
      animation = dialog.animate([{ transform: transformFromCard() }, { transform: 'none' }], {
        duration: 360,
        easing: 'cubic-bezier(.22, 1, .36, 1)',
      });
    }
  }

  async function closeEditor() {
    if (!dialog.matches(':modal') || dialog.hasAttribute('data-closing')) return;
    const currentTransform = getComputedStyle(dialog).transform;
    animation?.cancel();
    dialog.dataset.closing = '';
    if (!reducedMotion.matches) {
      animation = dialog.animate(
        [{ transform: currentTransform }, { transform: transformFromCard() }],
        { duration: 280, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' },
      );
      await animation.finished.catch(() => {});
      animation.cancel();
    }
    dialog.close();
    delete dialog.dataset.closing;
    document.documentElement.classList.remove('hero-editor-modal-open');
    dialog.show();
    focusAfterClose.focus({ preventScroll: true });
  }

  status.addEventListener('dblclick', openEditor);
  expand.addEventListener('click', openEditor);
  dismiss.addEventListener('click', closeEditor);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void closeEditor();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) void closeEditor();
  });
  const loadTimeout = setTimeout(showLoadingError, 12000);
  frame.addEventListener('load', watchEditor);
  watchEditor();
})();
