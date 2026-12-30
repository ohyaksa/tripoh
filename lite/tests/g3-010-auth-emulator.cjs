// Only local server library, not CLI: no update check or project discovery.
const {AuthEmulator,SingleProjectMode}=require('firebase-tools/lib/emulator/auth');
const server=new AuthEmulator({host:'127.0.0.1',port:9099,projectId:'demo-tripoh-g2-003',singleProjectMode:SingleProjectMode.ERROR});
server.start().then(()=>console.log('LOCAL AUTH READY')).catch(e=>{console.error(e);process.exit(1)});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>server.stop().finally(()=>process.exit(0)));
