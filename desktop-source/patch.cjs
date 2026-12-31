const fs=require('fs'),path=require('path'),crypto=require('crypto')
const folder=process.argv[2],undo=process.argv[3]==='restore'
const target=path.join(folder,'desktop','dock.cjs')
const old='d896f83dc4bf2d6ad03d7f72c91c2aed50d4bf397d23b88904c1b43b515a7463'
const updated='ed981e2ee4a26b40b5302adc1ba642555b5355028e1cde3e9f0d13b8ece3dadd'
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
if(JSON.parse(fs.readFileSync(path.join(folder,'package.json'))).version!=='6.2.0')throw Error('Requires Scoutdesk 6.2.0')
const current=hash(target),wanted=undo?old:updated
if(current===wanted){console.log('Already in requested state.');process.exit(0)}
if(current!==(undo?updated:old))throw Error('Unexpected installation. No changes made.')
const backup=target+'.original62'
if(!undo&&!fs.existsSync(backup))fs.copyFileSync(target,backup,fs.constants.COPYFILE_EXCL)
if(hash(backup)!==old)throw Error('Invalid backup')
const src=undo?backup:path.join(__dirname,'dock.cjs')
if(hash(src)!==wanted)throw Error('Invalid patch')
const tmp=target+'.'+crypto.randomUUID()
fs.copyFileSync(src,tmp,fs.constants.COPYFILE_EXCL)
if(hash(tmp)!==wanted)throw Error('Verification failed')
fs.renameSync(tmp,target)
console.log(undo?'Original version restored.':'WhatsApp compatibility patch installed.')
