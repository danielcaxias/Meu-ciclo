const test=require("node:test");
const assert=require("node:assert/strict");
const {validateState,normalizeLegacyState,estimateBytes,mergeCloudState,validateAndMeasure}=require("../state");
function fixture(){return {blocks:[{id:"b1",name:"Matemática",color:"#8ea4ff",duration:60,updatedAt:1}],sessions:[{id:"s1",updatedAt:2,subject:"Matemática",color:"#8ea4ff",topic:"Funções",seconds:3600,questions:10,correct:8,notes:"",date:"2026-12-03T10:00:00.000Z"}],deletedSessionIds:[],deletedBlockIds:[],blocksOrderUpdatedAt:1,goalsUpdatedAt:1,position:0,activeTimer:null,theme:"dark",appName:"Meu Ciclo",goals:{dailyMinutes:90,weeklyMinutes:540,dailyQuestions:30}}}
test("accepts valid application state",()=>assert.equal(validateState(fixture()).sessions.length,1));
test("rejects oversized UTF-8 text by bytes",()=>{const s=fixture();s.sessions[0].notes="😀".repeat(20001);assert.throws(()=>validateState(s),/bytes/);});
test("rejects inconsistent question counts",()=>{const s=fixture();s.sessions[0].correct=11;assert.throws(()=>validateState(s),/Acertos/);});
test("merge preserves tombstones and removes deleted sessions",()=>{const remote=fixture(),local=fixture();local.sessions=[];local.deletedSessionIds=[{id:"s1",deletedAt:3}];const merged=mergeCloudState(remote,local);assert.equal(merged.sessions.length,0);assert.equal(merged.deletedSessionIds[0].id,"s1");});
test("merge retains newer remote records",()=>{const remote=fixture(),local=fixture();remote.sessions[0].topic="remote newer";remote.sessions[0].updatedAt=10;local.sessions[0].topic="local older";local.sessions[0].updatedAt=5;assert.equal(mergeCloudState(remote,local).sessions[0].topic,"remote newer");});
test("measures UTF-8 payload and enforces document budget",()=>{const s=fixture();assert.ok(estimateBytes(s)>0);assert.ok(validateAndMeasure(s)<850*1024);});

test("normalizes legacy timestamps without discarding records",()=>{const s=fixture();delete s.sessions[0].updatedAt;delete s.blocks[0].updatedAt;const normalized=normalizeLegacyState(s);assert.ok(normalized.sessions[0].updatedAt>0);assert.equal(normalized.blocks[0].updatedAt,0);assert.equal(normalized.sessions.length,1);});

test("rejects unexpected nested fields",()=>{const s=fixture();s.sessions[0].unexpected="injected";assert.throws(()=>validateState(s),/campos ausentes ou inesperados/);});
