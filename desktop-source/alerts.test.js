import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
test('desktop notification permission, suppression, click, persistence and disable',()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'alerts-'))
 try {
 let handler,shown=[],clicked=false
 class Notification extends EventEmitter {
 static isSupported(){return true}
 show(){shown.push(this)}
 close(){this.emit('close')}
 }
 const fake={Notification,ipcMain:{handle:(name,h)=>handler=h}}
 const mod={},native=createRequire(import.meta.url)
 runInNewContext(fs.readFileSync('desktop/alerts.cjs','utf8'),{module:mod,require:k=>k==='electron'?fake:native(k)})
 const origin='http://127.0.0.1:4719', frame={url:origin+'/'},window={isDestroyed:()=>false,webContents:{mainFrame:frame}}
 const init=()=>mod.exports(home,()=>window,()=>clicked=true,origin,'icon')
 const fire=init(),act=a=>handler({sender:window.webContents,senderFrame:frame},a)
 assert.throws(()=>handler({},'on'))
 assert.equal(act('status'),null)
 assert.equal(fire('handover'),false)
 assert.equal(act('on'),true)
 act('test');shown[0].emit('click');assert.ok(clicked)
 fire('handover');fire('handover');fire('due');assert.equal(shown.length,3)
 init();assert.equal(act('status'),true)
 act('off');init();assert.equal(act('status'),false)
 assert.equal(act('test'),false)
 }finally{fs.rmSync(home,{recursive:true,force:true})}
})
