import test from 'node:test';
import assert from 'node:assert/strict';
import { Input, DEFAULT_BINDINGS, normalizeBindings, keyLabel } from '../src/input.js';

test('改键数据校验：冲突或非法存档恢复默认，完整配置可往返',()=>{
  assert.deepEqual(normalizeBindings(null),DEFAULT_BINDINGS);
  assert.deepEqual(normalizeBindings({...DEFAULT_BINDINGS,jump:'KeyA'}),DEFAULT_BINDINGS);
  assert.deepEqual(normalizeBindings({...DEFAULT_BINDINGS,jump:'<script>'}),DEFAULT_BINDINGS);
  const custom={...DEFAULT_BINDINGS,dodge:'KeyL'};
  assert.deepEqual(normalizeBindings(custom),custom);
  assert.equal(keyLabel('ShiftLeft'),'左 Shift');
});
test('改键实时生效、冲突交换、取消捕获与恢复默认',async()=>{
  globalThis.window=new EventTarget();globalThis.document=new EventTarget();
  globalThis.HTMLInputElement=class {};globalThis.HTMLSelectElement=class {};globalThis.HTMLTextAreaElement=class {};
  const saves=new Map();globalThis.localStorage={getItem:k=>saves.get(k),setItem:(k,v)=>saves.set(k,v)};
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>[]}});
  const input=new Input(new EventTarget());
  const key=(type,code)=>{const e=new Event(type,{cancelable:true});Object.defineProperty(e,'code',{value:code});window.dispatchEvent(e);};
  input.setBinding('dodge','KeyL');key('keydown','KeyL');assert.equal(input.read().dodge,true);key('keyup','KeyL');input.consume();
  key('keydown','ShiftLeft');assert.equal(input.read().dodge,false);key('keyup','ShiftLeft');
  assert.equal(input.setBinding('dodge','KeyQ').swapped,'parry');assert.equal(input.bindings.parry,'KeyL');
  const capture=input.awaitBinding('focus');key('keydown','KeyF');assert.equal((await capture).code,'KeyF');assert.equal(input.read().focus,false,'捕获键不泄露进战斗');
  const cancel=input.awaitBinding('light');key('keydown','Escape');assert.equal((await cancel).cancelled,true);assert.equal(input.bindings.light,'KeyJ');
  input.resetBindings();assert.deepEqual(input.bindings,DEFAULT_BINDINGS);assert.equal(saves.size,1,'只保存键位偏好');
});
