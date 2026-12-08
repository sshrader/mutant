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
// Trading sites a coin can be opened on right after launch (the mint goes on the end). Mainnet only: these sites cannot see devnet coins.
var SITES={gmgn:{name:'GMGN',url:'https://gmgn.ai/sol/token/'},padre:{name:'Padre',url:'https://trade.padre.gg/trade/solana/'},dexscreener:{name:'Dexscreener',url:'https://dexscreener.com/solana/'},birdeye:{name:'Birdeye',url:'https://birdeye.so/token/',tail:'?chain=solana'}};
// A tab opened during the Launch click (so the browser allows it) that says what it is waiting for. It is pointed at the site once the coin exists.
function waitingTab(symbol,site){
  var w=null;try{w=window.open('about:blank','_blank')}catch(e){}
  if(w){try{w.document.title='Waiting for $'+symbol;w.document.body.style.cssText='font:16px sans-serif;padding:24px';w.document.body.textContent='Waiting for $'+symbol+' to launch. Approve it in your wallet; this tab then opens '+SITES[site].name+'.'}catch(e2){}}
  return w}
function afterChoice(){var s=$('after');return s&&SITES[s.value]&&mainnet()?s.value:''}
function mainnet(){return cfg.network==='mainnet'}
// Texts and fields that depend on the network: mainnet has no airdrop, a fixed raise target and its own evolution path.
function applyNet(){
  var sub=$('launchsub'),raise=$('raise'),sel=$('pathsel'),note=$('pathnote'),af=$('after');
  if(af){
    if(mainnet()){var saved=ls('mutant.after');af.value=(saved===''||(saved&&SITES[saved]))?saved:'gmgn';af.onchange=function(){ls('mutant.after',af.value)}}
    else{af.value='';Array.prototype.forEach.call(af.options,function(o){if(o.value){o.disabled=true;o.textContent+=' (mainnet only)'}});if($('afternote'))$('afternote').textContent='These sites only show mainnet coins, so this is off on devnet.'}
  }
  if(cfg.paths&&cfg.paths.length&&sel){sel.innerHTML=cfg.paths.map(function(p){return '<option value="'+esc(p.id)+'">'+esc(p.name)+' (hold '+(p.holdSeconds>=120?Math.round(p.holdSeconds/60)+' min':p.holdSeconds+' s')+')</option>'}).join('');sel.value=cfg.defaultPath||sel.value}
  if(mainnet()){
    if(sub)sub.textContent='Connect your Solana wallet and launch from it: your wallet approves the launch and your first buy, and the server never sees a key. This is mainnet: it uses real SOL.';
    if(raise){raise.value=String(cfg.raiseSol);raise.readOnly=true}
    var p=(cfg.paths||[])[0];if(note)note.textContent='Every coin launches on the standard curve with a '+cfg.raiseSol+' SOL raise.'+(p?' It mutates at '+p.thresholds.slice(1).join(' / ')+' SOL market cap, and has to stay above each line for '+Math.round(p.holdSeconds/60)+' minutes.':'');
  }
}
async function drawWallet(){
  var w=$('w');if(!w)return;
  if(!L){w.innerHTML='<span class="warn">The launch code has not loaded. If this is a fresh deploy, the build may have failed.</span>';return}
  if(!addr){w.innerHTML=provider()?'<div class="lrow"><button type="button" class="p" id="cw">Connect wallet</button></div><div class="lmut">'+(mainnet()?'This is <b>mainnet</b>: real SOL. Launching from your main wallet puts its address on the coin.':'Use a wallet set to <b>devnet</b>. Launching from your main wallet puts its address on the coin.')+'</div>':'<span class="warn">No Solana wallet found in this browser. Install Phantom or Solflare.</span>';
    if($('cw'))$('cw').onclick=connect;updateGo();return}
  var bal=await L.balanceSol(addr).catch(function(){return null});
  var h='<div class="mono2"><b>'+esc(addr)+'</b></div><div>'+(bal===null?'balance unavailable':bal.toFixed(3)+' SOL')+'</div><div class="lrow">'+(mainnet()?'':'<button type="button" id="air">Airdrop 1 SOL</button>')+'<button type="button" id="ref">Refresh</button><button type="button" id="dis">Disconnect</button></div>'+
   (mainnet()?'':'<div class="lmut">Devnet SOL: the Airdrop button, or <a target="_blank" rel="noopener" href="https://faucet.solana.com">faucet.solana.com</a>. In Phantom set Settings, Developer Settings, Testnet Mode. About 1 SOL is plenty.</div>');
  if(!cfg.platform)h+='<div class="lrow"><button type="button" id="mkp">'+(platform?'Platform ready':'Set up the platform (site owner, once)')+'</button></div><div class="lmut">'+(platform?'Set <b>PLATFORM_ID='+esc(platform)+'</b> on the server so everyone launches under it. Until then it works for you only.':'No platform is set on the server yet. Creating one makes your wallet the platform admin and fee wallet.')+(cfg.platformAdmin&&addr!==cfg.platformAdmin?' <b class="bad">This is not the admin wallet ('+esc(cfg.platformAdmin.slice(0,4)+'…'+cfg.platformAdmin.slice(-4))+'). Connect that wallet to create the platform.</b>':'')+'</div>';
  w.innerHTML=h;showFees();
  if($('air'))$('air').onclick=async function(){this.disabled=true;try{await L.airdrop(addr,1);say('airdrop ok')}catch(e){say('ERROR airdrop: '+e.message+' (use the faucet link)')}drawWallet()};
  $('ref').onclick=drawWallet;
  $('dis').onclick=function(){window.MutantWallet.disconnect()};
  if($('mkp'))$('mkp').onclick=makePlatform;
  updateGo();
}
function connect(){return window.MutantWallet.connect()}
window.addEventListener('mutant-wallet',function(e){wallet=e.detail.wallet;addr=e.detail.addr;drawWallet()});
async function makePlatform(){
  this.disabled=true;
  try{var id=await L.createPlatform({admin:cfg.platformAdmin||undefined,wallet:wallet,user:addr,web:cfg.publicUrl||location.origin,img:(cfg.publicUrl||location.origin)+'/favicon.svg'},step);platform=id;say('PLATFORM_ID='+id)}
  catch(e){say('ERROR '+e.message)}drawWallet()}

// ---- the coin details form: logo drop zone, live preview, links ----
var imgFile=null,imgUrl=null,MAXIMG=3*1024*1024;
function formOk(){return !!($('name')&&$('name').value.trim()&&$('symbol').value.trim())}
function updateGo(){
  var g=$('go');if(!g)return;
  var why=busy?'Launching…':!addr?'Connect your wallet first.':!plat()?'The platform is not set up yet (see the wallet box).':!formOk()?'Add a name and a symbol.':'';
  g.disabled=!!why;var n=$('gonote');if(n){var buy=+($('buy')&&$('buy').value)||0;n.textContent=why||('You pay your first buy of '+buy+' SOL plus about 0.04 SOL in network fees.')}
}
function formErr(t){var e=$('formerr');if(e)e.textContent=t||''}
function setImage(f){
  if(!f){imgFile=null;if(imgUrl)URL.revokeObjectURL(imgUrl);imgUrl=null;$('img').value='';$('dropimg').hidden=true;$('dropx').hidden=true;$('drop').classList.remove('has');$('noimg').hidden=false;preview();return}
  if(!/^image\/(png|jpeg|gif|webp)$/.test(f.type)){formErr('That file is not a PNG, JPG, GIF or WEBP image.');return}
  if(f.size>MAXIMG){formErr('That image is '+(f.size/1048576).toFixed(1)+' MB. The limit is 3 MB.');return}
  formErr('');if(imgUrl)URL.revokeObjectURL(imgUrl);imgFile=f;imgUrl=URL.createObjectURL(f);
  $('dropimg').src=imgUrl;$('dropimg').hidden=false;$('dropx').hidden=false;$('drop').classList.add('has');$('noimg').hidden=true;preview();
}
function chip(label,url){var a=document.createElement('span');a.className='chip';a.textContent=label;return a}
function host(v){try{return new URL(/^https?:\/\//i.test(v)?v:'https://'+v).hostname.replace(/^www\./,'')}catch(e){return v}}
function preview(){
  var nm=$('name').value.trim(),sy=$('symbol').value.trim(),ds=$('desc').value.trim();
  $('pvname').textContent=nm||'Your coin';$('pvsym').textContent='$'+(sy||'SYMBOL');$('pvdesc').textContent=ds||'Your description shows here.';
  var im=$('pvimg');if(imgUrl){if(!im.querySelector('img')){im.textContent='';var i=document.createElement('img');i.alt='';im.appendChild(i)}im.querySelector('img').src=imgUrl}
  else if(!im.querySelector('svg')){im.innerHTML=window.__pvDefault||''}
  var ln=$('pvlinks');ln.textContent='';var w=$('website').value.trim(),t=$('twitter').value.trim(),g=$('telegram').value.trim();
  if(w)ln.appendChild(chip('Website · '+host(w)));if(t)ln.appendChild(chip('X'));if(g)ln.appendChild(chip('Telegram'));
  $('desccnt').textContent=$('desc').value.length+' / 500';updateGo();
}
function initForm(){
  if(!$('drop'))return;
  window.__pvDefault=$('pvimg').innerHTML;
  var d=$('drop');
  d.onclick=function(e){if(e.target===$('dropx'))return;$('img').click()};
  d.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();$('img').click()}};
  $('dropx').onclick=function(e){e.stopPropagation();setImage(null)};
  $('img').onchange=function(){if(this.files&&this.files[0])setImage(this.files[0])};
  ['dragenter','dragover'].forEach(function(n){d.addEventListener(n,function(e){e.preventDefault();d.classList.add('over')})});
  ['dragleave','drop'].forEach(function(n){d.addEventListener(n,function(e){e.preventDefault();d.classList.remove('over')})});
  d.addEventListener('drop',function(e){var f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)setImage(f)});
  // a file dropped beside the drop zone should not make the browser open it
  window.addEventListener('dragover',function(e){e.preventDefault()});window.addEventListener('drop',function(e){e.preventDefault()});
  $('symbol').addEventListener('input',function(){var p=this.selectionStart;this.value=this.value.toUpperCase().replace(/\s+/g,'');try{this.setSelectionRange(p,p)}catch(e){}});
  ['name','symbol','desc','website','twitter','telegram','buy'].forEach(function(id){$(id).addEventListener('input',function(){formErr('');preview()})});
  preview();
}
async function go(){
  var site=afterChoice(),tab=site?waitingTab($('symbol').value.trim()||'your coin',site):null; // before any await, while the click still counts
  busy=true;updateGo();$('formerr').textContent='';$('afterout').textContent='';
  try{
    say('Saving the coin details');
    var image='';var f=imgFile;
    if(f){if(f.size>3*1024*1024)throw new Error('Image is over 3 MB.');image=await new Promise(function(ok,no){var fr=new FileReader();fr.onload=function(){ok(fr.result)};fr.onerror=function(){no(new Error('Could not read the image'))};fr.readAsDataURL(f)})}
    var mr=await fetch('/api/metadata',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:$('name').value.trim(),symbol:$('symbol').value.trim(),description:$('desc').value.trim(),website:$('website').value.trim(),twitter:$('twitter').value.trim(),telegram:$('telegram').value.trim(),image:image})}),meta=await mr.json();
    if(!mr.ok)throw new Error(meta.error||'Could not save the coin details');
    var r=await L.launchToken({wallet:wallet,user:addr,platform:plat(),name:$('name').value.trim(),symbol:$('symbol').value.trim(),uri:meta.uri,raiseSol:mainnet()?cfg.raiseSol:+$('raise').value,buySol:+$('buy').value},step);
    say('LAUNCHED '+r.mint+'\nstart cap '+r.startCapSol.toFixed(3)+' SOL, raise target '+r.raiseTargetSol+' SOL'+(!mainnet()&&r.startCapSol>=2?'\nWARNING: start cap is at or above the first stage (2 SOL). Launch again with a smaller raise.':''));
    coin={mint:r.mint,pool:r.pool,name:$('name').value.trim(),symbol:$('symbol').value.trim(),pathId:$('pathsel').value,metaId:meta.id};ls('mutant.coin',JSON.stringify(coin));
    if(site){
      var to=SITES[site],gu=to.url+r.mint+(to.tail||''),opened=false;
      try{if(tab&&!tab.closed){try{tab.opener=null}catch(e7){}tab.location.href=gu;opened=true}}catch(e5){}
      tab=null;var a=document.createElement('a');a.className='btn';a.target='_blank';a.rel='noopener';a.href=gu;a.textContent=opened?to.name+' opened in a new tab. Open it again':'Open on '+to.name;$('afterout').appendChild(a);
      if(!opened){var n=document.createElement('span');n.className='lmut';n.textContent='Your browser blocked the tab (pop-ups). Press the button, and allow pop-ups for this site.';$('afterout').appendChild(n)}
      say(opened?'Opened '+to.name+' in a new tab. A brand-new coin can take a minute to show up there.':'Press the button to open '+to.name+'.');
    }
    var reg=await (await fetch('/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(coin)})).json();
    say(reg.ok?'the server is watching this coin'+(reg.founder?'\nThis is the FOUNDER coin.':''):'ERROR registering: '+reg.error);drawCoin();loadCoins();
  }catch(e){var em=e&&e.message||String(e);say('ERROR '+em);$('formerr').textContent=em}
  if(tab){try{tab.close()}catch(e6){}} // the launch did not happen: close the waiting tab
  busy=false;drawWallet()}
async function drawCoin(){
  var el=$('coin');if(!coin||!el)return;
  var id=coin.mint.slice(0,12),p=null;try{var r=await fetch('/api/progress/'+id);if(r.ok)p=await r.json()}catch(e){}
  var last=p&&p.samples&&p.samples[p.samples.length-1],st=p&&p.state?p.state.stage:0,bars='';for(var i=0;i<4;i++)bars+='<i class="'+(i<=st&&p?'on':'')+'"></i>';
  el.innerHTML='<div class="box hud lbox"><b>'+esc(coin.name)+' ($'+esc(coin.symbol)+')</b><div class="mono2 lmut">'+esc(coin.mint)+'</div><div class="stage">'+bars+'</div>'+
   (p&&p.state?'Stage <b>'+NAMES[st]+'</b> · cap '+(last?last.cap.toFixed(3):'?')+' SOL · liquidity '+(last?last.liquidity.toFixed(2):'?')+' SOL<br><span class="'+(p.lastError?'bad':'lmut')+'">'+esc(p.lastError||p.lastReason)+'</span>':'<span class="lmut">waiting for the first reading…</span>')+
   '<div class="lrow"><input id="bs" value="0.5" size="4" aria-label="SOL to buy"><button type="button" id="bb">Buy SOL of it</button><select id="sp" aria-label="Share to sell"><option value="25">25%</option><option value="50">50%</option><option value="100" selected>100%</option></select><button type="button" id="sb">Sell</button><span id="openin"></span><a class="lmut" href="/coin/'+esc(coin.mint)+'">coin page</a></div>'+
   '<div class="lmut">'+(mainnet()?'A coin mutates when its market cap crosses a stage line and stays above it for the hold time. Sell returns SOL to your wallet; it only works before the coin graduates, and evolution after graduation is not built yet.':'Buy to push the market cap past 2 SOL and keep it there for the hold time (60 s fast, 5 min test) to mutate. Keep total buys under the raise target (the crank cannot read a graduated pool yet). Sell returns SOL to your wallet; it only works before the coin graduates.')+'</div></div>';
  if(window.OpenIn)OpenIn.mount($('openin'),coin.mint,coin.pool);
  $('sb').onclick=async function(){if(!addr){say('Connect your wallet first');return}if(!confirm('Sell '+$('sp').value+'% of your tokens of this coin back to the curve?'))return;this.disabled=true;try{var s=await L.sellMore({wallet:wallet,user:addr,platform:plat(),mint:coin.mint,percent:+$('sp').value},step);say('sold '+s.join(' '))}catch(e){say('ERROR sell: '+(e&&e.message||e))}drawWallet();drawCoin()};
  $('bb').onclick=async function(){if(!addr){say('Connect your wallet first');return}this.disabled=true;try{var s=await L.buyMore({wallet:wallet,user:addr,platform:plat(),mint:coin.mint,sol:+$('bs').value},step);say('bought '+s.join(' '))}catch(e){say('ERROR buy: '+(e&&e.message||e))}drawWallet();drawCoin()};
}

function loadCoins(){
  var g=$('coins');if(!g)return;
  fetch('/api/coins').then(function(r){return r.json()}).then(function(j){
    if(!j.coins.length){g.innerHTML='<div class="lmut">No coins yet. Be the first to launch one.</div>';return}
    g.innerHTML=j.coins.map(function(c){var bars='';for(var i=0;i<4;i++)bars+='<i class="'+(i<=c.stage?'on':'')+'"></i>';
      var th=window.MutantGenome?'<div class="thumb">'+window.MutantGenome.creatureSvg(window.MutantGenome.genomeFromMint(c.mint,{founder:!!c.founder}),c.form||0)+'</div>':'';
      return '<a class="coin hud" href="/coin/'+esc(c.mint)+'">'+th+'<b>'+esc(c.name)+'</b> <span class="lmut">$'+esc(c.symbol)+'</span>'+(c.founder?' <span class="tag live">Founder</span>':'')+'<div class="stage">'+bars+'</div><div class="lmut">'+esc(NAMES[c.stage]||c.stage)+(c.cap!=null?' · cap '+Number(c.cap).toFixed(2)+' SOL':'')+'</div>'+(c.error?'<div class="bad" style="font-size:12px;margin-top:6px">'+esc(c.error)+'</div>':'')+'</a>'}).join('');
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
if($('go'))$('go').onclick=go;initForm();
function claimer(id,kind,fn){var b=$(id);if(!b)return;b.onclick=async function(){
  if(!addr){say('Connect your wallet first');return}
  if(!L||!L[fn]){say('ERROR the wallet code has not loaded');return}
  b.disabled=true;$('feeout').textContent='Working…';
  try{var r=await L[fn]({wallet:wallet,user:addr,platform:plat()},step);var t='Claimed. Your balance changed by '+(r.gainedSol>=0?'+':'')+r.gainedSol.toFixed(5)+' SOL after network fees.';$('feeout').textContent=t;say(t)}
  catch(e){var m=e&&e.message||String(e);$('feeout').textContent='Nothing was claimed: '+m;say('ERROR '+kind+' claim: '+m)}
  b.disabled=false;drawWallet();showFees()}}
// What is waiting in the fee vaults, shown before anything is claimed.
var sol=function(n){return n===0?'0':n<0.0001?'under 0.0001':n.toFixed(n<1?5:3)};
async function showFees(){
  var el=$('feeamt');if(!el)return;
  if(!addr){el.textContent='Connect a wallet to see what is waiting to be claimed.';return}
  if(!L||!L.feesAvailable){el.textContent='';return}
  el.textContent='Checking the fee vaults…';
  try{var f=await L.feesAvailable({user:addr,platform:plat()});
    el.innerHTML='Waiting for you as a creator: <b>'+sol(f.creatorSol)+' SOL</b>'+(f.platformSol!==undefined?' · Platform fees in the vault: <b>'+sol(f.platformSol)+' SOL</b> (only the platform fee wallet can claim these)':'')+'<br><span class="lmut">Fees build up as people trade and are only paid out when you claim. Amounts are read from the chain just now and are not refreshed on their own.</span><br><span class="lmut mono2">Vault detail: creator old address '+sol(f.creatorOld||0)+', new address '+sol(f.creatorNew||0)+(f.platformSol!==undefined?' · platform old '+sol(f.platformOld||0)+', new '+sol(f.platformNew||0):'')+'</span>'}
  catch(e){el.textContent='Could not read the fee vaults: '+(e&&e.message||e)}}
if($('feeref'))$('feeref').onclick=showFees;
claimer('cfee','creator','claimCreatorFees');claimer('pfee','platform','claimPlatformFees');
window.MutantConfig.then(function(c){cfg=c;applyNet()}).catch(function(){}).then(function(){
  var saved=ls('mutant.coin');if(saved){try{coin=JSON.parse(saved);drawCoin()}catch(e){}}
  var g=window.MutantWallet.get();wallet=g.wallet;addr=g.addr;drawWallet();
});
loadCoins();loadFeed();setInterval(loadCoins,15000);setInterval(loadFeed,15000);setInterval(function(){if(coin)drawCoin()},10000);
})();
