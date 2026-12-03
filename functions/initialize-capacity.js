// Executar uma única vez, antes de habilitar o gatilho beforeUserCreated.
// Requer credenciais administrativas fora do repositório:
// GOOGLE_APPLICATION_CREDENTIALS=/caminho/seguro/service-account.json node initialize-capacity.js
const admin=require("firebase-admin");
admin.initializeApp({projectId:"meu-ciclo-efe3b"});
const db=admin.firestore();
async function main(){
  const auth=admin.auth();
  let pageToken, users=[];
  do {
    const page=await auth.listUsers(1000,pageToken);
    users.push(...page.users);
    pageToken=page.pageToken;
  } while(pageToken);
  const capRef=db.doc("system/accountCapacity");
  const existing=await capRef.get();
  if(existing.exists && existing.data().initialized===true) {
    throw new Error("A capacidade já foi inicializada. Não sobrescrevendo.");
  }
  const batchLimit=400;
  for(let i=0;i<users.length;i+=batchLimit){
    const batch=db.batch();
    for(const user of users.slice(i,i+batchLimit)){
      batch.set(db.doc("system/accountCapacity/members/"+user.uid),{
        uid:user.uid,createdAt:Date.now(),imported:true
      });
    }
    await batch.commit();
  }
  await capRef.set({
    initialized:true,count:users.length,limit:100,
    importedAt:admin.firestore.FieldValue.serverTimestamp(),
    updatedAt:admin.firestore.FieldValue.serverTimestamp()
  });
  console.log("Inicialização concluída. Contas atuais:",users.length,"Limite:",100);
  if(users.length>100) console.warn("ATENÇÃO: já existem mais de 100 contas. Novos cadastros ficarão bloqueados até a contagem cair abaixo de 100.");
}
main().catch(e=>{console.error(e);process.exitCode=1});
