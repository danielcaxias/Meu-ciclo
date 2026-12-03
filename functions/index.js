const functions = require("firebase-functions/v1");
const v1 = functions;
const admin = require("firebase-admin");
const {validateAndMeasure,normalizeLegacyState,mergeCloudState} = require("./state");

admin.initializeApp();
const db=admin.firestore();
const ACCOUNT_LIMIT=100;
const CAPACITY_REF=db.doc("system/accountCapacity");
const MEMBERS=db.collection("system/accountCapacity/members");
const RESERVATIONS=db.collection("system/accountCapacity/reservations");
const DELETED=db.collection("system/accountCapacity/deleted");

exports.saveUserState = functions.runWith({enforceAppCheck:true}).region("us-central1").https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError("unauthenticated","Entre na sua conta para sincronizar.");
  const uid=context.auth.uid;
  let incoming;
  try { incoming=normalizeLegacyState(data && data.state); validateAndMeasure(incoming); }
  catch(e) { throw new functions.https.HttpsError("invalid-argument",e.message); }
  const ref=db.doc("users/"+uid+"/data/main");
  try {
    const result=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);
      const remote=snap.exists?normalizeLegacyState(snap.data()?.state||{}):{};
      const merged=snap.exists?(data?.preferRemote===true?remote:mergeCloudState(remote,incoming)):incoming;
      validateAndMeasure(merged);
      tx.set(ref,{state:merged,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
      return merged;
    });
    return {ok:true,state:result,sessionCount:result.sessions.length,blockCount:result.blocks.length};
  } catch(e) {
    if(e instanceof functions.https.HttpsError) throw e;
    if(/Histórico muito grande/.test(e.message||"")) throw new functions.https.HttpsError("resource-exhausted",e.message);
    console.error("saveUserState failed",e);
    throw new functions.https.HttpsError("internal","Não foi possível sincronizar. Os dados locais continuam preservados.");
  }
});

// Inicialização obrigatória: o administrador precisa importar a contagem real antes
// de conectar este bloqueio ao fluxo de criação do Firebase Authentication.
exports.beforeUserCreated = v1.auth.user().beforeCreate(async (user) => {
  const uid=user.uid, now=Date.now(), expiresAt=now+5*60*1000;
  await db.runTransaction(async tx=>{
    const cap=await tx.get(CAPACITY_REF);
    if(!cap.exists || cap.data().initialized!==true || !Number.isInteger(cap.data().count))
      throw new functions.https.HttpsError("unavailable","O limite de contas ainda não foi inicializado pelo administrador.");
    const memberRef=MEMBERS.doc(uid), reservationRef=RESERVATIONS.doc(uid);
    const member=await tx.get(memberRef), reservation=await tx.get(reservationRef);
    if(member.exists || reservation.exists) return;
    const q=db.collection("system/accountCapacity/reservations").where("expiresAt","<=",now);
    const expired=await tx.get(q);
    const expiredCount=expired.size;
    expired.docs.forEach(d=>tx.delete(d.ref));
    const count=Math.max(0,cap.data().count-expiredCount);
    if(count>=ACCOUNT_LIMIT) throw new functions.https.HttpsError("resource-exhausted","O aplicativo atingiu o limite de 100 contas. Uma vaga será liberada quando uma conta for excluída.");
    tx.create(reservationRef,{uid,createdAt:now,expiresAt});
    tx.update(CAPACITY_REF,{count:count+1,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
  });
});

// Confirma a reserva como conta permanente. A contagem não muda.
exports.confirmAccountReservation = v1.auth.user().onCreate(async user=>{
  await db.runTransaction(async tx=>{
    const [reservation,member,cap,deleted]=await Promise.all([
      tx.get(RESERVATIONS.doc(user.uid)),tx.get(MEMBERS.doc(user.uid)),tx.get(CAPACITY_REF),tx.get(DELETED.doc(user.uid))
    ]);
    // Evita que um onCreate atrasado ressuscite uma vaga já liberada pelo onDelete.
    if(deleted.exists || member.exists) return;
    if(reservation.exists) {
      tx.create(MEMBERS.doc(user.uid),{uid:user.uid,createdAt:reservation.data().createdAt});
      tx.delete(reservation.ref);
    } else {
      // Contas criadas diretamente pelo Admin SDK não passam pelo beforeCreate.
      // Mantém a contagem correta, embora a criação administrativa não seja bloqueável.
      tx.create(MEMBERS.doc(user.uid),{uid:user.uid,createdAt:Date.now(),createdByAdmin:true});
      if(cap.exists) tx.update(CAPACITY_REF,{count:(cap.data().count||0)+1,updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    }
  });
});

// Libera uma vaga somente após exclusão efetiva da conta no Authentication.
exports.releaseDeletedAccount = v1.auth.user().onDelete(async user=>{
  await db.runTransaction(async tx=>{
    const memberRef=MEMBERS.doc(user.uid), reservationRef=RESERVATIONS.doc(user.uid);
    const deletedRef=DELETED.doc(user.uid);
    const [member,reservation,cap,deleted]=await Promise.all([
      tx.get(memberRef),tx.get(reservationRef),tx.get(CAPACITY_REF),tx.get(deletedRef)
    ]);
    if(deleted.exists) return;
    if(member.exists) tx.delete(memberRef);
    if(reservation.exists) tx.delete(reservationRef);
    if((member.exists || reservation.exists) && cap.exists)
      tx.update(CAPACITY_REF,{count:Math.max(0,(cap.data().count||0)-1),updatedAt:admin.firestore.FieldValue.serverTimestamp()});
    tx.create(deletedRef,{uid:user.uid,deletedAt:Date.now()});
  });
});
