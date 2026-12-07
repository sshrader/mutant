// Launch panel on the main page. Needs /launch.js (window.MutantLaunch) and the markup in index.html#launch.
(function(){

var $=function(i){return document.getElementById(i)},L=window.MutantLaunch,cfg=null,mode=null,burner=null,conn_=null,signer=null,coin=null;
function say(t){$('log').textContent=new Date().toLocaleTimeString()+'  '+t+'\n'+$('log').textContent}
function ls(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){return null}}
function provider(){return window.phantom&&window.phantom.solana||window.solana}
function setButtons(){Array.prototype.forEach.call($('modes').children,function(b){b.className=b.getAttribute('data-m')===mode?'p':''})}
async function drawWallet(){
  setButtons();
  if(!signer){
    if(mode==='phantom'){$('w').innerHTML=provider()?'<button id="cw">Connect</button>':'<span class="warn">No Solana wallet found in this browser. Install Phantom, or use a burner.</span>';if($('cw'))$('cw').onclick=connect}
    $('go').disabled=true;return}
  var bal=await L.balanceSol(signer.address).catch(function(){return null});
  var h='<div class="mono2"><b>'+signer.address+'</b></div><div>'+(bal===null?'balance unavailable':bal.toFixed(3)+' SOL')+'</div><div class="lrow"><button id="air">Airdrop 1 SOL</button><button id="ref">Refresh</button>';
  if(mode==='burner')h+='<button id="key">Show key to back up</button><button id="new">New burner</button>';else h+='<button id="dis">Disconnect</button>';
  h+='</div><div class="lmut">Devnet SOL: the Airdrop button, or <a target="_blank" rel="noopener" href="https://faucet.solana.com">faucet.solana.com</a>. About 1 SOL is plenty.'+(mode==='phantom'?' Your wallet must be on <b>devnet</b> (in Phantom: Settings, Developer Settings, Testnet Mode). Launching from your main wallet puts its address on the coin.':' Devnet only: never send real SOL here.')+'</div><div id="keybox"></div>';
  $('w').innerHTML=h;
  $('air').onclick=async function(){this.disabled=true;try{await L.airdrop(signer.address,1);say('airdrop ok')}catch(e){say('ERROR airdrop: '+e.message+' (use the faucet link)')}drawWallet()};
  $('ref').onclick=drawWallet;
  if($('key'))$('key').onclick=function(){$('keybox').innerHTML='<pre>'+JSON.stringify(L.secretOf(burner))+'</pre><div class="warn">Anyone with this can spend the burner. Devnet test only.</div>'};
  if($('new'))$('new').onclick=function(){if(confirm('Make a new burner? The current one is only kept if you backed up its key.')){ls('mutant.burner',JSON.stringify(L.secretOf(L.newBurner())));pick('burner')}};
  if($('dis'))$('dis').onclick=function(){try{provider().disconnect()}catch(e){}signer=null;drawWallet()};
  $('go').disabled=!cfg||!cfg.platform;
}
async function connect(){
  var p=provider();if(!p)return;
  try{var r=await p.connect();signer=L.signerFromProvider(p,r.publicKey.toString());say('connected '+signer.address)}catch(e){say('ERROR connect: '+(e&&e.message||'cancelled'))}
  drawWallet()}
function pick(m){
  mode=m;ls('mutant.mode',m);signer=null;
  if(m==='burner'){var raw=ls('mutant.burner');try{burner=raw?L.burnerFromSecret(JSON.parse(raw)):null}catch(e){burner=null}
    if(!burner){burner=L.newBurner();ls('mutant.burner',JSON.stringify(L.secretOf(burner)))}signer=L.signerFromBurner(burner);signer.address=L.addressOf(burner)}
  else{var p=provider();if(p&&p.isConnected&&p.publicKey)signer=L.signerFromProvider(p,p.publicKey.toString())}
  drawWallet()}
$('modes').onclick=function(e){var m=e.target.getAttribute&&e.target.getAttribute('data-m');if(m)pick(m)};
async function init(){
  try{cfg=await (await fetch('/api/config')).json();if(cfg.error)throw new Error(cfg.error);L.setRpc(cfg.rpc)}catch(e){cfg=null;say('ERROR config: '+e.message+' (the server may still be starting, or the platform is not created yet)')}
  pick(ls('mutant.mode')||'phantom');
  var saved=ls('mutant.coin');if(saved){try{coin=JSON.parse(saved);drawCoin()}catch(e){}}
}
$('go').onclick=async function(){
  var b=this;b.disabled=true;
  try{
    say('launching…');
    var r=await L.launchToken({signer:signer,platform:cfg.platform,name:$('name').value.trim(),symbol:$('symbol').value.trim(),raiseSol:+$('raise').value,buySol:+$('buy').value},say);
    say('LAUNCHED '+r.mint+'\nstart cap '+r.startCapSol.toFixed(3)+' SOL, raise target '+r.raiseTargetSol+' SOL'+(r.startCapSol>=2?'\nWARNING: start cap is at or above the first stage (2 SOL). Launch again with a smaller raise.':''));
    coin={mint:r.mint,pool:r.pool,name:$('name').value.trim(),symbol:$('symbol').value.trim()};ls('mutant.coin',JSON.stringify(coin));
    var reg=await (await fetch('/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(coin)})).json();
    say(reg.ok?'the server is watching this coin':'ERROR registering: '+reg.error);drawCoin();
  }catch(e){say('ERROR '+e.message)}finally{b.disabled=false;drawWallet()}
};
var NAMES=['Base','Mutation I','Mutation II','Mutation III'];
async function drawCoin(){
  if(!coin)return;
  var id=coin.mint.slice(0,12),p=null;try{var r=await fetch('/api/progress/'+id);if(r.ok)p=await r.json()}catch(e){}
  var last=p&&p.samples&&p.samples[p.samples.length-1],st=p&&p.state?p.state.stage:0,bars='';for(var i=0;i<4;i++)bars+='<i class="'+(i<=st&&p?'on':'')+'"></i>';
  $('coin').innerHTML='<div class="box hud lbox"><b>'+coin.name+' ($'+coin.symbol+')</b><div class="mono2 lmut">'+coin.mint+'</div><div class="stage">'+bars+'</div>'+
   (p&&p.state?'Stage <b>'+NAMES[st]+'</b> · cap '+(last?last.cap.toFixed(3):'?')+' SOL · liquidity '+(last?last.liquidity.toFixed(2):'?')+' SOL<br><span class="'+(p.lastError?'bad':'muted')+'">'+(p.lastError||p.lastReason)+'</span>':'<span class="lmut">waiting for the first reading…</span>')+
   '<div class="lrow"><input id="bs" value="0.5" size="4"><button id="bb">Buy SOL of it</button><a class="lmut" target="_blank" rel="noopener" href="https://explorer.solana.com/address/'+coin.mint+'?cluster=devnet">explorer</a></div>'+
   '<div class="lmut">Buy to push the market cap past 2 SOL and keep it there for 5 minutes to mutate. Keep total buys under the raise target (the crank cannot read a graduated pool yet).</div></div>';
  $('bb').onclick=async function(){this.disabled=true;try{var s=await L.buyMore({signer:signer,mint:coin.mint,sol:+$('bs').value},say);say('bought '+s.join(' '))}catch(e){say('ERROR buy: '+e.message)}drawWallet();drawCoin()};
}
setInterval(function(){if(coin)drawCoin()},10000);
init();

})();

// Coins launched here (public list from the server), like a launchpad's front page.
(function(){
  var NAMES=['Base','Mutation I','Mutation II','Mutation III'];
  function esc(t){return String(t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function load(){
    var g=document.getElementById('coins');if(!g)return;
    fetch('/api/coins').then(function(r){return r.json()}).then(function(j){
      if(!j.coins.length){g.innerHTML='<div class="lmut">No coins yet. Be the first to launch one.</div>';return}
      g.innerHTML=j.coins.map(function(c){var bars='';for(var i=0;i<4;i++)bars+='<i class="'+(i<=c.stage?'on':'')+'"></i>';
        return '<a class="coin hud" target="_blank" rel="noopener" href="https://explorer.solana.com/address/'+esc(c.mint)+'?cluster=devnet"><b>'+esc(c.name)+'</b> <span class="lmut">$'+esc(c.symbol)+'</span><div class="stage">'+bars+'</div><div class="lmut">'+esc(NAMES[c.stage]||c.stage)+(c.cap!=null?' · cap '+Number(c.cap).toFixed(2)+' SOL':'')+'</div></a>'}).join('');
    }).catch(function(){g.innerHTML='<div class="lmut">Could not load coins.</div>'});
  }
  load();setInterval(load,15000);
})();
