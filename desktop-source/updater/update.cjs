const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const app=process.argv[2],undo=process.argv[3]==='restore',back=path.join(app,'.backup-before-63')
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const version=JSON.parse(fs.readFileSync(path.join(app,'package.json'))).version
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'))
if(!fs.existsSync(path.join(app,'desktop','dock.cjs')))throw Error('Scoutdesk Desktop 6.2 is required')
const manifest=read(path.join(__dirname,'manifest.json'))
const files=Object.keys(manifest)
for(const k of files){
 if(!/^(?:(?:desktop|public)\/)?[a-zA-Z0-9_.-]+$/.test(k)||k.includes('..'))throw Error('Invalid manifest')
 if(hash(path.join(__dirname,'app',k))!==manifest[k])throw Error('Damaged update. Extract the entire ZIP again.')
}
function replace(src,dest,expected){
 fs.mkdirSync(path.dirname(dest),{recursive:true})
 const tmp=dest+'.'+crypto.randomUUID()
 fs.copyFileSync(src,tmp,fs.constants.COPYFILE_EXCL)
 if(hash(tmp)!==expected)throw Error('Verification failed')
 fs.renameSync(tmp,dest)
}
function restore(){
 const original=read(path.join(back,'files.json'))
 for(const k of files){
 if(!(k in original)||(original[k]&&hash(path.join(back,k))!==original[k]))throw Error('Backup incomplete')
 }
 for(const k of files){
 const dst=path.join(app,k)
 if(original[k])replace(path.join(back,k),dst,original[k])
 else if(fs.existsSync(dst)&&hash(dst)===manifest[k])fs.unlinkSync(dst)
 }
 fs.renameSync(back,back+'-restored-'+Date.now())
}
if(undo){
 if(!['6.2.0','6.3.0'].includes(version))throw Error('Unsupported version')
 restore()
 console.log('Previous application files restored. The database was not changed.')
}else{
 if(version==='6.3.0'&&files.every(k=>hash(path.join(app,k))===manifest[k])){console.log('Already updated.');process.exit(0)}
 if(version!=='6.2.0'||fs.existsSync(back))throw Error('Expected Scoutdesk 6.2.0 with no active 6.3 backup.')
 const original={},stage=back+'-'+crypto.randomUUID()
 for(const k of files){
 const dst=path.join(app,k)
 original[k]=fs.existsSync(dst)?hash(dst):null
 if(original[k])replace(dst,path.join(stage,k),original[k])
 }
 fs.writeFileSync(path.join(stage,'files.json'),JSON.stringify(original))
 fs.renameSync(stage,back)
 try{
 for(const k of files)replace(path.join(__dirname,'app',k),path.join(app,k),manifest[k])
 }catch(e){restore();throw e}
 console.log('Scoutdesk 6.3 installed and verified. Open your existing desktop shortcut.')
}
