(function(){
const PK=__PK__;
window.supabase={createClient(){
  const load=()=>JSON.parse(localStorage.getItem('fake-db')||'{}');
  const store=(T)=>localStorage.setItem('fake-db',JSON.stringify(T));
  let session=localStorage.getItem('fake-session')?{user:{email:'test@ejemplo.com'}}:null;
  return {
    auth:{
      getSession:async()=>({data:{session}}),
      signInWithPassword:async({email,password})=>{ if(password!=='ok')return{error:{message:'Invalid login credentials'}}; session={user:{email}}; localStorage.setItem('fake-session','1'); return{error:null}},
      signOut:async()=>{localStorage.removeItem('fake-session');session=null;return{error:null}},
      onAuthStateChange:()=>({data:{subscription:{}}}),
    },
    from(t){let ord=[];const q={select:()=>q,order:c=>{ord.push(c);return q},range:async(a,b)=>{ if(window.__failLoad)return{data:null,error:{message:'Failed to fetch'}}; const rows=(load()[t]||[]).slice(); rows.sort((x,y)=>{for(const c of ord){if(x[c]<y[c])return -1;if(x[c]>y[c])return 1}return 0}); return{data:rows.slice(a,b+1).map(r=>({...r,user_id:'u'})),error:null}}};return q},
    rpc:async(n,a)=>{ if(window.__failRpc)return{error:{message:'boom'}}; window.__rpcCalls=(window.__rpcCalls||0)+1; const T=load();
      const key=(t,r)=>PK[t].map(c=>r[c]).join('|');
      for(const it of [...a.p].reverse()){T[it.t]=T[it.t]||[];for(const d of it.delete||[]){const k=key(it.t,d);T[it.t]=T[it.t].filter(r=>key(it.t,r)!==k)}}
      for(const it of a.p){T[it.t]=T[it.t]||[];for(const r of it.upsert||[]){const k=key(it.t,r);const i=T[it.t].findIndex(x=>key(it.t,x)===k);if(i>=0)T[it.t][i]={...T[it.t][i],...r};else T[it.t].push({...r})}}
      store(T);return{error:null}},
  };
}};
})();
