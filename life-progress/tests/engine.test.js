// Ejecutar con: node --test tests/
// Carga el script real de index.html (y sync.js) en un contexto aislado con un DOM mínimo simulado.
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),{test}=require('node:test'),{webcrypto}=require('crypto');
const ROOT=__dirname+'/..',src=fs.readFileSync(ROOT+'/index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1],syncSrc=fs.readFileSync(ROOT+'/sync.js','utf8');

function app(extra={}){
 const els={},ls={},el=()=>({innerHTML:'',value:'',append(){},remove(){}});
 const ctx={console,Date,Math,JSON,Intl,Object,Array,Set,Promise,Number,String,Error,isNaN,setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},scrollTo(){},addEventListener(){},
  localStorage:{getItem:k=>ls[k]??null,setItem:(k,v)=>{ls[k]=String(v)}},
  document:{querySelector:s=>els[s]||(els[s]=el()),getElementById:id=>id==='sycode'?{value:ctx.__code||''}:null,addEventListener(){},createElement:el,hidden:false},
  navigator:{onLine:true},location:{hash:'',origin:'http://x',pathname:'/'},crypto:webcrypto,TextEncoder,...extra};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);
 const ev=c=>vm.runInContext(c,ctx),J=c=>JSON.parse(ev('JSON.stringify('+c+')'));
 return{ctx,els,ev,J};
}
const REL=(g,pts,o={})=>({g,pts,mode:'prop',step:30,partial:false,cap:0,at:0,bonus:0,pen:0,penp:false,...o});
const HAB=(id,o={})=>({id,name:id,type:'time',unit:'min',target:60,inc:15,mand:true,st:'active',rels:[REL('g5',10)],...o});
function clean(a,habits){a.ev(`S.habits=${JSON.stringify(habits)};S.logs={};S.rest={};S.metas=[];S.notes=[]`);}
const D=(a,n)=>a.ev(`addD(today(),${n})`);

test('fórmula de niveles: requisitos, acumulado, varios niveles y mínimo cero',()=>{
 const a=app();
 assert.deepEqual([1,2,3,4].map(n=>a.ev(`lvNeed(${n})`)),[100,283,520,800]);
 assert.deepEqual(a.J('lvl(99)'),{l:1,into:99,need:100});
 assert.deepEqual(a.J('lvl(100)'),{l:2,into:0,need:283});
 assert.deepEqual(a.J('lvl(100+283+520+20)'),{l:4,into:20,need:800});
 assert.equal(a.ev('lvl(-50).l'),1);
 a.ev('S.cfg.base=200;S.cfg.exp=1');assert.equal(a.ev('lvNeed(3)'),600);   // parámetros configurables
});

test('puntuación: fija, proporcional (completa y parcial), limitada, bonificación, mal hábito, binario y abstención',()=>{
 const a=app(),x=(h,r,v,tg=60)=>a.ev(`xpRel(${JSON.stringify(h)},${JSON.stringify(r)},${v},${tg})`),T={type:'time'};
 assert.equal(x(T,REL('g1',10,{mode:'fixed'}),60),10);assert.equal(x(T,REL('g1',10,{mode:'fixed'}),30),0);
 assert.equal(x(T,REL('g1',10),90),30);assert.equal(x(T,REL('g1',10),89),20);assert.equal(x(T,REL('g1',10,{partial:true}),45),15);
 assert.equal(x(T,REL('g1',10,{mode:'cap',cap:40}),300),40);
 assert.equal(x(T,REL('g1',10,{mode:'bonus',at:120,bonus:20}),120),60);assert.equal(x(T,REL('g1',10,{mode:'bonus',at:120,bonus:20}),119),30);
 assert.equal(x({type:'bad'},REL('g1',-5,{step:1}),3),-15);assert.equal(x({type:'bad'},REL('g1',-5,{mode:'fixed'}),2),-5);
 assert.equal(x({type:'bin'},REL('g1',3,{mode:'fixed'}),1),3);assert.equal(x({type:'abst'},REL('g1',5,{mode:'fixed'}),-1),0);
});

test('integridad: la XP surge de los registros (sin duplicar al repetir, editar o borrar) y los niveles bajan',()=>{
 const a=app();clean(a,[HAB('h1')]);const d=D(a,-1);
 a.ev(`S.habits[0].start=addD(today(),-1);S.logs['${d}']={h1:60}`);
 assert.equal(a.ev('compute().tot.g5'),20);assert.equal(a.ev('compute().tot.g5'),20);   // recalcular no suma de nuevo
 a.ev(`S.logs['${d}'].h1=90`);assert.equal(a.ev('compute().tot.g5'),30);                 // editar recalcula
 a.ev(`S.logs['${d}'].h1=360`);assert.equal(a.ev('lvl(compute().tot.g5).l'),2);          // 120 XP → nivel 2
 a.ev(`delete S.logs['${d}'].h1`);assert.equal(a.ev('lvl(compute().tot.g5||0).l'),1);    // borrar revierte y baja el nivel
});

test('penalizaciones: una por período, no hoy, no en descanso ni en pausa, proporcionales, opcionales solo si se configuran',()=>{
 const a=app(),pen=(o={})=>HAB('h1',{start:D(a,-3),rels:[REL('g5',10,{pen:10})],...o});
 clean(a,[pen()]);assert.equal(a.ev('compute().tot.g5'),-30);                       // 3 días cerrados, hoy no
 assert.equal(a.ev('compute().tot.g5'),-30);                                         // recalcular no vuelve a penalizar
 a.ev(`S.logs['${D(a,-2)}']={h1:60}`);assert.equal(a.ev('compute().tot.g5'),0);      // +20 de XP −20 de penalizaciones
 clean(a,[pen()]);a.ev(`S.rest={'${D(a,-1)}':1}`);assert.equal(a.ev('compute().tot.g5'),-20);   // día de descanso
 clean(a,[pen({pz:[{a:D(a,-2),to:null}]})]);assert.equal(a.ev('compute().tot.g5'),-10);          // pausado desde hace 2 días
 clean(a,[pen({mand:false,rels:[REL('g5',10)]})]);assert.equal(a.ev('compute().tot.g5')||0,0);  // opcional sin penalización configurada
 clean(a,[pen({type:'qty',target:10,rels:[REL('g5',0,{pen:10,penp:true,mode:'fixed'})]})]);
 a.ev(`S.logs['${D(a,-1)}']={h1:4}`);assert.equal(a.ev(`compute().ls['${D(a,-1)}'].g5`),-6);  // 40 % hecho → penaliza 60 %
});

test('rachas: se adaptan a la frecuencia y los descansos no las cortan',()=>{
 const a=app(),h=(o={})=>HAB('h1',{type:'bin',target:1,start:D(a,-6),rels:[REL('g6',1,{mode:'fixed'})],...o}),L=n=>`'${D(a,n)}':{h1:1}`;
 clean(a,[h()]);a.ev(`S.logs={${L(-4)},${L(-3)},${L(-2)},${L(-1)}}`);
 assert.deepEqual(a.J('compute().sk.h1').cur,4);                                      // hoy abierto: no corta
 a.ev(`S.logs['${D(a,0)}']={h1:1}`);assert.deepEqual(a.J('(k=>[k.cur,k.best])(compute().sk.h1)'),[5,5]);
 a.ev(`delete S.logs['${D(a,-3)}']`);assert.equal(a.ev('compute().sk.h1.cur'),3);       // un día perdido corta
 a.ev(`S.rest={'${D(a,-3)}':1}`);assert.equal(a.ev('compute().sk.h1.cur'),4);          // el día de descanso se salta sin cortar
 clean(a,[h({freq:{t:'weekly',n:1},start:D(a,-30)})]);                                  // semanal: cuenta semanas
 const e=a.ev('periods(S.habits[0])[0].e');a.ev(`S.logs={'${a.ev(`addD('${e}',-3)`)}':{h1:1}}`);
 assert.equal(a.ev('periods(S.habits[0])[0].ok'),true);
});

test('versionado de reglas: el pasado conserva sus puntos y el cambio rige desde hoy',()=>{
 const a=app(),old=[REL('g5',20)],d=D(a,-1),t=D(a,0);
 clean(a,[HAB('h1',{start:D(a,-5),rels:[REL('g5',10)],vers:[{to:t,target:60,rels:old}]})]);
 a.ev(`S.logs={'${d}':{h1:60},'${t}':{h1:60}}`);
 assert.equal(a.ev(`compute().by['${d}'].g5`),40);assert.equal(a.ev(`compute().by['${t}'].g5`),20);
});

test('frecuencias y metas automáticas',()=>{
 const a=app(),mon=a.ev('mon(today())');
 clean(a,[HAB('h1',{start:'2020-01-01',freq:{t:'days',days:[0]}})]);
 assert.equal(a.ev(`due(S.habits[0],'${mon}')`),true);assert.equal(a.ev(`due(S.habits[0],addD('${mon}',1))`),false);
 const s=D(a,-6);clean(a,[HAB('h1',{start:s,freq:{t:'every',every:3}})]);
 assert.deepEqual([0,1,3].map(n=>a.ev(`due(S.habits[0],addD('${s}',${n}))`)),[true,false,true]);
 clean(a,[HAB('h1',{start:s})]);a.ev(`S.logs={'${D(a,-1)}':{h1:90}};D=compute()`);
 assert.equal(a.ev(`mval({track:'time',hs:['h1'],start:'${s}',end:''})`),1.5);         // 90 min = 1,5 h
 assert.equal(a.ev(`mval({track:'xp',g:'g5',start:'${s}',end:''})`),30);
});

test('exportación CSV, validación e importación sin duplicados',()=>{
 const a=app();
 assert.equal(a.ev(`cs([['a','b,c'],['"x"',1]])`),'\uFEFFa,"b,c"\n"""x""",1');
 assert.equal(a.ev('!!okS({})'),false);assert.equal(a.ev('!!okS(S)'),true);
 const backup=a.ev('JSON.stringify(S)'),n=a.ev('S.habits.length');
 a.ev("imode='c'");a.ev("$('#bk')");a.els['#bk'].value=backup;a.ev('A.imp()');a.ev('A.imp()');
 assert.equal(a.ev('S.habits.length'),n);                                              // combinar dos veces no duplica
 a.ev("imode='r'");a.els['#bk'].value='{"x":1}';a.ev('A.imp()');assert.equal(a.ev('S.habits.length'),n);   // inválido no modifica
 assert.ok(a.ev("exp('logs')[1]").startsWith('\uFEFFfecha,habito'));
});

test('todas las vistas se renderizan con datos reales',()=>{
 const a=app();a.ev(`S.habits.forEach(h=>h.start=addD(today(),-20));for(let i=1;i<15;i++)S.logs[addD(today(),-i)]={[S.habits[0].id]:90,[S.habits[5].id]:1}`);
 for(const v of ['home','today','cal','metas','stats','rec','rep','diary','rem','habits','goals','set'])
  {a.ev(`V='${v}';render()`);assert.ok(a.els['main'].innerHTML.length>80,v);}
 for(const c of ['d','w','y','m']){a.ev(`cv='${c}';V='cal';render()`);assert.ok(a.els['main'].innerHTML.length>80,c);}
 for(const p of ['w','m','30','90','365','all','x']){a.ev(`sf.p='${p}';V='stats';render()`);assert.ok(a.els['main'].innerHTML.includes('Estadísticas'),p);}
});

// ---- Sincronización entre dispositivos contra un servidor simulado (mismas reglas que schema.sql) ----
function server(){
 const rec=new Map();
 const client=()=>({auth:{getSession:async()=>({data:{session:{}}}),signInAnonymously:async()=>({})},
  rpc:async(n,p)=>{
   if(n==='push_records'){for(const r of p.rows){const c=rec.get(r.key);if(!c||c.ts<r.ts)rec.set(r.key,{...r})}return{}}   // gana el ts mayor
   return{data:{create_profile:'p1',redeem_link_code:'p1',create_link_code:'CODE123456'}[n]};},
  from:()=>{let f=0;const b={select:()=>b,gt:(_,v)=>(f=v,b),order:()=>b,limit:async n=>({data:[...rec.values()].filter(r=>r.ts>f).sort((x,y)=>x.ts-y.ts).slice(0,n).map(r=>JSON.parse(JSON.stringify(r)))})};return b}});
 return{rec,client};
}
const tick=async()=>{for(let i=0;i<40;i++)await new Promise(r=>setImmediate(r))};
async function device(srv){const a=app({supabase:{createClient:()=>srv.client()}});a.ctx.LP_CFG={url:'x',key:'y'};vm.runInContext(syncSrc,a.ctx);return a}
const state=a=>a.J('({g:S.goals.map(x=>x.id),h:S.habits.map(x=>x.id),l:S.logs,m:(S.metas||[]).map(x=>x.id)})');

test('sincronización: convergen, no se pisan ediciones distintas, última escritura gana, borrados y sin conexión',async()=>{
 const srv=server(),A=await device(srv),B=await device(srv);
 A.ev("A.syc()");await tick();
 const ha=A.ev('S.habits[0].id'),hb=A.ev('S.habits[1].id'),d='2026-01-05';
 A.ev(`S.logs['${d}']={'${ha}':30};store.save(S)`);A.ev('A.sys()');await tick();
 B.ctx.__code='CODE123456';B.ev('A.syl()');await tick();
 assert.deepEqual(state(B),state(A));                                                  // B adopta el perfil y converge
 // ediciones concurrentes de registros distintos del mismo día: ambas sobreviven
 A.ev(`S.logs['${d}']['${ha}']=45;store.save(S)`);B.ev(`S.logs['${d}']['${hb}']=7;store.save(S)`);
 A.ev('A.sys()');await tick();B.ev('A.sys()');await tick();A.ev('A.sys()');await tick();
 assert.deepEqual(state(A).l[d],{[ha]:45,[hb]:7});assert.deepEqual(state(B),state(A));
 // mismo registro: gana la escritura más reciente
 A.ev(`S.logs['${d}']['${ha}']=50;store.save(S)`);A.ev('A.sys()');await tick();
 B.ev(`S.logs['${d}']['${ha}']=60;store.save(S)`);B.ev('A.sys()');await tick();A.ev('A.sys()');await tick();
 assert.equal(state(A).l[d][ha],60);assert.equal(state(B).l[d][ha],60);
 // borrado propagado (lápida)
 B.ev(`S.habits=S.habits.filter(h=>h.id!=='${hb}');delete S.logs['${d}']['${hb}'];store.save(S)`);B.ev('A.sys()');await tick();A.ev('A.sys()');await tick();
 assert.ok(!state(A).h.includes(hb));assert.equal(state(A).l[d][hb],undefined);
 // sin conexión: queda en cola y se envía al volver
 A.ctx.navigator.onLine=false;A.ev(`S.logs['2026-01-06']={'${ha}':15};store.save(S)`);A.ev('A.sys()');await tick();
 assert.equal(state(B).l['2026-01-06'],undefined);
 A.ctx.navigator.onLine=true;A.ev('A.sys()');await tick();B.ev('A.sys()');await tick();
 assert.equal(state(B).l['2026-01-06'][ha],15);assert.deepEqual(state(B),state(A));
});
