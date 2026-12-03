import test from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const script=await readFile('src/theme.js','utf8');
function load(initial){const values=new Map(initial?[['ala.apariencia',initial]]:[]);const selector={setAttribute(){}},root={dataset:{}};
 vm.runInNewContext(script,{localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},document:{documentElement:root,getElementById:()=>selector,querySelector:()=>({}),addEventListener:(event,cb)=>cb()}});
 return {root,values,selector}}
test('modo oscuro inicial, alternancia y preferencia clara persistente',()=>{
 const env=load();assert.equal(env.root.dataset.theme,'oscuro');env.selector.onchange({target:{value:'claro'}});
 assert.equal(env.root.dataset.theme,'claro');assert.equal(load(env.values.get('ala.apariencia')).root.dataset.theme,'claro');
 assert.equal(load('valor inválido').root.dataset.theme,'oscuro');
});