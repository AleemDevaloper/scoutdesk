import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const python=process.platform==='win32'?fileURLToPath(new URL('./desktop/python-win64/python.exe',import.meta.url)):'python3'
const script=fileURLToPath(new URL('./desktop/chat_reader.py',import.meta.url))
export function inspectChat(rows,opening=''){
 const input=JSON.stringify({opening,rows:rows.map(m=>({incoming:!!m.incoming,body:m.body||'',failed:!!m.failed}))})
 return new Promise((resolve,reject)=>{
   const child=execFile(python,['-I','-B',script],{timeout:8000,windowsHide:true,maxBuffer:8192},(error,output)=>{
     if(error)return reject(Error('Python reader unavailable'))
     try{
       const info=JSON.parse(output)
       if(info.count!==rows.length||!['reply','open','skip'].includes(info.action)||!Number.isInteger(info.pending))throw Error()
       resolve(info)
     }catch{reject(Error('Invalid chat reader response'))}
   })
   child.stdin.on('error',reject)
   child.stdin.end(input)
 })
}
