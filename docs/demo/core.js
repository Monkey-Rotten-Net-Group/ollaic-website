const encoder = new TextEncoder();
const decoder = new TextDecoder();
let wasm;

export async function callCore(operation, input) {
  wasm ??= fetch(new URL('core.wasm', import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error('无法加载脚本编辑引擎');
      return response.arrayBuffer();
    })
    .then((bytes) => WebAssembly.instantiate(bytes))
    .then(({ instance }) => instance.exports);
  const core = await wasm;
  const data = input instanceof Uint8Array ? input : encoder.encode(input);
  const address = core.input_buffer(data.byteLength);
  new Uint8Array(core.memory.buffer, address, data.byteLength).set(data);
  const length = core.invoke(operation);
  const output = new Uint8Array(core.memory.buffer, core.output_buffer(), length);
  const reply = JSON.parse(decoder.decode(output));
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}
