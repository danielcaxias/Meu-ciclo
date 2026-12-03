const fs = require('node:fs');
const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, Timestamp } = require('firebase/firestore');
let env;
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-meu-ciclo', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } }); });
after(async () => { await env.cleanup(); });
function validDocument() {
 return { state: { blocks: [], sessions: [], deletedSessionIds: [], deletedBlockIds: [], blocksOrderUpdatedAt: 0, goalsUpdatedAt: 0, position: 0, activeTimer: null, theme: 'dark', appName: 'Meu Ciclo', goals: { dailyMinutes: 90, weeklyMinutes: 540, dailyQuestions: 30 } }, updatedAt: Timestamp.now() };
}
const ownPath = uid => doc(env.authenticatedContext(uid).firestore(), 'users', uid, 'data', 'main');
test('owner can read/write valid own document', async () => { const ref=ownPath('alice'); await assertSucceeds(setDoc(ref,validDocument())); await assertSucceeds(getDoc(ref)); });
test('user cannot read/write another UID document', async () => { const db=env.authenticatedContext('alice').firestore(); const ref=doc(db,'users','bob','data','main'); await assertFails(getDoc(ref)); await assertFails(setDoc(ref,validDocument())); });
test('unauthenticated user cannot read/write', async () => { const ref=doc(env.unauthenticatedContext().firestore(),'users','alice','data','main'); await assertFails(getDoc(ref)); await assertFails(setDoc(ref,validDocument())); });
test('rejects unknown fields', async () => { const ref=ownPath('alice'); const root=validDocument(); root.admin=true; await assertFails(setDoc(ref,root)); const state=validDocument(); state.state.injected=true; await assertFails(setDoc(ref,state)); });
test('rejects arrays above configured limits', async () => { const ref=ownPath('alice'); const sessions=validDocument(); sessions.state.sessions=Array(5001).fill({}); await assertFails(setDoc(ref,sessions)); const blocks=validDocument(); blocks.state.blocks=Array(501).fill({}); await assertFails(setDoc(ref,blocks)); });
test('denies paths outside the allowed document', async () => { const db=env.authenticatedContext('alice').firestore(); await assertFails(getDoc(doc(db,'users','alice','data','other'))); await assertFails(setDoc(doc(db,'misc','document'),{value:1})); });
