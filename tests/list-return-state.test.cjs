const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../app/lib/listReturnState.ts"),"utf8");
const mod={exports:{}};
new Function("exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mod.exports);
const {rememberListReturn,consumeListReturn}=mod.exports;
test("list restoration is one-shot and scoped to account and list",()=>{
  const values=new Map();
  const old=Object.getOwnPropertyDescriptor(globalThis,"sessionStorage");
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)}});
  try {
    const state={tab:"all",search:"běh",letter:"B",page:2};
    rememberListReturn("teams","a",state);
    assert.equal(consumeListReturn("teams","b"),null);
    assert.equal(consumeListReturn("challenges","a"),null);
    assert.deepEqual(consumeListReturn("teams","a"),state);
    assert.equal(consumeListReturn("teams","a"),null);
    rememberListReturn("challenges","a",{filter:"completed",month:"2026-11"});
    const k=[...values.keys()][0];
    values.set(k,JSON.stringify({savedAt:Date.now()-3600001,value:{filter:"completed"}}));
    assert.equal(consumeListReturn("challenges","a"),null);
  } finally {if(old)Object.defineProperty(globalThis,"sessionStorage",old);else delete globalThis.sessionStorage;}
});
