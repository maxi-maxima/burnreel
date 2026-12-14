// Included after the parser in a one-use worker. Never return exception details.
self.onmessage = async ({data}) => {
  try {
    const file = data.file ?? data;
    if (file.size > 64 * MiB) throw new Error('SIZE_LIMIT');
    const buffer = await file.arrayBuffer();
    let content;
    try {
      content = new TextDecoder('utf-8', {fatal:true}).decode(buffer,{stream:!!data.live});
    } catch {
      throw new Error('UTF8');
    }
    // Check append-only continuity before applying a new snapshot to old alerts.
    const hash = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)).join('.');
    if (data.prefix && (data.prefix.size > buffer.byteLength ||
        await hash(new Uint8Array(buffer,0,data.prefix.size)) !== data.prefix.digest)) {
      self.postMessage({error:'changedFile'});
      return;
    }
    // Compare the nonblank lines the parser sees, including malformed ones.
    // Removing padding and joining with LF always fits in the decoded file's original buffer.
    const comparison = data.compare ? new Uint8Array(buffer) : null;
    let used = 0;
    function appendLine(line) {
      if (used) comparison[used++] = 10;
      used += encoder.encodeInto(line,comparison.subarray(used)).written;
    }
    let session;
    try { session = parseLog(content, comparison ? appendLine : undefined); }
    catch (error) {
      if (!data.live || !['EMPTY','UNSUPPORTED'].includes(error.message)) throw error;
      session = null;
    }
    const digest = comparison ? await hash(comparison.subarray(0,used)) : data.live ? await hash(buffer) : null;
    self.postMessage({session,digest});
  } catch (error) {
    const allowed = ['EMPTY','UNSUPPORTED','MIXED','SIZE_LIMIT','CALL_LIMIT','LINE_LIMIT','UTF8'];
    self.postMessage({error:allowed.includes(error.message) ? error.message : 'READ'});
  }
};
