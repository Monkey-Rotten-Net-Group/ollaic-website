// The desktop editor and WebGAL use the same debug messages in separate frames.
// A per-editor BroadcastChannel carries them on hosts without a WebSocket server.
export function installPreviewSocket(session) {
  const NativeWebSocket = window.WebSocket;
  class PreviewSocket extends EventTarget {
    readyState = NativeWebSocket.CONNECTING;

    constructor(url) {
      super();
      this.url = String(url);
      this.channel = new BroadcastChannel(`ollaic-webgal:${session}`);
      this.channel.onmessage = ({ data }) =>
        this.emit('message', new MessageEvent('message', { data }));
      queueMicrotask(() => {
        if (this.readyState !== NativeWebSocket.CONNECTING) return;
        this.readyState = NativeWebSocket.OPEN;
        this.emit('open', new Event('open'));
      });
    }

    emit(type, event) {
      this.dispatchEvent(event);
      this['on' + type]?.(event);
    }

    send(data) {
      if (this.readyState !== NativeWebSocket.OPEN) {
        throw new DOMException('The preview socket is closed', 'InvalidStateError');
      }
      this.channel.postMessage(data);
    }

    close() {
      if (this.readyState === NativeWebSocket.CLOSED) return;
      this.channel.close();
      this.readyState = NativeWebSocket.CLOSED;
      this.emit('close', new CloseEvent('close', { wasClean: true }));
    }
  }

  window.WebSocket = class extends NativeWebSocket {
    constructor(url, protocols) {
      const endpoint = new URL(url, location.href);
      if (session && endpoint.host === location.host && endpoint.pathname === '/api/webgalsync') {
        return new PreviewSocket(endpoint);
      }
      super(url, protocols);
    }
  };
}
