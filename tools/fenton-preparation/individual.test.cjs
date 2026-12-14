'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('./individual.cjs'),F=require('./form-view.cjs');
const id=n=>n.toString(16).padStart(32,'0');
function tokenFactory(){let n=0;return ()=>id(++n);}
const birth={mode:'birthsize',sex:'F',ageMode:'birth',birthAge:{weeks:30,days:3},weight:'1.3500',weightUnit:'kg',length:'0.390',lengthUnit:'m',head:'27.00',headUnit:'cm'};
const elapsed={...birth,mode:'growth',ageMode:'elapsed',birthAge:{weeks:28,days:3},chronologicalDays:14};
const run=d=>I.individual(d,{tokenFactory:tokenFactory()});
test('exact metric unit scaling without numeric rounding',()=>{assert.equal(I.scale('1.3500',3),'1350.0');assert.equal(I.scale('0.390',2),'39.0');assert.equal(I.scale('0.0001',3),'0.1');assert.equal(I.scale('2',3),'2000');});
test('individual birthsize exact age and measures; distinct temporary IDs',()=>{let x=run(birth),i=x.infants[0],o=i.observations[0];assert.equal(o.ageDays,213);assert.equal(o.chronologicalDays,0);assert.equal(i.birthGestationalDays,213);assert.deepEqual(o.measures,{weightG:'1350.0',lengthCm:'39.0',headCm:'27.00'});assert.equal(new Set([x.requestId,i.infantId,o.observationId]).size,3);});
test('growth elapsed age adds exact days',()=>{let x=run(elapsed);assert.equal(x.infants[0].observations[0].ageDays,213);assert.equal(x.infants[0].birthGestationalDays,199);});
test('growth explicit PMA without fabricated birth or chronological age',()=>{let x={...birth,mode:'growth',ageMode:'pma',pma:{weeks:30,days:3}};delete x.birthAge;let i=run(x).infants[0];assert.equal(i.observations[0].ageDays,213);assert.equal(Object.hasOwn(i,'birthGestationalDays'),false);assert.equal(Object.hasOwn(i.observations[0],'chronologicalDays'),false);});
test('reject incompatible age mode, invalid unit, real identity, duplicate IDs',()=>{assert.throws(()=>run({...birth,pma:{weeks:30,days:3}}),/ageMode/);assert.throws(()=>run({...birth,weightUnit:'lb'}),/unit/);assert.throws(()=>run({...birth,name:'do not transmit'}),/unknownField/);assert.throws(()=>I.individual(birth,{tokenFactory:()=>id(1)}),/correlation/);});
test('empty measures omitted, all empty rejected',()=>{let d={...birth,head:'',length:''};assert.deepEqual(run(d).infants[0].observations[0].measures,{weightG:'1350.0'});assert.throws(()=>run({...d,weight:''}),/missingMeasures/);});
test('prototype uses existing card and form classes and hard disabled calculation',()=>{let html=F.render();assert.match(html,/class="card"/);assert.match(html,/clinical-entry-form individual-compact-form/);assert.match(html,/type="button" class="btn" disabled/);assert.doesNotMatch(html,/<form|<script|onclick|https?:/);});
test('birthsize mode exposes birth age only, no chronological or PMA field',()=>{let h=F.render({mode:'birthsize'});assert.match(h,/fenton-single-birthWeeks/);assert.doesNotMatch(h,/fenton-single-pmaWeeks|fenton-single-chronologicalDays/);});
test('batch RTL visual candidate and no CSV submission',()=>{let h=F.render({panel:'batch',lang:'ar',ageMode:'elapsed'});assert.match(h,/lang="ar" dir="rtl"/);assert.match(h,/fenton-batch-chronologicalDays/);assert.match(h,/csv-tools/);assert.doesNotMatch(h,/type="file"|<form/);});
