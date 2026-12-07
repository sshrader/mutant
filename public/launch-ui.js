// Launch panel on the main page: one launch from the connected wallet. Needs /launch.js (window.MutantLaunch) and #launch in index.html.
(function(){
var $=function(i){return document.getElementById(i)},L=window.MutantLaunch,cfg={platform:null},wallet=null,addr=null,coin=null,platform=null,busy=false;
var NAMES=['Base','Mutation I','Mutation II','Mutation III'];
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function say(t){var l=$('log');if(l)l.textContent=new Date().toLocaleTimeString()+'  '+t+'\n'+l.textContent}
function step(label){say(label);return function(state,detail){say('  '+(state==='err'?'ERROR ':'')+label+(detail?': '+detail:''))}}
function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}
function provider(){return window.phantom&&window.phantom.solana||window.solana}
function plat(){return cfg.platform||platform}
async function drawWallet(){
  var w=$('w');if(!w)return;
  if(!L){w.innerHTML='<span class="warn">The launch code has not loaded. If this is a fresh deploy, the build may have failed.</span>';return}
  if(!addr){w.innerHTML=provider()?'<div class="lrow"><button type="button" class="p" id="cw">Connect wallet</button></div><div class="lmut">Use a wallet set to <b>devnet</b>. Launching from your main wallet puts its address on the coin.</div>':'<span class="warn">No Solana wallet found in this browser. Install Phantom or Solflare.</span>';
    if($('cw'))$('cw').onclick=connect;$('go').disabled=true;return}
  var bal=await L.balanceSol(addr).catch(function(){return null});
  var h='<div class="mono2"><b>'+esc(addr)+'</b></div><div>'+(bal===null?'balance unavailable':bal.toFixed(3)+' SOL')+'</div><div class="lrow"><button type="button" id="air">Airdrop 1 SOL</button><button type="button" id="ref">Refresh</button><button type="button" id="dis">Disconnect</button></div>'+
   '<div class="lmut">Devnet SOL: the Airdrop button, or <a target="_blank" rel="noopener" href="https://faucet.solana.com">faucet.solana.com</a>. In Phantom set Settings, Developer Settings, Testnet Mode. About 1 SOL is plenty.</div>';
  if(!cfg.platform)h+='<div class="lrow"><button type="button" id="mkp">'+(platform?'Platform ready':'Set up the platform (site owner, once)')+'</button></div><div class="lmut">'+(platform?'Set <b>PLATFORM_ID='+esc(platform)+'</b> on the server so everyone launches under it. Until then it works for you only.':'No platform is set on the server yet. Creating one makes your wallet the platform admin and fee wallet.')+'</div>';
  w.innerHTML=h;
  $('air').onclick=async function(){this.disabled=true;try{await L.airdrop(addr,1);say('airdrop ok')}catch(e){say('ERROR airdrop: '+e.message+' (use the faucet link)')}drawWallet()};
  $('ref').onclick=drawWallet;
  $('dis').onclick=function(){window.MutantWallet.disconnect()};
  if($('mkp'))$('mkp').onclick=makePlatform;
  $('go').disabled=busy||!plat();
}
function connect(){return window.MutantWallet.connect()}
window.addEventListener('mutant-wallet',function(e){wallet=e.detail.wallet;addr=e.detail.addr;drawWallet()});

function loadCoins(){
  var g=$('coins');if(!g)return;
  fetch('/api/coins').then(function(r){return r.json()}).then(function(j){
    if(!j.coins.length){g.innerHTML='<div class="lmut">No coins yet. Be the first to launch one.</div>';return}
    g.innerHTML=j.coins.map(function(c){var bars='';for(var i=0;i<4;i++)bars+='<i class="'+(i<=c.stage?'on':'')+'"></i>';
      var th=window.MutantGenome?'<div class="thumb">'+window.MutantGenome.creatureSvg(window.MutantGenome.genomeFromMint(c.mint),c.form||0)+'</div>':'';
      return '<a class="coin hud" href="/coin/'+esc(c.mint)+'">'+th+'<b>'+esc(c.name)+'</b> <span class="lmut">$'+esc(c.symbol)+'</span><div class="stage">'+bars+'</div><div class="lmut">'+esc(NAMES[c.stage]||c.stage)+(c.cap!=null?' · cap '+Number(c.cap).toFixed(2)+' SOL':'')+'</div>'+(c.error?'<div class="bad" style="font-size:12px;margin-top:6px">'+esc(c.error)+'</div>':'')+'</a>'}).join('');
  }).catch(function(){g.innerHTML='<div class="lmut">Could not load coins.</div>'});
}
function ago(t){var s=Math.max(0,Math.round(Date.now()/1000-t));return s<90?s+' s ago':s<5400?Math.round(s/60)+' min ago':s<172800?Math.round(s/3600)+' h ago':Math.round(s/86400)+' d ago'}
function loadFeed(){
  var f=$('feed');if(!f)return;
  fetch('/api/feed').then(function(r){return r.json()}).then(function(j){
    if(!j.items.length){f.innerHTML='<div class="lmut">Nothing yet.</div>';return}
    f.innerHTML=j.items.map(function(i){var m=i.kind==='mutated';
      return '<a class="fitem" href="/coin/'+esc(i.mint)+'"><span class="fdot'+(m?' m':'')+'"></span><span><b>'+esc(i.name)+'</b> <span class="lmut">$'+esc(i.symbol)+'</span> '+(m?'mutated to <b>'+esc(i.stageName)+'</b>'+(i.cap!=null?' at '+Number(i.cap).toFixed(2)+' SOL':''):'was born')+'</span><span class="lmut fago">'+ago(i.t)+'</span>'+(m?'<span class="fcard" data-card="/card/'+esc(i.mint)+'/'+i.stage+'.svg">card</span>':'')+'</a>'}).join('');
  }).catch(function(){f.innerHTML='<div class="lmut">Could not load activity.</div>'});
}
document.addEventListener('click',function(e){var c=e.target.closest&&e.target.closest('.fcard');if(c){e.preventDefault();e.stopPropagation();window.open(c.getAttribute('data-card'),'_blank','noopener')}});
if($('go'))$('go').onclick=go;
fetch('/api/config').then(function(r){return r.json()}).then(function(c){cfg=c;if(c.rpc)window.MUTANT_RPC=c.rpc}).catch(function(){}).then(function(){
  var saved=ls('mutant.coin');if(saved){try{coin=JSON.parse(saved);drawCoin()}catch(e){}}
  var g=window.MutantWallet.get();wallet=g.wallet;addr=g.addr;drawWallet();
});
loadCoins();loadFeed();setInterval(loadCoins,15000);setInterval(loadFeed,15000);setInterval(function(){if(coin)drawCoin()},10000);
})();
