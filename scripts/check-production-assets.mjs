import {readdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parse} from 'parse5';
// No recursive copying: only Angular's generated entry point and hashed bundles are deployable.
const directory='dist/radar/browser';
const files=await readdir(directory,{withFileTypes:true});
for(const file of files)assert.ok(file.isFile()&&/^(index\.html|(?:main|polyfills|styles|chunk)-[A-Z0-9]+\.(?:js|css)|\.assetsignore)$/.test(file.name),'Unexpected production asset; inspect build contents before proceeding');
const index=await readFile(directory+'/index.html','utf8');
assert.ok(!/<script\b(?![^>]*\bsrc=)/i.test(index),'Inline scripts require explicit CSP review');
function checkHandlers(node) {
  for(const attribute of node.attrs||[])assert.ok(!/^on/i.test(attribute.name),'Inline event handlers violate production CSP');
  for(const child of node.childNodes||[])checkHandlers(child);
  if(node.content)checkHandlers(node.content);
}
checkHandlers(parse(index));
// Fail closed if unrelated files are added after the build check.
await writeFile(directory+'/.assetsignore','*\n!index.html\n!main-*.js\n!polyfills-*.js\n!chunk-*.js\n!styles-*.css\n');
console.log('Production asset allowlist verified; private directories are outside the deployment root.');
