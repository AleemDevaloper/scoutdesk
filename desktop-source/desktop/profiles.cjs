const fs=require('node:fs'),path=require('node:path')
module.exports=(app,base)=>{
 const location=path.join(base,'active-profile.json')
 const valid=s=>/^Desk-[1-9][0-9]?$/.test(s)
 let name='Main'
 try{const selected=JSON.parse(fs.readFileSync(location,'utf8'));if(valid(selected))name=selected}catch{}
 const root=path.join(base,'profiles')
 const home=name==='Main'?base:path.join(root,name)
 const available=()=>['Main',...(fs.existsSync(root)?fs.readdirSync(root).filter(valid):[])]
 function select(n){
 if(n!=='Main'&&!valid(n))throw Error('Invalid workspace')
 fs.mkdirSync(base,{recursive:true})
 fs.writeFileSync(location,JSON.stringify(n))
 app.relaunch();app.quit()
 }
 return {name,home,menu:()=>[...available().map(n=>({label:n,type:'radio',checked:name===n,click:()=>{if(n!==name)select(n)}})),{label:'New isolated workspace',enabled:available().length<100,click:()=>select(Array.from({length:99},(_,i)=>'Desk-'+(i+1)).find(n=>!available().includes(n)))}]}
}
