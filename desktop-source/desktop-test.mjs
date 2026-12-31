import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawn} from 'node:child_process'
if(!process.argv[2])throw Error("Pass a stock Electron executable path")
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sd62-'))
const copy=(src,dest=src)=>fs.cpSync(src,path.join(temp,dest),{recursive:true})
try{
 for(const file of ['public','desktop','package.json',...fs.readdirSync('.').filter(f=>f.endsWith('.js'))])copy(file)
 copy(process.execPath,process.platform==='win32'?'node.exe':'node')
 fs.symlinkSync(path.resolve('node_modules'),path.join(temp,'node_modules'),'junction')
 fs.writeFileSync(path.join(temp,'server.js'),`setInterval(()=>process.send?.("heartbeat"),5000).unref()
 await import("./electron-test.js")`)
 const test=path.join(temp,'electron-test.js')
 fs.writeFileSync(test,fs.readFileSync(test,'utf8').replace(/^import test .*$/m,`const test=async(name,opts,fn)=>{const f=[];try{await fn({after:a=>f.push(a)});console.log('RESULT PASSED')}catch(e){console.error('RESULT FAILED',e)}finally{for(const a of f)await a()}}`))
 const child=spawn(path.resolve(process.argv[2]),[temp],{env:{...process.env,SD_TEST_HOME:path.join(temp,'home')},stdio:['ignore','pipe','pipe']})
 process.exitCode=1
 const timeout=setTimeout(()=>child.kill(),260000)
 for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{
 process.stdout.write(b)
 if(b.includes('RESULT PASSED'))process.exitCode=0
 if(b.includes('RESULT '))setTimeout(()=>child.kill(),500)
 })
 await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)})
 clearTimeout(timeout)
}finally{fs.rmSync(temp,{recursive:true,force:true,maxRetries:5})}
