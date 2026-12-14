'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('./contract.cjs'),I=require('./csv-import.cjs'),U=require('./ui-state.cjs');
const {CSVManager}=require('../../src/js/services/csv-manager.js');
const rows=CSVManager.rows.bind(CSVManager);
const id=n=>n.toString(16).padStart(32,'0');
function factory(){let n=0;return ()=>id(++n);}
function text(...r){return I.template()+r.map(a=>a.join(',')).join('\r\n')+'\r\n';}
const a=['LOCAL-A','F','30','3','28','3','14','1350','39','27'];
const b=['LOCAL-B','M','29','0','','','','1300','',''];
const c=['LOCAL-A','F','32','3','28','3','28','1700','42','29'];
function run(t,options={}){return I.importLocal(t,{mode:'growth',rows,tokenFactory:factory(),...options});}
test('local import groups interleaved series, exact ages and no labels in request',()=>{const r=run(text(a,b,c));assert.equal(r.request.infants.length,2);assert.equal(r.request.infants[0].observations.length,2);assert.equal(r.request.infants[0].observations[0].ageDays,213);assert.equal(r.localLinks[0].label,'LOCAL-A');assert.equal(JSON.stringify(r.request).includes('LOCAL-A'),false);});
test('existing CSV lexer handles quoted grouping label without sending it',()=>{let r=run(text(['"=SUM(1,2)"',...a.slice(1)]));assert.equal(r.localLinks[0].label,'=SUM(1,2)');assert.equal(JSON.stringify(r.request).includes('SUM'),false);});
test('local import strict header, field count and size',()=>{assert.throws(()=>run('wrong\n1'),/csvHeader/);assert.throws(()=>run(text(a.slice(0,4))),/csvRow/);assert.throws(()=>run(text(a),{maxBytes:3}),/csvSize/);});
test('local import rejects inconsistent sex and missing paired birth age',()=>{assert.throws(()=>run(text(a,['LOCAL-A','M',...c.slice(2)])),/csvSeriesMismatch/);let x=[...a];x[5]='';assert.throws(()=>run(text(x)),/csvBirthAge/);});
test('local import rejects unsorted longitudinal data and duplicate IDs',()=>{assert.throws(()=>run(text(c,a)),/seriesOrder/);assert.throws(()=>run(text(a,b),{tokenFactory:()=>id(1)}),/duplicate/);});
test('local import only accepts explicit canonical numeric strings',()=>{let x=[...a];x[7]='=1+2';assert.throws(()=>run(text(x)),/decimal/);x=[...a];x[2]='30.5';assert.throws(()=>run(text(x)),/csvAge/);});
test('exact percent range rejects positive fractional excess and tiny negative',()=>{assert.throws(()=>C.decimal('100.00000000000000000001',{percent:true}),/decimalRange/);assert.throws(()=>C.decimal('-0.00000000000000000001',{percent:true}),/decimalRange/);assert.equal(C.decimal('100.000',{percent:true}),'100.000');});
test('PMA and chronological age enforce consistent inferred birth age without fabricating field',()=>{let r=run(text(a)).request;delete r.infants[0].birthGestationalDays;assert.equal(Object.hasOwn(C.normalize(r).infants[0],'birthGestationalDays'),false);r.infants[0].observations[0].chronologicalDays=100;assert.throws(()=>C.normalize(r),/age/);});
test('public view state is disabled',()=>{let s=U.createState();assert.equal(s.snapshot().phase,'disabled');assert.throws(()=>s.begin(id(1),{explicit:true}),/fentonDisabled/);});
test('simulation view requires explicit action and ignores stale response',()=>{let s=U.createState({testOnly:true});assert.throws(()=>s.begin(id(1)),/explicitConfirmationRequired/);s.begin(id(1),{explicit:true});assert.equal(s.settle(id(2),'failed'),false);assert.throws(()=>s.settle(id(1),'complete',{requestId:id(1),provenance:{source:'official'}}),/simulationOnly/);assert.equal(s.settle(id(1),'complete',{requestId:id(1),provenance:{source:'simulated'}}),true);s.begin(id(2),{explicit:true});assert.equal(s.settle(id(1),'failed'),false);});
test('uncertain submission cannot be retried automatically',()=>{let s=U.createState({testOnly:true});s.begin(id(1),{explicit:true});s.settle(id(1),'uncertain');assert.throws(()=>s.begin(id(2),{explicit:true}),/requestInProgress/);});
