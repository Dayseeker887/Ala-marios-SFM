import test from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const script=await readFile('src/theme.js','utf8');
function load(initial){const values=new Map(initial?[['ala.apariencia',initial]]:[]);const selector={setAttribute(){}},toggle={setAttribute(){}},root={dataset:{}};
 vm.runInNewContext(script,{localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},document:{documentElement:root,getElementById:id=>id==='theme-toggle'?toggle:selector,querySelector:()=>({}),addEventListener:(event,cb)=>cb()}});
 return {root,values,selector,toggle}}
test('modo claro inicial, alternancia y preferencia oscura persistente',()=>{
 const env=load();assert.equal(env.root.dataset.theme,'claro');env.selector.onchange({target:{value:'oscuro'}});
 assert.equal(env.root.dataset.theme,'oscuro');assert.equal(load(env.values.get('ala.apariencia')).root.dataset.theme,'oscuro');
 assert.equal(load('valor inválido').root.dataset.theme,'claro');
});
test('el botón compacto de apariencia alterna el tema y mantiene sincronizado el selector',()=>{
 const env=load();env.toggle.onclick();assert.equal(env.root.dataset.theme,'oscuro');assert.equal(env.selector.value,'oscuro');assert.equal(env.toggle.textContent,'☀');
 env.toggle.onclick();assert.equal(env.root.dataset.theme,'claro');assert.equal(env.values.get('ala.apariencia'),'claro');assert.equal(env.toggle.textContent,'☾');
});
