// After any change in keyboard0911, or with another Electron in runtime099, run this from the main folder: node lab/rehash.cjs
// It writes the new check values into keyboard-launch.cjs. Without it the app doesn't start.
const fs=require('fs');const {tree,parts}=require('../keyboard-launch.cjs');const file=require.resolve('../keyboard-launch.cjs');
let k=fs.readFileSync(file,'utf8');for(const [folder] of Object.values(parts)){if(!fs.existsSync(folder)){console.log(folder,'is missing');continue}const h=tree(folder);k=k.replace(new RegExp('(\\["'+folder+'", ")[^"]*'),(_,a)=>a+h);console.log(folder,h.slice(0,12))}
fs.writeFileSync(file,k);
