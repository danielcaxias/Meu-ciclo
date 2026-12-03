const $=id=>document.getElementById(id);
const DB_NAME='meu-ciclo-db', DB_VERSION=1;
const RECAPTCHA_ENTERPRISE_SITE_KEY="6Lfsxj0uAAAAAL2H0O3XseUvVwDtnpOM26MPxHCa";
const firebaseConfig={
 apiKey:"AIzaSyAs6rWRxs9nDbZsh6L9F-xUgSAnGK_sH6w",
 authDomain:"meu-ciclo-efe3b.firebaseapp.com",
 projectId:"meu-ciclo-efe3b",
 storageBucket:"meu-ciclo-efe3b.firebasestorage.app",
 messagingSenderId:"968876969490",
 appId:"1:968876969490:web:0c4f4a2d6c7cdfc8dc52cb"
};
let firebaseAuth=null, currentUser=null, cloudReady=false, localDataExists=false, cloudWriteQueue=Promise.resolve();
let activeStorageKey='guest', accountSwitchToken=0, accountSwitching=true;
let guestSessionActive=false, pendingGuestMigration=null;
let db, state={blocks:[],sessions:[],deletedSessionIds:[],deletedBlockIds:[],blocksOrderUpdatedAt:0,goalsUpdatedAt:0,position:0,activeTimer:null,theme:'dark',appName:'Yatimana',goals:{dailyMinutes:90,weeklyMinutes:540,dailyQuestions:30}};
let editingBlock=null, editingSession=null, pendingResolve=null, timerInterval=null;
const defaultBlocks=[
 {id:uid(),name:'Matemática',color:'#8ea4ff',duration:60},
 {id:uid(),name:'Inglês',color:'#72c9b2',duration:60},
 {id:uid(),name:'Matemática',color:'#8ea4ff',duration:60},
 {id:uid(),name:'Computação',color:'#e7a76c',duration:60},
 {id:uid(),name:'Inglês',color:'#72c9b2',duration:60},
 {id:uid(),name:'Física',color:'#c28ee8',duration:60}
];
function uid(){return crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)}
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;d.createObjectStore('data',{keyPath:'key'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function storageKey(key,owner=activeStorageKey){return owner==='guest'?'guest:'+key:'user:'+owner+':'+key}
function freshState(){return {blocks:defaultBlocks.map(b=>({...b})),sessions:[],deletedSessionIds:[],deletedBlockIds:[],blocksOrderUpdatedAt:0,goalsUpdatedAt:0,position:0,activeTimer:null,theme:'dark',appName:'Yatimana',goals:{dailyMinutes:90,weeklyMinutes:540,dailyQuestions:30}}}
function dbGet(key){return new Promise((res,rej)=>{const r=db.transaction('data').objectStore('data').get(key);r.onsuccess=()=>res(r.result?.value);r.onerror=()=>rej(r.error)})}
function dbSet(key,value){return new Promise((res,rej)=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put({key,value});tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
async function save(){
 if(accountSwitching)return;
 const owner=activeStorageKey,uidAtStart=currentUser?.uid||null,snapshot=cloudState();
 await Promise.all(Object.entries(snapshot).map(([k,v])=>dbSet(storageKey(k,owner),v)));
 localDataExists=true;
 if(uidAtStart&&currentUser?.uid===uidAtStart&&activeStorageKey===owner&&cloudReady)queueCloudSave(snapshot,uidAtStart).catch(()=>{});
}
async function loadLocal(owner,allowLegacy=false,token=null){
 const loaded=freshState();let hasData=false;
 for(const k of Object.keys(loaded)){
  let v=await dbGet(storageKey(k,owner));
  // Os dados antigos sem prefixo ficam somente no espaço local sem login.
  if(v===undefined&&allowLegacy&&owner==='guest')v=await dbGet(k);
  if(token!==null&&token!==accountSwitchToken)return false;
  if(v!==undefined){loaded[k]=v;hasData=true;}
 }
 if(!loaded.goals||typeof loaded.goals!=='object'||Array.isArray(loaded.goals))loaded.goals={dailyMinutes:90,weeklyMinutes:540,dailyQuestions:30};
 loaded.goals={dailyMinutes:90,weeklyMinutes:540,dailyQuestions:30,...loaded.goals};
 if(!Array.isArray(loaded.deletedSessionIds))loaded.deletedSessionIds=[];
 if(!Array.isArray(loaded.deletedBlockIds))loaded.deletedBlockIds=[];
 if(!loaded.blocks.length&&!(loaded.deletedBlockIds||[]).length)loaded.blocks=defaultBlocks.map(b=>({...b}));
 loaded.position=Math.floor(Math.max(0,Math.min(Number(loaded.position)||0,loaded.blocks.length-1)));
 if(token!==null&&token!==accountSwitchToken)return false;
 activeStorageKey=owner;state=loaded;localDataExists=hasData;
 applyTheme();renderAll();return true;
}
function cloudState(){
 return JSON.parse(JSON.stringify(state));
}
function mergeCloudState(remote={},local={}){
 const merged={...remote,...local};
 const mergeTombstones=(key)=>{
  const map=new Map();
  for(const item of [...(remote[key]||[]),...(local[key]||[])])
   if(item?.id)map.set(item.id,Math.max(map.get(item.id)||0,Number(item.deletedAt)||0));
  return Array.from(map,([id,deletedAt])=>({id,deletedAt}));
 };
 merged.deletedSessionIds=mergeTombstones('deletedSessionIds');
 merged.deletedBlockIds=mergeTombstones('deletedBlockIds');
 const mergeItems=(key,deletedKey)=>{
  const map=new Map();
  for(const item of (remote[key]||[]))if(item?.id)map.set(item.id,item);
  for(const item of (local[key]||[])){
   if(!item?.id)continue;
   const previous=map.get(item.id);
   if(!previous||(Number(item.updatedAt)||0)>=(Number(previous.updatedAt)||0))map.set(item.id,item);
  }
  const deleted=new Map(merged[deletedKey].map(x=>[x.id,Number(x.deletedAt)||0]));
  return Array.from(map.values()).filter(item=>(deleted.get(item.id)||0)<=(Number(item.updatedAt)||0));
 };
 const blocks=mergeItems('blocks','deletedBlockIds');
 const sessions=mergeItems('sessions','deletedSessionIds');
 const orderSource=(Number(local.blocksOrderUpdatedAt)||0)>=(Number(remote.blocksOrderUpdatedAt)||0)?local:remote;
 const orderedIds=(orderSource.blocks||[]).map(x=>x.id);
 const blockMap=new Map(blocks.map(x=>[x.id,x]));
 merged.blocks=orderedIds.map(id=>blockMap.get(id)).filter(Boolean);
 for(const item of blocks)if(!orderedIds.includes(item.id))merged.blocks.push(item);
 merged.sessions=sessions;
 merged.blocksOrderUpdatedAt=Math.max(Number(remote.blocksOrderUpdatedAt)||0,Number(local.blocksOrderUpdatedAt)||0);
 const localGoalTime=Number(local.goalsUpdatedAt)||0,remoteGoalTime=Number(remote.goalsUpdatedAt)||0;
 merged.goals=localGoalTime>=remoteGoalTime?(local.goals||remote.goals):(remote.goals||local.goals);
 merged.goalsUpdatedAt=Math.max(localGoalTime,remoteGoalTime);
 if(!merged.blocks.length&&!(merged.deletedBlockIds||[]).length)merged.blocks=defaultBlocks;
 if(!Array.isArray(merged.sessions))merged.sessions=[];
 merged.position=Math.floor(Math.max(0,Math.min(Number(merged.position)||0,merged.blocks.length-1)));
 return merged;
}
function validateCloudPayload(payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new Error('Estado de sincronização inválido.');
 for(const key of ['blocks','sessions','deletedSessionIds','deletedBlockIds'])if(!Array.isArray(payload[key]))throw new Error('Lista inválida: '+key);
 if(payload.blocks.length>500)throw new Error('O ciclo ultrapassou o limite seguro de 500 blocos.');
 if(payload.sessions.length>5000)throw new Error('O histórico ultrapassou 5.000 sessões. Exporte um backup antes de continuar.');
 if(payload.deletedSessionIds.length>5000||payload.deletedBlockIds.length>5000)throw new Error('A lista de exclusões ultrapassou o limite seguro. Seus dados não foram apagados; faça um backup e solicite uma revisão.');
 const bytes=v=>new TextEncoder().encode(String(v??'')).length;
 const checkId=(v,label)=>{if(typeof v!=='string'||!v.length||bytes(v)>128)throw new Error(label+' inválido.');};
 const checkColor=v=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v);
 if(!Number.isInteger(payload.position)||payload.position<0||payload.position>Math.max(0,payload.blocks.length-1))throw new Error('Posição do ciclo inválida.');
 if(!Number.isFinite(payload.blocksOrderUpdatedAt)||!Number.isFinite(payload.goalsUpdatedAt))throw new Error('Data de atualização inválida.');
 if(!['dark','light'].includes(payload.theme))throw new Error('Tema inválido.');
 if(typeof payload.appName!=='string'||bytes(payload.appName)>30)throw new Error('Nome do aplicativo inválido.');
 const g=payload.goals;
 if(!g||typeof g!=='object'||!Number.isInteger(g.dailyMinutes)||g.dailyMinutes<1||g.dailyMinutes>1440||!Number.isInteger(g.weeklyMinutes)||g.weeklyMinutes<1||g.weeklyMinutes>10080||!Number.isInteger(g.dailyQuestions)||g.dailyQuestions<1||g.dailyQuestions>1000)throw new Error('Metas de estudo inválidas.');
 for(const b of payload.blocks){if(!b||typeof b!=='object'||Array.isArray(b))throw new Error('Bloco inválido.');checkId(b.id,'ID do bloco');if(typeof b.name!=='string'||bytes(b.name)>160)throw new Error('Nome de matéria excede 160 bytes.');if(!checkColor(b.color))throw new Error('Cor de bloco inválida.');if(!Number.isInteger(Number(b.duration))||Number(b.duration)<1||Number(b.duration)>60)throw new Error('Duração de bloco inválida.');if(b.updatedAt!==undefined&&!Number.isFinite(Number(b.updatedAt)))throw new Error('Data de atualização do bloco inválida.');}
 for(const x of payload.sessions){if(!x||typeof x!=='object'||Array.isArray(x))throw new Error('Registro de estudo inválido.');checkId(x.id,'ID da sessão');if(typeof x.subject!=='string'||bytes(x.subject)>160)throw new Error('Matéria da sessão inválida.');if(x.color!==undefined&&!checkColor(x.color))throw new Error('Cor da sessão inválida.');for(const [key,max,label] of [['topic',10000,'Assunto'],['notes',20000,'Observações'],['date',80,'Data']])if(x[key]!==undefined&&(typeof x[key]!=='string'||bytes(x[key])>max))throw new Error(label+' excede o limite permitido.');if(!Number.isInteger(Number(x.seconds))||Number(x.seconds)<0||Number(x.seconds)>86400)throw new Error('Duração de sessão inválida.');if(!Number.isInteger(Number(x.questions))||Number(x.questions)<0||Number(x.questions)>1000||!Number.isInteger(Number(x.correct))||Number(x.correct)<0||Number(x.correct)>Number(x.questions))throw new Error('Questões/acertos inválidos.');if(x.updatedAt!==undefined&&!Number.isFinite(Number(x.updatedAt)))throw new Error('Data de atualização da sessão inválida.');}
 for(const key of ['deletedSessionIds','deletedBlockIds'])for(const item of payload[key]){if(!item||typeof item!=='object'||Array.isArray(item))throw new Error('Registro de exclusão inválido.');checkId(item.id,'ID excluído');if(!Number.isFinite(Number(item.deletedAt))||Number(item.deletedAt)<0)throw new Error('Data de exclusão inválida.');}
 if(payload.activeTimer!==null){const t=payload.activeTimer;if(!t||typeof t!=='object'||Array.isArray(t))throw new Error('Cronômetro inválido.');if(t.blockId!==null)checkId(t.blockId,'ID do bloco do cronômetro');if(typeof t.subject!=='string'||bytes(t.subject)>160||!checkColor(t.color))throw new Error('Dados do cronômetro inválidos.');if(t.startedAt!==null&&!Number.isFinite(Number(t.startedAt)))throw new Error('Início do cronômetro inválido.');if(!Number.isInteger(Number(t.elapsed))||Number(t.elapsed)<0||!Number.isInteger(Number(t.questions))||Number(t.questions)<0||Number(t.questions)>1000||!Number.isInteger(Number(t.correct))||Number(t.correct)<0||Number(t.correct)>Number(t.questions))throw new Error('Contadores do cronômetro inválidos.');}
 const encoded=new TextEncoder().encode(JSON.stringify({state:payload,updatedAt:{seconds:0,nanoseconds:0}})).length;
 if(encoded>850*1024)throw new Error('O histórico está próximo do limite de armazenamento do Firestore. Exporte um backup; os dados locais foram preservados e nada foi apagado.');
 return true;
}

async function queueCloudSave(snapshot=cloudState(),uid=currentUser?.uid){
 if(!uid||!window.firebase)return;
 validateCloudPayload(snapshot);
 cloudWriteQueue=cloudWriteQueue.catch(()=>{}).then(()=>firebase.firestore().runTransaction(async tx=>{
  const ref=firebase.firestore().collection('users').doc(uid).collection('data').doc('main');
  const snap=await tx.get(ref),remote=snap.exists?(snap.data()?.state||{}):{};
  const merged=mergeCloudState(remote,snapshot);
  validateCloudPayload(merged);
  tx.set(ref,{state:merged,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
  return merged;
 }));
 try{await cloudWriteQueue}catch(e){
  console.error('Falha ao sincronizar:',e);
  toast('Dados salvos neste aparelho, mas a sincronização falhou. Verifique a internet.');
  throw e;
 }
}
async function syncUserData(user,token=++accountSwitchToken){
 cloudReady=false;accountSwitching=true;
 const status=$('accountStatus');
 if(status)status.textContent="Conectado como "+(user.displayName||user.email||"conta Google")+" — carregando dados...";
 const guestSnapshot=pendingGuestMigration||(guestSessionActive&&localDataExists?cloudState():null);
 if(guestSnapshot)pendingGuestMigration=guestSnapshot;
 try{
  const loaded=await loadLocal(user.uid,false,token);
  if(!loaded||token!==accountSwitchToken||currentUser?.uid!==user.uid)return;
  const ref=firebase.firestore().collection('users').doc(user.uid).collection('data').doc('main');
  const accountLocal=cloudState(),hasAccountLocal=localDataExists;
  const local=guestSnapshot?(hasAccountLocal?mergeCloudState(accountLocal,guestSnapshot):guestSnapshot):accountLocal;
  const hasLocal=hasAccountLocal||!!guestSnapshot;
  const merged=await firebase.firestore().runTransaction(async tx=>{
   const snap=await tx.get(ref),remote=snap.exists?(snap.data()?.state||{}):{};
   const result=snap.exists?(hasLocal?mergeCloudState(remote,local):mergeCloudState(remote,remote)):local;
   validateCloudPayload(result);
   tx.set(ref,{state:result,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
   return result;
  });
  if(token!==accountSwitchToken||currentUser?.uid!==user.uid)return;
  state=merged;state.goals={dailyMinutes:90,weeklyMinutes:540,dailyQuestions:30,...(state.goals||{})};
  await Promise.all(Object.entries(state).map(([k,v])=>dbSet(storageKey(k,user.uid),v)));
  localDataExists=true;accountSwitching=false;cloudReady=true;guestSessionActive=false;pendingGuestMigration=null;
  applyTheme();renderAll();unlockApp();
  if(status)status.textContent='Conectado como '+(user.displayName||user.email||'conta Google')+' — sincronizado: '+state.sessions.length+' registro(s).';
  toast('Sincronização concluída: '+state.sessions.length+' registro(s) de estudo.');
 }catch(e){
  if(token!==accountSwitchToken||currentUser?.uid!==user.uid)return;
  accountSwitching=false;cloudReady=false;console.error('Erro na sincronização com a nuvem:',e);
  if(status)status.textContent='Conectado como '+(user.displayName||user.email||'conta Google')+' — falha na sincronização: '+(e.code||e.message||'erro desconhecido');
  unlockApp();toast('Falha na sincronização. Os dados locais desta conta foram preservados; tente novamente com internet.');
 }
}

function authErrorMessage(error){
 const messages={
  "auth/email-already-in-use":"Este e-mail já possui uma conta. Tente entrar.",
  "auth/invalid-email":"Digite um e-mail válido.",
  "auth/weak-password":"A senha precisa ter pelo menos 6 caracteres.",
  "auth/user-not-found":"Conta não encontrada. Confira o e-mail ou crie uma conta.",
  "auth/wrong-password":"Senha incorreta. Tente novamente.",
  "auth/invalid-credential":"E-mail ou senha incorretos.",
  "auth/too-many-requests":"Muitas tentativas. Aguarde um pouco e tente novamente.",
  "auth/network-request-failed":"Sem conexão. Verifique sua internet.",
  "auth/invalid-recaptcha-action":"O Firebase rejeitou a ação do reCAPTCHA na autenticação. Verifique a configuração de proteção contra bots no Firebase Authentication."
 };
 return messages[error.code]||"Não foi possível autenticar. "+(error.message||"Tente novamente.");
}
function renderAccount(){
 const status=$('accountStatus'),fields=$('authFields'),logout=$('logoutBtn'),sync=$('syncNowBtn');
 if(!status||!fields||!logout)return;
 if(currentUser){
  status.textContent="Conectado como "+(currentUser.displayName||currentUser.email||"conta Google");
  fields.classList.add('hidden');logout.classList.remove('hidden');if(sync)sync.classList.remove('hidden');
 }else{
  status.textContent="Você ainda não entrou em uma conta.";
  fields.classList.remove('hidden');logout.classList.add('hidden');if(sync)sync.classList.add('hidden');
 }
}
function unlockApp(){
 $('welcomeScreen')?.classList.add('hidden');
 document.querySelector('.app-shell')?.classList.add('app-ready');
}
async function enterAsGuest(){
 if(currentUser){toast('Você já está conectado a uma conta.');return}
 const btn=$('guestStartBtn');if(btn)btn.disabled=true;
 const token=++accountSwitchToken;accountSwitching=true;cloudReady=false;guestSessionActive=true;
 try{
  const loaded=await loadLocal('guest',true,token);
  if(!loaded||token!==accountSwitchToken)return;
  accountSwitching=false;renderAccount();unlockApp();
 }catch(e){
  accountSwitching=false;guestSessionActive=false;console.error('Falha ao abrir modo convidado:',e);
  toast('Não foi possível carregar os dados locais.');
 }finally{if(btn)btn.disabled=false}
}
async function performGoogleLogin(btn){
 if(!firebaseAuth){toast("O serviço de autenticação ainda não está pronto. Atualize a página e tente novamente.");return}
 if(window.Capacitor?.isNativePlatform?.()){toast("O login Google no APK precisa da integração nativa.");return}
 btn.disabled=true;
 try{
  // A persistência já é configurada na inicialização. Não aguarde aqui:
  // abrir o popup diretamente preserva a ativação do clique em navegadores móveis.
  const provider=new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({prompt:"select_account"});
  // Usa popup primeiro em todos os navegadores. O redirect móvel estava
  // encaminhando o fluxo ao handler, onde o login falhava com "request action is invalid".
  // O catch abaixo mantém redirect apenas como fallback se o popup for bloqueado.
  await firebaseAuth.signInWithPopup(provider);
  toast("Login com Google realizado.");
 }catch(e){
  console.error("Falha no login Google:",{code:e.code,message:e.message,customData:e.customData});
  if(e.code==="auth/popup-blocked"){
   try{
    const provider=new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({prompt:"select_account"});
    await firebaseAuth.signInWithRedirect(provider);
    return;
   }catch(redirectError){
    console.error("Falha no redirect Google:",redirectError);
    toast(authErrorMessage(redirectError));
   }
  }else{
   toast(authErrorMessage(e));
  }
  btn.disabled=false;
 }
}
async function performEmailLogin(emailId,passwordId,button){
 const email=$(emailId).value.trim(),password=$(passwordId).value;
 if(!email||!password){toast("Informe e-mail e senha.");return}
 button.disabled=true;
 try{await firebaseAuth.signInWithEmailAndPassword(email,password);toast("Login realizado.")}
 catch(e){toast(authErrorMessage(e))}
 finally{button.disabled=false}
}
async function performEmailRegister(emailId,passwordId,button){
 const email=$(emailId).value.trim(),password=$(passwordId).value;
 if(!email||!password){toast("Informe e-mail e senha.");return}
 if(password.length<6){toast("A senha precisa ter pelo menos 6 caracteres.");return}
 button.disabled=true;
 try{await firebaseAuth.createUserWithEmailAndPassword(email,password);toast("Conta criada com sucesso.")}
 catch(e){toast(authErrorMessage(e))}
 finally{button.disabled=false}
}
function setupFirebaseAuth(){
 if(!window.firebase){
  $('accountStatus').textContent="Firebase indisponível — modo local.";
  $('welcomeStatus').textContent="A conexão com a conta está indisponível. Você ainda pode usar o modo convidado.";
  accountSwitching=false;
 }else{
  try{
   if(!firebase.apps.length)firebase.initializeApp(firebaseConfig);
   try{
    firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_SITE_KEY),true);
    console.info("Firebase App Check inicializado; renovação automática ativada.");
   }catch(appCheckError){console.error("Não foi possível inicializar o Firebase App Check:",appCheckError);toast("App Check não iniciou. A autenticação continua disponível; confira a configuração.")}
   firebaseAuth=firebase.auth();
   firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(e=>toast(authErrorMessage(e)));
   firebaseAuth.onAuthStateChanged(user=>{
    const token=++accountSwitchToken;currentUser=user;cloudReady=false;accountSwitching=true;renderAccount();
    if(user)syncUserData(user,token);
    else{
     document.querySelector('.app-shell')?.classList.remove('app-ready');
     $('welcomeStatus').textContent='Entre na sua conta para sincronizar seus estudos ou continue como convidado.';
     $('welcomeScreen')?.classList.remove('hidden');
    }
   });
   firebaseAuth.getRedirectResult().then(result=>{if(result&&result.user)toast("Login com Google realizado.")}).catch(e=>toast(authErrorMessage(e)));
  }catch(e){
   $('accountStatus').textContent="Erro ao iniciar o Firebase. O modo convidado continua disponível.";
   $('welcomeStatus').textContent="Não foi possível conectar à conta. Você pode continuar como convidado.";
   console.error("Erro ao iniciar Firebase:",e);
  }
 }
 $('guestStartBtn').onclick=enterAsGuest;
 $('googleLoginBtn').onclick=()=>performGoogleLogin($('googleLoginBtn'));
 $('welcomeGoogleLoginBtn').onclick=()=>performGoogleLogin($('welcomeGoogleLoginBtn'));
 $('loginBtn').onclick=()=>performEmailLogin('authEmail','authPassword',$('loginBtn'));
 $('registerBtn').onclick=()=>performEmailRegister('authEmail','authPassword',$('registerBtn'));
 $('welcomeLoginBtn').onclick=()=>performEmailLogin('welcomeAuthEmail','welcomeAuthPassword',$('welcomeLoginBtn'));
 $('welcomeRegisterBtn').onclick=()=>performEmailRegister('welcomeAuthEmail','welcomeAuthPassword',$('welcomeRegisterBtn'));
 $('welcomeEmailToggleBtn').onclick=()=>{
  const fields=$('welcomeEmailFields'),opening=fields.classList.contains('hidden');
  fields.classList.toggle('hidden',!opening);$('welcomeEmailToggleBtn').textContent=opening?'Ocultar acesso por e-mail':'Entrar com e-mail';
 };
 $('logoutBtn').onclick=async()=>{try{await firebaseAuth.signOut();toast("Você saiu da conta.")}catch(e){toast(authErrorMessage(e))}};
 $('syncNowBtn').onclick=()=>{if(!currentUser){toast('Entre na sua conta primeiro.');return}syncUserData(currentUser)};
}

function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2400)}
function fmtTime(sec){sec=Math.max(0,Math.floor(sec));return [Math.floor(sec/3600),Math.floor(sec%3600/60),sec%60].map(x=>String(x).padStart(2,'0')).join(':')}
function durationText(min){if(min<60)return `${min} min`;return `${Math.floor(min/60)}h${min%60?` ${min%60}min`:''}`}
function dateKey(d){return new Date(d).toISOString().slice(0,10)}
function sameMonth(a,b){return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()}
function currentBlock(){return state.blocks[state.position]||null}
function navigate(name){document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${name}`));document.querySelectorAll('.nav-item').forEach(v=>v.classList.toggle('active',v.dataset.nav===name));if(name==='stats')renderStats();if(name==='history')renderHistory();if(name==='cycle')renderCycle()}
document.querySelectorAll('[data-nav]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.nav)));
function renderGoals(){
 const today=new Date(),todayKey=dateKey(today);
 const day=state.sessions.filter(s=>dateKey(s.date)===todayKey);
 const daySeconds=day.reduce((a,s)=>a+(Number(s.seconds)||0),0);
 const dayQuestions=day.reduce((a,s)=>a+(Number(s.questions)||0),0);
 const start=new Date(today);start.setDate(today.getDate()-((today.getDay()+6)%7));start.setHours(0,0,0,0);
 const weekSeconds=state.sessions.filter(s=>new Date(s.date)>=start).reduce((a,s)=>a+(Number(s.seconds)||0),0);
 const g=state.goals||{dailyMinutes:90,weeklyMinutes:540,dailyQuestions:30};
 const vals=[{text:'dailyGoalText',bar:'dailyGoalBar',v:daySeconds/60,target:g.dailyMinutes,suffix:' min'},{text:'weeklyGoalText',bar:'weeklyGoalBar',v:weekSeconds/60,target:g.weeklyMinutes,suffix:' min'},{text:'dailyQuestionsText',bar:'dailyQuestionsBar',v:dayQuestions,target:g.dailyQuestions,suffix:''}];
 vals.forEach(x=>{const el=$(x.text),bar=$(x.bar);if(!el||!bar)return;el.textContent=Math.floor(x.v)+' / '+x.target+x.suffix;bar.style.width=Math.min(100,x.v/Math.max(1,x.target)*100)+'%';});
 $('goalDailyMinutes').value=g.dailyMinutes;$('goalWeeklyMinutes').value=g.weeklyMinutes;$('goalDailyQuestions').value=g.dailyQuestions;
}
function renderHome(){
 const b=currentBlock();
 $('nextSubject').textContent=b?.name||'Adicione uma matéria';
 $('nextDuration').textContent=b?`${safeNumber(b.duration,1,60,60)} min planejados`:'—';
 $('cyclePosition').textContent=state.blocks.length?`Bloco ${state.position+1}`:'Ciclo vazio';
 $('cycleCount').textContent=`de ${state.blocks.length} blocos`;
 $('nextDot').style.background=safeColor(b?.color);
 $('startBtn').disabled=!b;
 $('startBtn').textContent=state.activeTimer?(state.activeTimer.startedAt?'Ⅱ Pausar':'▶ Retomar'):'▶ Iniciar estudo';
 $('finishBtn').classList.toggle('hidden',!state.activeTimer);
 $('skipBtn').disabled=!state.blocks.length||!!state.activeTimer;