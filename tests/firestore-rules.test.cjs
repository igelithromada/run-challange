const { test } = require('node:test');
const fs = require('node:fs');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { collection, collectionGroup, doc, getDoc, getDocs, onSnapshot, query, setDoc, updateDoc, deleteDoc, where } = require('firebase/firestore');

test('Firestore: authenticated team/challenge reads and server-only membership writes', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-run-challenge', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } });
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await setDoc(doc(db, 'users/u'), { nickname: 'Uživatel' });
      await setDoc(doc(db, 'users/mod'), { role:'admin' });
      await setDoc(doc(db, 'runs/protected'), { uid:'u',km:5 });
      await setDoc(doc(db, 'teams/t'), { name: 'Tým', memberIds: ['u'] });
      await setDoc(doc(db, 'challenges/c'), { name: 'Výzva' });
      await setDoc(doc(db, 'challenges/c/participants/u'), { userId: 'u', active: true });
    });
    const db = env.authenticatedContext('u').firestore();
    await assertSucceeds(getDocs(collection(db, 'teams')));
    await assertSucceeds(getDoc(doc(db, 'teams/t')));
    await assertSucceeds(getDocs(collection(db, 'challenges')));
    await assertSucceeds(getDocs(collection(db, 'challenges/c/participants')));
    await assertSucceeds(getDoc(doc(db, 'challenges/c/participants/u')));
    await assertFails(getDocs(query(collectionGroup(db, 'participants'), where('userId', '==', 'u'))));
    await assertFails(updateDoc(doc(db, 'teams/t'), { memberIds: ['u', 'intruder'] }));
    await assertFails(updateDoc(doc(db, 'users/u'), { teamIdsByType: { běh: 't' } }));
    await assertFails(setDoc(doc(db, 'challenges/new'), { name: 'Forbidden' }));
    await assertFails(updateDoc(doc(db, 'challenges/c/participants/u'), { result: 999 }));
    await assertFails(setDoc(doc(env.authenticatedContext('new').firestore(), 'users/new'), { role: 'admin' }));
    const outsider=env.authenticatedContext('new').firestore();
    await assertFails(getDocs(collection(outsider,'runs')));
    await assertFails(getDocs(collection(outsider,'publicProfiles')));
    await assertFails(setDoc(doc(outsider,'users/new'),{nickname:'Bez registrace'}));
    await assertFails(setDoc(doc(outsider,'users/new/legal/registration'),{termsAccepted:true,privacyAcknowledged:true}));
    await env.withSecurityRulesDisabled(async context=>{
      await setDoc(doc(context.firestore(),'users/new/legal/registration'),{termsAccepted:true,privacyAcknowledged:true});
    });
    await assertSucceeds(setDoc(doc(outsider,'users/new'),{nickname:'Nový'}));
    await assertSucceeds(getDocs(collection(outsider,'teams')));
    await assertFails(updateDoc(doc(outsider,'users/new'),{role:'admin'}));
    const mod=env.authenticatedContext('mod').firestore();
    await assertSucceeds(getDoc(doc(mod,'runs/protected')));
    await assertFails(updateDoc(doc(mod,'runs/protected'),{km:999}));
    await assertFails(deleteDoc(doc(mod,'runs/protected')));
    await assertFails(deleteDoc(doc(mod,'users/u')));
    await assertFails(updateDoc(doc(db,'users/u'),{trainerNotifications:{lastSentKey:'fake'}}));
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'teams')));
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'challenges')));
  } finally { await env.cleanup(); }
});

test('only eligible members can subscribe to the chat revision', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-run-challenge', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } });
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await setDoc(doc(db, 'chatMeta/community'), { revision: 'test' });
      await setDoc(doc(db, 'chatMeta/changes'), { changes: [] });
      await setDoc(doc(db, 'users/reader'), { nickname: 'Čtenář' });
      await setDoc(doc(db, 'users/blocked'), { blocked: true });
      await setDoc(doc(db, 'users/deleting'), { deleting: true });
    });
    const reader = env.authenticatedContext('reader').firestore();
    await new Promise((resolve, reject) => {
      const unsubscribe = onSnapshot(doc(reader, 'chatMeta/community'), snapshot => {
        if (snapshot.metadata.fromCache) return;
        unsubscribe();
        if (snapshot.data()?.revision === 'test') resolve();
        else reject(new Error('Missing chat revision'));
      }, reject);
    });
    await assertFails(getDocs(collection(reader, 'chatMeta')));
    await assertFails(getDoc(doc(reader, 'chatMeta/changes')));
    await assertFails(setDoc(doc(reader, 'chatMeta/community'), { revision: 'invalid' }));
    await assertFails(getDoc(doc(reader, 'communityChat/test')));
    for (const uid of ['blocked','deleting']) {
      const db = env.authenticatedContext(uid).firestore();
      await assertFails(getDocs(collection(db,'runs')));
      await assertSucceeds(getDoc(doc(db,'users',uid)));
    }
    for (const uid of ['blocked', 'deleting', 'missing']) {
      await assertFails(getDoc(doc(env.authenticatedContext(uid).firestore(), 'chatMeta/community')));
    }
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'chatMeta/community')));
  } finally {
    await env.cleanup();
  }
});

test('gallery pagination can detect legacy records without a timestamp', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const { getCountFromServer, limit, orderBy, startAfter, Timestamp } = require('firebase/firestore');
  const env = await initializeTestEnvironment({ projectId: 'demo-run-challenge', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } });
  const uid = 'gallery-test';
  const paths = ['gallery-new', 'gallery-old', 'gallery-undated'];
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      await setDoc(doc(db,'users',uid),{nickname:'Galerie'});
      await Promise.all([
        setDoc(doc(db, 'runs', paths[0]), { uid, timestamp: Timestamp.fromMillis(2) }),
        setDoc(doc(db, 'runs', paths[1]), { uid, timestamp: Timestamp.fromMillis(1) }),
        setDoc(doc(db, 'runs', paths[2]), { uid }),
      ]);
    });
    const db = env.authenticatedContext(uid).firestore();
    const own = query(collection(db, 'runs'), where('uid', '==', uid));
    const dated = query(own, orderBy('timestamp', 'desc'));
    const first = await getDocs(query(dated, limit(1)));
    const next = await getDocs(query(dated, startAfter(first.docs[0]), limit(1)));
    if (first.docs[0]?.id !== paths[0] || next.docs[0]?.id !== paths[1]) throw new Error('Unexpected gallery page order');
    const [total, ordered] = await Promise.all([getCountFromServer(own), getCountFromServer(dated)]);
    if (total.data().count !== 3 || ordered.data().count !== 2) throw new Error('Unexpected dated/undated counts');
  } finally {
    await env.cleanup();
  }
});

test('fresh reaction revisions are only readable by their recipient and server-writable', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-run-challenge', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') } });
  try {
    await env.withSecurityRulesDisabled(async context => {
      const db=context.firestore();
      await setDoc(doc(db,'users/owner'),{nickname:'Vlastník'});
      await setDoc(doc(db,'users/other'),{nickname:'Jiný'});
      await setDoc(doc(db, 'notificationSignals/owner'), { revision: 'signal' });
    });
    const owner = env.authenticatedContext('owner').firestore();
    const other = env.authenticatedContext('other').firestore();
    await assertSucceeds(getDoc(doc(owner, 'notificationSignals/owner')));
    await assertFails(getDoc(doc(other, 'notificationSignals/owner')));
    await assertFails(getDocs(collection(owner, 'notificationSignals')));
    await assertFails(setDoc(doc(owner, 'notificationSignals/owner'), { revision: 'invalid' }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'notificationSignals/owner')));
  } finally {
    await env.cleanup();
  }
});
