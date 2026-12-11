const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'../..');
const MIME={'.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'};
const srv=http.createServer((q,s)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(ROOT,p);if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){s.writeHead(404);return s.end()}s.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});s.end(fs.readFileSync(f))}).listen(8765);
const fake=fs.readFileSync(__dirname+'/fake-supabase.js','utf8').replace('__PK__',JSON.stringify(require('./pk.json')));
const CONFIG="export const SUPABASE_URL='https://abcdefgh.supabase.co';export const SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';export const isConfigured=()=>true;";
let fails=0;const ok=(c,m)=>{console.log((c?'  ✓ ':'  ✗ ')+m);if(!c)fails++};
async function newPage(browser,errs){
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:800}});
  await ctx.route('**/shared/config.js',r=>r.fulfill({contentType:'text/javascript',body:CONFIG}));
  await ctx.route('**/shared/vendor/supabase.js',r=>r.fulfill({contentType:'text/javascript',body:fake}));
  const page=await ctx.newPage();page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/boom|Failed to load resource|SaveError|No se ha guardado/.test(m.text()))errs.push(m.text())});
  return {ctx,page};
}
async function login(page,pw='ok'){await page.fill('#sbEmail','yo@ejemplo.com');await page.fill('#sbPass',pw);await page.click('.sbx button[type=submit]')}
(async()=>{
  const browser=await chromium.launch();
  const B='http://localhost:8765/';
  /* ---------- COBROS ---------- */
  console.log('IG Tennis');
  {const errs=[];const {ctx,page}=await newPage(browser,errs);
   await page.goto(B);await page.waitForSelector('#sbEmail');ok(true,'muestra login sin sesión');
   ok(!(await page.locator('.empty').count()),'no se ven datos antes de entrar');
   await login(page,'mal');await page.waitForSelector('.sbx .err:not(:empty)');ok(true,'contraseña mala → error');
   await login(page);await page.waitForSelector('text=Aún no hay alumnos');ok(true,'entra y carga (vacío)');
   await page.click('text=Crear alumno');await page.fill('#fName','Leo Prueba');await page.click('#sheet button:has-text("Tenis")');await page.fill('#fFee','45');await page.click('text=Guardar alumno');
   await page.waitForSelector('.row:has-text("Leo Prueba")');ok(true,'alumno creado y visible tras confirmar');
   await page.reload();await page.waitForSelector('.row:has-text("Leo Prueba")');ok(true,'sobrevive a recargar (viene de la base)');
   const pend=await page.locator('.row:has-text("Leo Prueba")').innerText();
   await page.evaluate(()=>window.__failRpc=true);await page.click('.row:has-text("Leo Prueba") .main');await page.waitForSelector('#toast:not([hidden])');
   ok(/No se pudo guardar/.test(await page.innerText('#toast')),'fallo del servidor → aviso');
   ok((await page.locator('.row:has-text("Leo Prueba")').innerText())===pend,'y el estado visible NO cambia');
   await page.evaluate(()=>window.__failRpc=false);
   await ctx.setOffline(true);await page.waitForTimeout(200);ok(await page.locator('.sbbar').isVisible(),'offline → banner');
   await page.click('.row:has-text("Leo Prueba") .main');await page.waitForTimeout(300);
   ok(/Sin conexión/.test(await page.innerText('#toast')),'offline → no guarda y lo dice');
   await ctx.setOffline(false);await page.waitForTimeout(500);
   await page.click('.row:has-text("Leo Prueba") .main');await page.waitForTimeout(300);
   ok(/Pendiente/.test(await page.locator('.row:has-text("Leo Prueba")').innerText())&&(await page.evaluate(()=>JSON.parse(localStorage.getItem('fake-db')).cobros_payments)).length===0,'online de nuevo → el cambio se guarda (pasa a pendiente)');
   ok(errs.length===0,'sin errores JS '+errs.join('|'));await ctx.close()}
  /* migración local cobros */
  {const errs=[];const {ctx,page}=await newPage(browser,errs);
   await page.addInitScript(()=>{if(!localStorage.getItem('cobros-tenis-v1'))localStorage.setItem('cobros-tenis-v1',JSON.stringify({students:[{id:'a1',name:'Marta Vieja',phone:'1',sports:['padel'],start:'2026-01'}],fees:{'2026-01':{a1:30}},paid:{},members:{'2026-01':{a1:1}}}))});
   await page.goto(B);await login(page);await page.waitForSelector('text=Datos encontrados en este móvil');ok(true,'ofrece importar datos del móvil');
   await page.click('text=Importar');await page.waitForSelector('#toast:not([hidden])');
   await page.click('#tabAll');await page.waitForSelector('.row:has-text("Marta Vieja")');ok(true,'datos antiguos importados');
   ok(!!(await page.evaluate(()=>localStorage.getItem('cobros-tenis-v1'))),'los datos del móvil NO se borran');
   ok(errs.length===0,'sin errores JS '+errs.join('|'));await ctx.close()}
  /* ---------- HORAS ---------- */
  console.log('Horas IG');
  {const errs=[];const {ctx,page}=await newPage(browser,errs);
   await page.addInitScript(()=>{if(!localStorage.getItem('horas-entrenadores-v1')){const d=[];for(let i=1;i<=20;i++)d.push({id:'s'+i,coachId:'k1',date:'2026-01-'+String(i).padStart(2,'0'),start:'17:00',end:'19:00'});localStorage.setItem('horas-entrenadores-v1',JSON.stringify({coaches:[{id:'k1',name:'Ana Vieja',hue:100,rate:15}],shifts:d,rules:[]}))}});
   await page.goto(B+'horas/');await login(page);await page.waitForSelector('text=Datos encontrados en este móvil');
   await page.click('text=Importar');await page.waitForSelector('text=Precios por hora');ok(true,'avisa de la tarifa inicial al migrar');
   await page.click('text=Entendido');
   await page.click('#menuBtn');await page.click('.shift:has-text("Ana Vieja")');
   ok(await page.locator('text=Historial de precios').count()>0,'muestra historial de precios');
   await page.fill('#cRate','20');await page.fill('#cFrom','2026-02-01');await page.click('button:has-text("Guardar")');
   await page.waitForSelector('text=Opciones');
   await page.click('.shift:has-text("Ana Vieja")');
   const hist=await page.locator('.fld:has-text("Historial") .hint').allInnerTexts();ok(hist.length>=2&&/20/.test(hist[0])&&/15/.test(hist[1]),'historial: 15 € y 20 € → '+hist.slice(0,2).join(' / '));
   const fdb=await page.evaluate(()=>JSON.parse(localStorage.getItem('fake-db')));
   ok(fdb.horas_coach_rates.length===2,'2 tarifas en la base');
   await page.reload();await page.waitForSelector('#tabPay');
   // ir a enero 2026 en pestaña pagos
   await page.click('#tabPay');
   await page.evaluate(()=>0);
   ok(errs.length===0,'sin errores JS '+errs.join('|'));await ctx.close()}
  /* ---------- CASA ---------- */
  console.log('Gastos de casa');
  {const errs=[];const {ctx,page}=await newPage(browser,errs);
   await page.goto(B+'finanzas/');await login(page);await page.waitForSelector('text=Hipoteca');ok(true,'primera vez: crea los gastos fijos iniciales');
   const n1=await page.evaluate(()=>JSON.parse(localStorage.getItem('fake-db')).casa_bills.length);ok(n1===8,'8 gastos en la base');
   await page.reload();await page.waitForSelector('text=Hipoteca');
   const n2=await page.evaluate(()=>JSON.parse(localStorage.getItem('fake-db')).casa_bills.length);ok(n2===8,'recargar no duplica');
   await page.click('text=Hipoteca');await page.waitForSelector('#bmA');await page.fill('#bmA','700');await page.click('button:has-text("Guardar")');
   await page.waitForTimeout(300);
   const am=await page.evaluate(()=>JSON.parse(localStorage.getItem('fake-db')).casa_bill_amounts);ok(am.some(a=>a.amount===700),'importe guardado');
   await page.evaluate(()=>window.__failRpc=true);
   await page.click('text=Hipoteca');await page.waitForSelector('#bmA');await page.fill('#bmA','999');await page.click('button:has-text("Guardar")');await page.waitForSelector('#toast:not([hidden])');
   ok(/No se pudo guardar/.test(await page.innerText('#toast')),'fallo → aviso');
   ok(!(await page.locator('text=999').count()),'importe fallido no se muestra');
   await page.evaluate(()=>window.__failRpc=false);
   ok(!(await page.locator('text=▲').count()),'ya no hay flechas ▲▼');
   const names=async()=>page.$$eval('#main [data-sid] .n',ns=>ns.map(n=>n.textContent.replace(/^\S+\s/,'')));
   const before=await names();
   const box=async t=>(await page.locator('[data-sid]',{hasText:t}).first().boundingBox());
   const a=await box(before[0]),z=await box(before[2]);
   await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.waitForTimeout(250);
   await page.mouse.move(a.x+a.width/2,a.y+a.height/2+3);await page.mouse.up();await page.waitForTimeout(300);
   ok(JSON.stringify(await names())===JSON.stringify(before),'pulsación corta no reordena');
   ok(await page.locator('#scrim').isVisible(),'pulsación corta sigue abriendo la ficha');
   await page.evaluate(()=>document.querySelector('#scrim').hidden=true);
   await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.waitForTimeout(600);
   for(let k=1;k<=10;k++)await page.mouse.move(a.x+a.width/2,a.y+a.height/2+(z.y+z.height*0.8-a.y-a.height/2)*k/10);
   await page.mouse.up();await page.waitForTimeout(500);
   const after=await names();
   ok(after[2]===before[0]&&after[0]===before[1],'mantener pulsado y arrastrar reordena ('+after.slice(0,3).join(',')+')');
   const so=await page.evaluate(()=>JSON.parse(localStorage.getItem('fake-db')).casa_bills.sort((x,y)=>x.sort_order-y.sort_order).map(b=>b.name));
   ok(so.indexOf(before[0])>so.indexOf(before[2]),'el nuevo orden está guardado en la base');
   await page.reload();await page.waitForSelector('text=Hipoteca');
   ok(JSON.stringify((await names()).slice(0,3))===JSON.stringify(after.slice(0,3)),'el orden sobrevive a recargar');
   const sh=await page.evaluate(()=>{const s=document.querySelector('#sheet');return s?s.innerText.slice(0,80):''});ok(!(await page.locator('#sheet').isVisible().catch(()=>false)),'arrastrar no abre la ficha del gasto '+sh);
   ok(errs.length===0,'sin errores JS '+errs.join('|'));await ctx.close()}
  /* sin configurar */
  {const ctx=await browser.newContext({serviceWorkers:'block'});const page=await ctx.newPage();await page.goto(B+'horas/');await page.waitForSelector('text=Falta conectar la app');console.log('Sin configurar\n  ✓ muestra "falta conectar" y no datos');await ctx.close()}
  await browser.close();srv.close();console.log(fails?`\n${fails} FALLOS`:'\nTODO OK');process.exit(fails?1:0);
})();
