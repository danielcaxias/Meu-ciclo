const MAX_DOCUMENT_BYTES = 850 * 1024;

function isObject(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function assert(ok, message) { if (!ok) throw new Error(message); }
function str(v, max, label, allowEmpty=true) {
  assert(typeof v === "string" && (allowEmpty || v.length > 0), label + " inválido");
  assert(Buffer.byteLength(v, "utf8") <= max, label + " excede o limite de bytes");
}
function num(v, min, max, label, integer=false) {
  assert(typeof v === "number" && Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v)), label + " inválido");
}
function id(v, label="identificador") {
  assert(typeof v === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(v), label + " inválido");
}
function color(v, label) {
  assert(typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v), label + " inválida");
}
function exactKeys(value, keys, label) {
  assert(isObject(value) && keys.every(k=>Object.hasOwn(value,k)) && Object.keys(value).every(k=>keys.includes(k)), label + " contém campos ausentes ou inesperados");
}
function validateState(s) {
  assert(isObject(s), "Estado inválido");
  const required = ["blocks","sessions","deletedSessionIds","deletedBlockIds","blocksOrderUpdatedAt","goalsUpdatedAt","position","activeTimer","theme","appName","goals"];
  assert(required.every(k => Object.hasOwn(s,k)) && Object.keys(s).every(k => required.includes(k)), "Estrutura do estado inválida");
  for (const k of ["blocks","sessions","deletedSessionIds","deletedBlockIds"]) assert(Array.isArray(s[k]), "Lista inválida: " + k);
  assert(s.blocks.length <= 500, "Quantidade de blocos excede o limite seguro");
  const seenBlocks = new Set();
  for (const b of s.blocks) {
    exactKeys(b,["id","name","color","duration","updatedAt"],"Bloco"); id(b.id); assert(!seenBlocks.has(b.id), "Bloco duplicado"); seenBlocks.add(b.id);
    str(b.name, 160, "Nome da matéria", false); color(b.color,"Cor do bloco"); num(b.duration,1,60,"Duração",true); num(b.updatedAt ?? 0,0,Number.MAX_SAFE_INTEGER,"Atualização do bloco");
  }
  const seenSessions = new Set();
  for (const x of s.sessions) {
    exactKeys(x,["id","updatedAt","subject","color","topic","seconds","questions","correct","notes","date"],"Sessão"); id(x.id); assert(!seenSessions.has(x.id), "Sessão duplicada"); seenSessions.add(x.id);
    num(x.updatedAt,0,Number.MAX_SAFE_INTEGER,"Atualização da sessão");
    str(x.subject,160,"Matéria da sessão",false); color(x.color,"Cor da sessão");
    str(x.topic,40000,"Assunto"); str(x.notes,80000,"Observações");
    num(x.seconds,1,86400,"Duração da sessão",true);
    num(x.questions,0,1000,"Questões",true); num(x.correct,0,1000,"Acertos",true);
    assert(x.correct <= x.questions, "Acertos não podem superar questões");
    str(x.date,80,"Data",false); assert(Number.isFinite(Date.parse(x.date)), "Data da sessão inválida");
  }
  for (const key of ["deletedSessionIds","deletedBlockIds"]) {
    const seen = new Set();
    for (const t of s[key]) {
      exactKeys(t,["id","deletedAt"],"Registro de exclusão"); id(t.id); assert(!seen.has(t.id), "Exclusão duplicada"); seen.add(t.id);
      num(t.deletedAt,0,Number.MAX_SAFE_INTEGER,"Data de exclusão");
    }
  }
  num(s.blocksOrderUpdatedAt,0,Number.MAX_SAFE_INTEGER,"Atualização da ordem");
  num(s.goalsUpdatedAt,0,Number.MAX_SAFE_INTEGER,"Atualização das metas");
  num(s.position,0,Number.MAX_SAFE_INTEGER,"Posição",true);
  assert(s.theme === "dark" || s.theme === "light", "Tema inválido");
  str(s.appName,120,"Nome do aplicativo");
  assert(isObject(s.goals), "Metas inválidas");
  assert(Object.keys(s.goals).length === 3 && ["dailyMinutes","weeklyMinutes","dailyQuestions"].every(k => Object.hasOwn(s.goals,k)), "Estrutura das metas inválida");
  num(s.goals.dailyMinutes,1,1440,"Meta diária",true);
  num(s.goals.weeklyMinutes,1,10080,"Meta semanal",true);
  num(s.goals.dailyQuestions,1,1000,"Meta de questões",true);
  if (s.activeTimer !== null) {
    const t=s.activeTimer;
    exactKeys(t,["blockId","subject","color","startedAt","elapsed","questions","correct"],"Cronômetro");
    if (t.blockId !== null) id(t.blockId,"ID do bloco do cronômetro");
    str(t.subject,160,"Matéria do cronômetro"); color(t.color,"Cor do cronômetro");
    if (t.startedAt !== null) num(t.startedAt,0,Number.MAX_SAFE_INTEGER,"Início do cronômetro");
    num(t.elapsed,0,Number.MAX_SAFE_INTEGER,"Tempo acumulado",true);
    num(t.questions,0,1000,"Questões do cronômetro",true); num(t.correct,0,1000,"Acertos do cronômetro",true);
    assert(t.correct <= t.questions, "Acertos do cronômetro inválidos");
  }
  return s;
}

// Estimativa conservadora do tamanho serializado para manter margem abaixo do limite
// rígido de 1 MiB por documento do Firestore.
function estimateBytes(value) {
  if (value === null) return 1;
  if (typeof value === "string") return Buffer.byteLength(value,"utf8")+1;
  if (typeof value === "boolean") return 1;
  if (typeof value === "number") return 8;
  if (Array.isArray(value)) return 1 + value.reduce((n,v)=>n+estimateBytes(v),0);
  if (isObject(value)) return 32 + Object.entries(value).reduce((n,[k,v])=>n+Buffer.byteLength(k,"utf8")+1+estimateBytes(v),0);
  throw new Error("Tipo de dado não permitido");
}
function mergeCloudState(remote={}, local={}) {
  const merged={...remote,...local};
  const mergeTombstones=key=>{
    const map=new Map();
    for(const item of [...(remote[key]||[]),...(local[key]||[])])
      if(item?.id) map.set(item.id,Math.max(map.get(item.id)||0,Number(item.deletedAt)||0));
    return Array.from(map,([id,deletedAt])=>({id,deletedAt}));
  };
  merged.deletedSessionIds=mergeTombstones("deletedSessionIds");
  merged.deletedBlockIds=mergeTombstones("deletedBlockIds");
  const mergeItems=(key,deletedKey)=>{
    const map=new Map();
    for(const item of remote[key]||[]) if(item?.id) map.set(item.id,item);
    for(const item of local[key]||[]) {
      if(!item?.id) continue;
      const previous=map.get(item.id);
      if(!previous || (Number(item.updatedAt)||0)>=(Number(previous.updatedAt)||0)) map.set(item.id,item);
    }
    const deleted=new Map(merged[deletedKey].map(x=>[x.id,Number(x.deletedAt)||0]));
    return Array.from(map.values()).filter(item=>(deleted.get(item.id)||0)<=(Number(item.updatedAt)||0));
  };
  const blocks=mergeItems("blocks","deletedBlockIds"), sessions=mergeItems("sessions","deletedSessionIds");
  const orderSource=(Number(local.blocksOrderUpdatedAt)||0)>=(Number(remote.blocksOrderUpdatedAt)||0)?local:remote;
  const orderedIds=(orderSource.blocks||[]).map(x=>x.id), blockMap=new Map(blocks.map(x=>[x.id,x]));
  merged.blocks=orderedIds.map(id=>blockMap.get(id)).filter(Boolean);
  for(const item of blocks) if(!orderedIds.includes(item.id)) merged.blocks.push(item);
  merged.sessions=sessions;
  merged.blocksOrderUpdatedAt=Math.max(Number(remote.blocksOrderUpdatedAt)||0,Number(local.blocksOrderUpdatedAt)||0);
  const lt=Number(local.goalsUpdatedAt)||0, rt=Number(remote.goalsUpdatedAt)||0;
  merged.goals=lt>=rt?(local.goals||remote.goals):(remote.goals||local.goals);
  merged.goalsUpdatedAt=Math.max(lt,rt);
  if(!merged.blocks.length && !(merged.deletedBlockIds||[]).length) merged.blocks=[];
  if(!Array.isArray(merged.sessions)) merged.sessions=[];
  merged.position=Math.max(0,Math.min(Number(merged.position)||0,merged.blocks.length-1));
  return merged;
}
function normalizeLegacyState(input) {
  assert(isObject(input), "Estado inválido");
  const state={...input};
  if(Array.isArray(state.blocks)) state.blocks=state.blocks.map(b=>isObject(b)?{...b,updatedAt:Number.isFinite(Number(b.updatedAt))?Number(b.updatedAt):0}:b);
  if(Array.isArray(state.sessions)) state.sessions=state.sessions.map(x=>isObject(x)?{...x,updatedAt:Number.isFinite(Number(x.updatedAt))?Number(x.updatedAt):(Number.isFinite(Date.parse(x.date))?Date.parse(x.date):0)}:x);
  return state;
}
function validateAndMeasure(input) {
  const state=normalizeLegacyState(input);
  validateState(state);
  const bytes=estimateBytes({state,updatedAt:{__type:"timestamp"}});
  assert(bytes <= MAX_DOCUMENT_BYTES, "Histórico muito grande para sincronizar com segurança. Exporte um backup; seus dados locais foram preservados.");
  return bytes;
}
module.exports={MAX_DOCUMENT_BYTES,validateState,normalizeLegacyState,estimateBytes,mergeCloudState,validateAndMeasure};
