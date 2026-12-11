const fs=require('fs'),path=require('path');const [,,appDir,tpl,out]=process.argv;
const files={};for(const f of fs.readdirSync(appDir).sort()){files[f]=fs.readFileSync(path.join(appDir,f)).toString('base64')}
files['README.md']=Buffer.from('# Gastos de casa\n\nApp personal de gastos de casa. Los datos se guardan solo en el móvil de cada persona; este repositorio solo contiene la app.\n').toString('base64');
const html=fs.readFileSync(tpl,'utf8').replace('__FILES__',JSON.stringify(files)).replace('__VERSION__','v8');
fs.writeFileSync(out,html);console.log(Object.keys(files).join(', '),'→',(html.length/1024).toFixed(0)+' KB');
