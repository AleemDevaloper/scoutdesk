const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const dir=path.resolve(process.argv[2]), restore=process.argv[3]==='restore'
const backup=path.join(dir,'.before-728'),source=path.join(__dirname,'app')
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const json=f=>JSON.parse(fs.readFileSync(f,'utf8'))
const pkg=json(path.join(dir,'package.json')),manifest=json(path.join(__dirname,'manifest.json'))
if(pkg.name!=='scoutdesk'||!fs.existsSync(path.join(dir,'desktop','main.cjs')))throw Error('Check installation folder')
const files=Object.keys(manifest)
for(const f of files){
 if(!/^(public\/style\.css|public\/app\.js|[a-zA-Z0-9-]+\.(js|json|xlsx))$/.test(f)||hash(path.join(source,f))!==manifest[f])throw Error('Damaged update')
}
function copy(a,b,f,expected){
 const dst=path.join(b,f),tmp=dst+'.'+crypto.randomUUID()
 fs.mkdirSync(path.dirname(dst),{recursive:true})
 fs.copyFileSync(path.join(a,f),tmp)
 if(hash(tmp)!==expected)throw Error('Copy failed verification')
 fs.renameSync(tmp,dst)
}
function rollback(){
 const old=json(path.join(backup,'original.json'))
 for(const f of files)if(!(f in old)||old[f]&&hash(path.join(backup,f))!==old[f])throw Error('Backup damaged')
 for(const f of files)if(old[f])copy(backup,dir,f,old[f]);else fs.rmSync(path.join(dir,f),{force:true})
 fs.renameSync(backup,backup+'-restored-'+Date.now())
}
console.log('Selected application folder:',dir)
console.log('Current package:',pkg.version)
if(fs.readFileSync(path.join(dir,'prospect.js'),'utf8').includes('Country code not verified; contact not saved.')) console.log('Detected old contact automation.')
if(process.argv[3]==='check'){
 const current=files.every(f=>fs.existsSync(path.join(dir,f))&&hash(path.join(dir,f))===manifest[f])
 console.log(current?'Verified Scoutdesk 7.2.8 files':'This folder does not match the 7.2.8 patch.')
 process.exit(current?0:1)
}
if(restore){
 if(pkg.version!=='7.2.8'||files.some(f=>hash(path.join(dir,f))!==manifest[f]))throw Error('Installation changed. Review before restore.')
 rollback()
 console.log('Previous application files restored.')
}else{
 if(!['7.2.7','7.2.6','7.2.5','7.2.4','7.2.3'].includes(pkg.version)||fs.existsSync(backup))throw Error('Requires Scoutdesk 7.2.3 through 7.2.7 without an active 7.2.8 backup')
 const old={},stage=backup+'-'+crypto.randomUUID()
 for(const f of files){
  const target=path.join(dir,f)
  old[f]=fs.existsSync(target)?hash(target):null
  if(old[f])copy(dir,stage,f,old[f])
 }
 fs.writeFileSync(path.join(stage,'original.json'),JSON.stringify(old))
 fs.renameSync(stage,backup)
 try{for(const f of files)copy(source,dir,f,manifest[f])}catch(e){rollback();throw e}
 console.log('7.2.8 installed. Reopen Scoutdesk.')
}
