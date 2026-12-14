'use strict';
const installButton=document.getElementById('install');
const statusText=document.getElementById('status');
const help=document.getElementById('help');
const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function update(){
  installButton.hidden=standalone();
  statusText.textContent=standalone()?'Open JACASPAMNET to access your messages.':installEvent?'Ready to install.':'Open in Chrome on Android for the native installation prompt.';
  if(!navigator.onLine)statusText.textContent='Offline. Connect to the internet to open your messages.';
}
window.addEventListener('jcp-install-ready',update);
window.addEventListener('appinstalled',()=>{installEvent=null;installButton.hidden=true;statusText.textContent='JACASPAMNET installed. Open it from your home screen.';});
window.addEventListener('online',update);window.addEventListener('offline',update);
installButton.addEventListener('click',async()=>{
  if(installEvent){
    const event=installEvent;installEvent=null;installButton.disabled=true;
    try{await event.prompt();const choice=await event.userChoice;statusText.textContent=choice.outcome==='accepted'?'Installation accepted. Check your home screen.':'Installation cancelled.';}catch(e){statusText.textContent='Installation prompt unavailable. See installation help.';help.open=true;}finally{installButton.disabled=false;}
  }else{help.open=true;statusText.textContent='The browser has not offered an installation prompt. Open in Chrome on Android, or follow the instructions below.';}
});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
update();
