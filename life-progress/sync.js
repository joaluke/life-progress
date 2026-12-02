// Life Progress · sincronización con Supabase.
// Última escritura gana por registro (clave). Sin config.js la app sigue funcionando solo en local.
(()=>{
const C=window.LP_CFG||{},ok=!!(C.url&&C.key&&window.supabase),LK='lp_sync',ARR=['goals','habits','metas','notes','rem','sess'];
const M=Object.assign({profile:null,sig:{},ts:{},dirty:{},last:0,seq:0,name:'Dispositivo'},JSON.parse(localStorage.getItem(LK)||'{}'));
const U={msg:'',code:null,devs:null,rk:null,busy:false,pre:(location.hash.match(/^#link=([A-Za-z0-9]+)/)||[])[1]||''};
const sb=ok?supabase.createClient(C.url,C.key):null,os=store.save;
const pm=()=>localStorage.setItem(LK,JSON.stringify(M)),nx=()=>M.seq=Math.max(Date.now()*1000,M.seq+1);
const hash=s=>{let h=0;for(let i=0;i<s.length;i++)h=Math.imul(31,h)+s.charCodeAt(i)|0;return h};
const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const rkey=()=>Array.from(crypto.getRandomValues(new Uint8Array(15)),b=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b%32]).join('');

// El estado local se descompone en registros independientes para que dos dispositivos
// que editan cosas distintas no se pisen entre sí.
function dec(){const r={cfg:{cfg:S.cfg,xg:S.xg||{},rest:S.rest||{}},order:{goals:S.goals.map(g=>g.id),habits:S.habits.map(h=>h.id)}};
 for(const a of ARR)(S[a]||[]).forEach(x=>r[a+':'+x.id]=x);
 for(const d in S.logs)for(const h in S.logs[d])r['log:'+d+':'+h]=S.logs[d][h];
 return r}
function mark(){if(!M.profile)return;const R=dec();
 for(const k in R){const h=hash(JSON.stringify(R[k]));if(M.sig[k]!==h){M.sig[k]=h;M.ts[k]=nx();M.dirty[k]=1}}
 for(const k in M.sig)if(!(k in R)){delete M.sig[k];M.ts[k]=nx();M.dirty[k]=2}   // borrado → lápida
 pm();clearTimeout(U.t);U.t=setTimeout(syncNow,2000)}
function apply(k,v,del){const[t,...r]=k.split(':'),id=r.join(':');
 if(t==='cfg'){if(!del){S.cfg=v.cfg;S.xg=v.xg;S.rest=v.rest}return}
 if(t==='order'){if(!del)for(const a of['goals','habits']){const p=v[a]||[],ix=x=>{const i=p.indexOf(x.id);return i<0?1e9:i};S[a].sort((x,y)=>ix(x)-ix(y))}return}
 if(t==='log'){const d=id.slice(0,10),h=id.slice(11);
  if(del){if(S.logs[d]){delete S.logs[d][h];if(!Object.keys(S.logs[d]).length)delete S.logs[d]}}else(S.logs[d]||(S.logs[d]={}))[h]=v;return}
 const a=S[t]||(S[t]=[]),i=a.findIndex(x=>x.id===id);
 if(del){if(i>=0)a.splice(i,1)}else if(i>=0)a[i]=v;else a.push(v)}
async function session(){const{data}=await sb.auth.getSession();if(!data.session){const{error}=await sb.auth.signInAnonymously();if(error)throw error}}
async function push(){const ks=Object.keys(M.dirty);if(!ks.length)return;const R=dec(),snap={};
 const rows=ks.map(k=>(snap[k]=M.ts[k],{key:k,value:M.dirty[k]===2?null:R[k],deleted:M.dirty[k]===2,ts:M.ts[k]}));
 for(let i=0;i<rows.length;i+=500){const{error}=await sb.rpc('push_records',{rows:rows.slice(i,i+500)});if(error)throw error}
 for(const k of ks)if(M.ts[k]===snap[k])delete M.dirty[k]}
async function pull(){const T=[],ord=[];let more=true;
 while(more){const{data,error}=await sb.from('records').select('key,value,deleted,ts').gt('ts',M.last).order('ts').limit(1000);if(error)throw error;
  for(const r of data){M.last=Math.max(M.last,r.ts);if((M.ts[r.key]||0)>=r.ts)continue;
   if(r.key==='order'){ord.push(r);continue}
   apply(r.key,r.value,r.deleted);M.ts[r.key]=r.ts;delete M.dirty[r.key];T.push(r.key)}
  more=data.length===1000}
 for(const r of ord){apply(r.key,r.value,r.deleted);M.ts[r.key]=r.ts;delete M.dirty[r.key];T.push(r.key)}
 if(T.length){const R=dec();for(const k of T){if(k in R)M.sig[k]=hash(JSON.stringify(R[k]));else delete M.sig[k]}os(S);if(!ed)render()}}
async function syncNow(){if(!ok||!M.profile||U.busy||!navigator.onLine)return;U.busy=true;
 try{await session();await push();await pull();U.msg='Sincronizado '+new Date().toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'2-digit',minute:'2-digit'})}
 catch(e){U.msg='Sin sincronizar: '+(e.message||e)}
 U.busy=false;pm();const e=document.getElementById('sy-msg');if(e)e.textContent=U.msg}
function reset(pid){M.profile=pid;M.sig={};M.ts={};M.dirty={};M.last=0;pm()}
function adopt(pid){reset(pid);S.goals=[];S.habits=[];S.logs={};ARR.slice(2).forEach(a=>S[a]=[]);S.xg={};S.rest={};S.timer=null;return syncNow()}
const run=async f=>{if(!ok)return toast('Falta configurar config.js (ver README)');try{await session();await f()}catch(e){toast(e.message||String(e))}render()};
const code=()=>(document.getElementById('sycode')||{}).value||'';

Object.assign(A,{
 syc:()=>run(async()=>{const sec=rkey(),{data,error}=await sb.rpc('create_profile',{p_name:M.name,p_hash:await sha(sec)});if(error)throw error;
  reset(data);U.rk=data+':'+sec;mark();await syncNow()}),
 syl:()=>run(async()=>{const{data,error}=await sb.rpc('redeem_link_code',{p_code:code().trim(),p_name:M.name});if(error)throw error;U.pre='';await adopt(data)}),
 syr:()=>run(async()=>{const v=code().trim(),i=v.lastIndexOf(':');if(i<0)throw new Error('Formato esperado: idPerfil:clave');
  const{data,error}=await sb.rpc('recover_profile',{p_profile:v.slice(0,i).trim(),p_hash:await sha(v.slice(i+1).trim()),p_name:M.name});if(error)throw error;await adopt(data)}),
 syk:()=>run(async()=>{const{data,error}=await sb.rpc('create_link_code');if(error)throw error;U.code=data}),
 syd:()=>run(async()=>{const{data,error}=await sb.rpc('list_devices');if(error)throw error;U.devs=data}),
 syv:id=>run(async()=>{const{error}=await sb.rpc('revoke_device',{p_user:id});if(error)throw error;const{data}=await sb.rpc('list_devices');U.devs=data;
  if(data.some(d=>d.is_me&&d.revoked)){reset(null);U.devs=null}}),
 syu:()=>{reset(null);U.devs=null;U.code=null;render();toast('Dispositivo desvinculado: tus datos locales se conservan')},
 sys:()=>{syncNow();toast('Sincronizando…')},
 syo:()=>{U.rk=null;render()}});
Object.assign(F,{syn:t=>{M.name=t.value.trim()||'Dispositivo';pm()}});

const card=()=>{const h='<div class="cd" style="margin-top:12px"><h3 style="margin-top:0">Sincronización entre dispositivos</h3>';
 if(!ok)return h+'<div class="mu">Sin configurar: completá <b>config.js</b> con la URL y la clave anónima de tu proyecto de Supabase (ver README). Mientras tanto los datos quedan solo en este navegador.</div></div>';
 const rk=U.rk?`<div class="cd" style="margin-top:8px;border-color:#f59e0b"><div class="mu">Clave de recuperación: guardala ahora en un lugar seguro, no se vuelve a mostrar.</div><b style="word-break:break-all;user-select:all">${esc(U.rk)}</b><div class="r" style="margin-top:6px"><button class="b" data-a="syo">Ya la guardé</button></div></div>`:'';
 if(!M.profile)return h+`<div class="mu">Creá un perfil privado (sin usuario ni contraseña) o vinculá este dispositivo a uno existente. Vincular reemplaza los datos locales de este dispositivo.</div><div class="r" style="margin-top:8px"><label>Nombre del dispositivo<input data-f="syn" value="${esc(M.name)}"></label><button class="b p" data-a="syc">Crear perfil nuevo</button></div><div class="r" style="margin-top:8px"><label>Código de vinculación o clave de recuperación (idPerfil:clave)<input id="sycode" size="36" value="${esc(U.pre)}"></label>${dbtn('syl',0,'Vincular con código')}${dbtn('syr',0,'Recuperar perfil')}</div>${rk}</div>`;
 return h+`<div class="mu">Vinculado · perfil ${esc(M.profile)}<br><span id="sy-msg">${esc(U.msg)}</span></div><div class="r" style="margin-top:8px"><button class="b" data-a="sys">Sincronizar ahora</button><button class="b" data-a="syk">Generar código de vinculación</button><button class="b" data-a="syd">Ver dispositivos</button>${dbtn('syu',0,'Desvincular este dispositivo')}</div>${U.code?`<div class="mu" style="margin-top:8px">Código (vale 10 minutos, un solo uso): <b style="user-select:all">${esc(U.code)}</b><br>Enlace para el otro dispositivo o para un QR: <span style="user-select:all;word-break:break-all">${esc(location.origin+location.pathname+'#link='+U.code)}</span></div>`:''}${(U.devs||[]).map(d=>`<div class="hr"><div class="r"><b>${esc(d.name)}</b>${d.is_me?'<span class="chip">este</span>':''}${d.revoked?'<span class="chip neg">desvinculado</span>':''}<span class="sp"></span>${d.revoked?'':dbtn('syv',d.user_id,'Desvincular')}</div></div>`).join('')}${rk}</div>`};
const vs=vSet;vSet=()=>vs()+card();
store.save=s=>{os(s);mark()};
if(ok){if(M.profile)mark();setInterval(syncNow,30000);addEventListener('online',syncNow);document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncNow()});setTimeout(syncNow,800)}
})();
