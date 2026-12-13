import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n','\n');
const digest = (text, format) => createHash('sha256').update(text).digest(format);

export async function assemble() {
  const [html, css, parser, worker, analysis, compare, demo, app, views, watch] = await Promise.all(
    ['index.html','style.css','parse.mjs','worker.mjs','analysis.mjs','compare.mjs','demo.mjs','app.mjs','views.mjs','watch.mjs']
      .map(file => read('src/' + file)));
  const inline = code => code.replace(/^export /gm, '');
  const workerText = inline(parser) + '\n' + worker;
  const js = ["'use strict';", 'const workerText = ' + JSON.stringify(workerText) + ';',
    inline(analysis),inline(compare.replace("import {analyze} from './analysis.mjs';",'')),
    inline(demo),app,views,watch,'show(example());'].join('\n');
  if (/<\/script/i.test(js)) throw new Error('Unsafe inline script delimiter');
  return html.replace('%%HASH%%', digest(js, 'base64'))
    .replace('%%CSS%%', () => css).replace('%%JS%%', () => js);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = await assemble();
  const name = 'burnreel-' + JSON.parse(await read('package.json')).version + '.html';
  const sum = digest(html, 'hex') + '  ' + name + '\n';
  await mkdir('dist', {recursive:true});
  await writeFile('dist/index.html', html);
  await writeFile('dist/' + name, html);
  await writeFile('dist/SHA256SUMS.txt', sum);
  if (process.argv.includes('--site')) await writeFile('docs/index.html', html);
  console.log(sum.trim());
}
