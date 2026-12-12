// Included after the parser in a one-use worker. Never return exception details.
self.onmessage = async ({data}) => {
  try {
    if (data.size > 64 * MiB) throw new Error('SIZE_LIMIT');
    const buffer = await data.arrayBuffer();
    let content;
    try {
      content = new TextDecoder('utf-8', {fatal:true}).decode(buffer);
    } catch {
      throw new Error('UTF8');
    }
    self.postMessage({session:parseLog(content)});
  } catch (error) {
    const allowed = ['EMPTY','UNSUPPORTED','MIXED','SIZE_LIMIT','CALL_LIMIT','LINE_LIMIT','UTF8'];
    self.postMessage({error:allowed.includes(error.message) ? error.message : 'READ'});
  }
};
