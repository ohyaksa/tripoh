// Execute only against the local Firestore Emulator. No production credentials.
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,getDocs,collection,setDoc,updateDoc,deleteDoc} from 'firebase/firestore';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
const env=await initializeTestEnvironment({projectId:'demo-tripoh-lite',firestore:{rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});
const google=email=>({email,email_verified:true,firebase:{sign_in_provider:'google.com'}});
const master=env.authenticatedContext('master-uid',google('master@example.com')).firestore();
const member=env.authenticatedContext('member-uid',google('member@example.com')).firestore();
const outsider=env.authenticatedContext('outside-uid',google('outside@example.com')).firestore();
const wrongUid=env.authenticatedContext('wrong-uid',google('member@example.com')).firestore();
const noGoogle=env.authenticatedContext('member-uid',{...google('member@example.com'),firebase:{sign_in_provider:'password'}}).firestore();
const guest=env.unauthenticatedContext().firestore();
const groupA='a'.repeat(48),groupB='b'.repeat(48),token='c'.repeat(48);
const memberData={email:'member@example.com',name:'회원',memberId:'d'.repeat(48),groupId:groupA,active:true,uid:null};
const share={schema:1,active:true,trip:{name:'여행',region:'지역',start:'2027-01-01',end:'2027-01-02'},schedules:[],expenses:[],notices:[],stats:{budget:0,actual:0,pureBudget:0,pureActual:0}};
try{
 await env.withSecurityRulesDisabled(async ctx=>{const f=ctx.firestore();await setDoc(doc(f,'system','master'),{uid:'master-uid'});await setDoc(doc(f,'groups',groupA),{name:'A'});await setDoc(doc(f,'groups',groupB),{name:'B'});await setDoc(doc(f,'trips','private'),{secret:'private'});});
 await test('마스터 전용 사전등록, 본인 UID 연결, 권한 상승 및 그룹 격리',async()=>{
  await assertFails(setDoc(doc(outsider,'members','outside@example.com'),{...memberData,email:'outside@example.com'}));
  await assertSucceeds(setDoc(doc(master,'members',memberData.email),memberData));
  await assertFails(getDocs(collection(member,'members')));
  await assertFails(updateDoc(doc(member,'members',memberData.email),{uid:'member-uid',groupId:groupB}));
  await assertSucceeds(updateDoc(doc(member,'members',memberData.email),{uid:'member-uid'}));
  await assertSucceeds(getDoc(doc(member,'groups',groupA)));
  await assertFails(getDoc(doc(member,'groups',groupB)));
  await assertFails(getDoc(doc(wrongUid,'groups',groupA)));
  await assertFails(getDoc(doc(noGoogle,'groups',groupA)));
  await assertFails(getDoc(doc(outsider,'groups',groupA)));
  await assertFails(updateDoc(doc(member,'system','master'),{uid:'member-uid'}));
  await assertSucceeds(updateDoc(doc(master,'members',memberData.email),{active:false}));
  await assertFails(getDoc(doc(member,'groups',groupA)));
  await assertSucceeds(updateDoc(doc(master,'members',memberData.email),{active:true}));
  await assertSucceeds(getDoc(doc(member,'groups',groupA)));
 });
 await test('공유 단건 get만 허용, 목록/쓰기/원본 접근 차단, 폐기',async()=>{
  await assertSucceeds(setDoc(doc(master,'sharedTrips',token),share));
  await assertSucceeds(getDoc(doc(guest,'sharedTrips',token)));
  await assertFails(getDocs(collection(guest,'sharedTrips')));
  await assertFails(getDoc(doc(guest,'trips','private')));
  await assertFails(updateDoc(doc(guest,'sharedTrips',token),{active:false}));
  await assertFails(deleteDoc(doc(member,'sharedTrips',token)));
  await assertSucceeds(deleteDoc(doc(master,'sharedTrips',token)));
  await assertFails(getDoc(doc(guest,'sharedTrips',token)));
 });
}finally{await env.cleanup();}
