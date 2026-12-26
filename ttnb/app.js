(function(){
'use strict';

/* ---------- utilidades ---------- */
var app=document.getElementById('app'), live=document.getElementById('live');
var $=function(s,r){return (r||document).querySelector(s)};
var esc=function(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var brl=function(n){return 'R$ '+n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})};
var MES=['jan.','fev.','mar.','abr.','mai.','jun.','jul.','ago.','set.','out.','nov.','dez.'];
function isoDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function todayISO(){return isoDate(new Date())}
function fmtDate(i){var p=i.split('-').map(Number);return p[2]+' '+MES[p[1]-1]+' '+p[0]}
function fmtTicketDate(i){var p=i.split('-').map(Number);return String(p[2]).padStart(2,'0')+' '+MES[p[1]-1].replace('.','').toUpperCase()+' '+p[0]}
function defaultDate(){var t=new Date();var tm=isoDate(new Date(t.getFullYear(),t.getMonth(),t.getDate()+1));var pref='2026-11-23';return tm>pref?tm:pref}
function mmss(ms){var s=Math.max(0,Math.ceil(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function wide(){return window.matchMedia&&window.matchMedia('(min-width:1024px)').matches}
function genId(){var h='ABCDEF0123456789',s='';for(var i=0;i<6;i++)s+=h[Math.floor(Math.random()*h.length)];return s}

/* armazenamento (com reserva em memória caso o navegador bloqueie) */
var mem={};
var store={
  get:function(k){try{var v=localStorage.getItem(k);if(v!==null)return v}catch(e){}return k in mem?mem[k]:null},
  set:function(k,v){mem[k]=v;try{localStorage.setItem(k,v)}catch(e){}},
  del:function(k){delete mem[k];try{localStorage.removeItem(k)}catch(e){}}
};
function getJSON(k,d){try{var v=store.get(k);return v?JSON.parse(v):d}catch(e){return d}}
function sha(s){
  try{return crypto.subtle.digest('SHA-256',new TextEncoder().encode('ttnb:'+s)).then(function(b){return Array.prototype.map.call(new Uint8Array(b),function(x){return x.toString(16).padStart(2,'0')}).join('')}).catch(function(){return 'plain:'+s})}
  catch(e){return Promise.resolve('plain:'+s)}
}
function users(){return getJSON('ttnb.users',[])}
function me(){var e=store.get('ttnb.session');return e?(users().filter(function(u){return u.email===e})[0]||null):null}
function ticketsOf(email){var all=getJSON('ttnb.tickets',{});return all[email]||[]}
function addTicket(email,t){var all=getJSON('ttnb.tickets',{});(all[email]=all[email]||[]).push(t);store.set('ttnb.tickets',JSON.stringify(all))}

/* ---------- Supabase (banco de dados e login). Sem a biblioteca/config, o site usa só o navegador ---------- */
var sb=null;
try{var cfg=window.TTNB_SUPABASE;if(cfg&&window.supabase&&cfg.url)sb=window.supabase.createClient(cfg.url,cfg.key)}catch(e){sb=null}
var METHOD_DB={'Pix':'pix','Cartão de crédito':'credito','Cartão de débito':'debito'};
var METHOD_UI={pix:'Pix',credito:'Cartão de crédito',debito:'Cartão de débito'};
function cacheUser(uid,name,email){var all=users().filter(function(x){return x.email!==email});all.push({uid:uid,name:name,email:email});store.set('ttnb.users',JSON.stringify(all));store.set('ttnb.session',email)}
function loadAccount(user){
  /* busca perfil e bilhetes do usuário no banco e guarda no cache local */
  var email=(user.email||'').toLowerCase();
  return sb.from('perfis').select('nome').eq('id',user.id).maybeSingle().then(function(r){
    var nome=(r.data&&r.data.nome)||(user.user_metadata&&user.user_metadata.nome)||email.split('@')[0];
    cacheUser(user.id,nome,email);
    return sb.from('bilhetes').select('*').eq('usuario_id',user.id).order('criado_em')
  }).then(function(r){
    var list=(r.data||[]).map(function(x){return {id:x.codigo,dest:x.destino,date:x.data_viagem,time:String(x.horario).slice(0,5),adults:x.adultos,op:opOf(x.destino,String(x.horario).slice(0,5)),total:Number(x.valor_total),method:METHOD_UI[x.pagamento]||x.pagamento,created:Date.parse(x.criado_em)}});
    var all=getJSON('ttnb.tickets',{});all[email]=list;store.set('ttnb.tickets',JSON.stringify(all))
  })
}
function dbSaveTicket(u,t){
  if(!sb||!u.uid)return;
  sb.from('bilhetes').insert({codigo:t.id,usuario_id:u.uid,destino:t.dest,data_viagem:t.date,horario:t.time,adultos:t.adults,valor_total:t.total,pagamento:METHOD_DB[t.method]||'pix'}).then(function(r){if(r.error&&window.console)console.warn('Erro ao salvar bilhete no banco:',r.error.message)})
}

/* ---------- dados ---------- */
var PRICE={mg:8,msp:152};
var DEST={
  mg:{name:'Mar Grande',code:'MG',mode:'Lancha / Cerca de 40 minutos',note:'Saída de embarcações a cada 30 min até as 18:00.'},
  msp:{name:'Morro de São Paulo',code:'MSP',mode:'Catamarã / Cerca de 2h30',note:'Os horários variam por operador e condição do mar.'}
};
function deps(d){
  if(d==='mg'){var a=[];for(var m=300;m<=1080;m+=30){var t=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');a.push({t:t,op:'Marina Socicam',st:t==='05:30'?'delay':'ok'})}return a}
  return [{t:'09:00',op:'Biotur',st:'ok'},{t:'10:30',op:'Ilha Bela',st:'delay'},{t:'14:30',op:'Biotur',st:'ok'}];
}
function opOf(dest,time){var f=deps(dest).filter(function(x){return x.t===time})[0];return f?f.op:'—'}
function defTime(d){return d==='mg'?'06:00':'09:00'}

/* estado da sessão de navegação */
var S={b:{dest:'mg',date:defaultDate(),time:'06:00',adults:1},flow:null,pix:null,done:null,last:null,cur:null,timers:[],open:Date.now()};

/* ---------- ícones ---------- */
var P={
  ship:'<path d="M12 2.5V7"/><path d="M8 7h8v5H8z"/><path d="M3 14l2.2 5.5h13.6L21 14l-9 2.6z"/><path d="M10.5 9.6h.01M13.5 9.6h.01"/>',
  burger:'<path d="M4 7h16M4 12h16M4 17h16"/>', close:'<path d="M6 6l12 12M18 6L6 18"/>',
  ur:'<path d="M7 17L17 7M8 7h9v9"/>', dn:'<path d="M12 5v14M6 13l6 6 6-6"/>',
  al:'<path d="M19 12H5M11 6l-6 6 6 6"/>', ar:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>', eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff:'<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a10 10 0 0 0 4.4-1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', bang:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
  hour:'<path d="M6 3h12M6 21h12M7 3v3.5L12 12l-5 5.5V21M17 3v3.5L12 12l5 5.5V21"/>',
  alarm:'<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.5 1.5M5 4L2.5 6.5M19 4l2.5 2.5"/>',
  timer:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>',
  swap:'<path d="M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4"/>',
  star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill="currentColor" stroke="none"/>'
};
function ic(n,s,c){s=s||20;return '<svg class="ic '+(c||'')+'" width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+P[n]+'</svg>'}
var PIXICON='<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="4.5" width="15" height="15" rx="3.2" transform="rotate(45 12 12)" fill="#47b5a6"/><rect x="9.6" y="9.6" width="4.8" height="4.8" rx="1" transform="rotate(45 12 12)" fill="var(--surface)"/></svg>';

/* ---------- ilustrações (no lugar das fotos do Figma) ---------- */
function svgURI(s){return 'data:image/svg+xml;utf8,'+encodeURIComponent(s)}
function rnd(seed){var s=seed;return function(){s=(s*16807)%2147483647;return s/2147483647}}
var IMG_HARBOR="img/inicio.jpg";
var IMG_BUILD="img/noticia-terminal.jpg";
var IMG_MARINA="img/noticia-marina.jpg";

/* ---------- QR ---------- */
function fallbackQR(text){
  var n=25,r=rnd(text.split('').reduce(function(a,c){return (a*31+c.charCodeAt(0))%2147483646},7)+1),d='';
  function finder(x,y){d+='M'+x+' '+y+'h7v7h-7z';}
  for(var y=0;y<n;y++)for(var x=0;x<n;x++){var inF=(x<8&&y<8)||(x>n-9&&y<8)||(x<8&&y>n-9);if(!inF&&r()>.52)d+='M'+x+' '+y+'h1v1h-1z'}
  finder(0,0);finder(n-7,0);finder(0,n-7);
  return '<svg viewBox="-2 -2 '+(n+4)+' '+(n+4)+'" role="img" aria-label="Código de exemplo" shape-rendering="crispEdges"><rect x="-2" y="-2" width="'+(n+4)+'" height="'+(n+4)+'" fill="#fff"/><path d="'+d+'" fill="#000"/><path d="M1 1h5v5h-5zM'+(n-6)+' 1h5v5h-5zM1 '+(n-6)+'h5v5h-5z" fill="#fff"/><path d="M2 2h3v3h-3zM'+(n-5)+' 2h3v3h-3zM2 '+(n-5)+'h3v3h-3z" fill="#000"/></svg>';
}
function qrSVG(text){
  try{
    if(typeof qrcode!=='function')throw 0;
    var q=qrcode(0,'M');q.addData(text);q.make();var n=q.getModuleCount(),d='';
    for(var r=0;r<n;r++)for(var c=0;c<n;c++)if(q.isDark(r,c))d+='M'+c+' '+r+'h1v1h-1z';
    return '<svg viewBox="-2 -2 '+(n+4)+' '+(n+4)+'" role="img" aria-label="QR code" shape-rendering="crispEdges"><rect x="-2" y="-2" width="'+(n+4)+'" height="'+(n+4)+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>';
  }catch(e){return fallbackQR(text)}
}

/* ---------- navegação ---------- */
function parse(){
  var h=(location.hash||'').replace(/^#/,'')||'inicio';
  if(h.indexOf('bilhete-')===0)return {r:'bilhete',id:h.slice(8),raw:h};
  return {r:h,raw:h};
}
function go(h){if(location.hash==='#'+h)render();else location.hash=h}
function clearTimers(){S.timers.forEach(clearInterval);S.timers=[]}
function every(fn,ms){S.timers.push(setInterval(fn,ms))}

var NAV=[['inicio','Início'],['horarios-mg','Passagens'],['filometro','Filômetro'],['clima','Previsão do tempo'],['noticias','Notícias e avisos'],['area','Área do passageiro']];
var BRAND='<a class="brand" href="#inicio" aria-label="Terminal Náutico da Bahia, ir para o início">'+ic('ship',26)+'<span><b>TERMINAL NÁUTICO</b><small>DA BAHIA - TTNB</small></span></a>';

function header(p){
  var mode=p.mode||'full',left='',right='';
  if(mode==='back'){left='<a class="m-back backlnk" href="#'+p.back+'">'+ic('al',16)+'<span>'+esc(p.backLabel)+'</span></a>';right='<span class="m-right deco" aria-hidden="true">'+ic('ship',26)+'</span>'}
  else if(mode==='menu'){right='<a class="m-right icobtn" href="#'+(S.last||'inicio')+'" aria-label="Fechar menu">'+ic('close',26)+'</a>'}
  else{right='<a class="m-right icobtn" href="#menu" aria-label="Abrir menu">'+ic('burger',28)+'</a>'}
  var nav='<nav class="dnav" aria-label="Principal">'+NAV.map(function(n){var cur=(p.nav===n[0]||(n[0]==='horarios-mg'&&p.nav==='passagens'))?' aria-current="page"':'';return '<a href="#'+n[0]+'"'+cur+'>'+n[1]+'</a>'}).join('')+'<a class="buy" href="#reserva" data-buy="mg">Comprar passagem</a></nav>';
  return '<header class="hdr" data-mode="'+mode+'"><div class="wrap hdr-in">'+left+BRAND+nav+right+'</div></header>';
}
function pg(inner,cls){return '<div class="wrap pg '+(cls||'')+'">'+inner+'</div>'}
function crumb(href,label){return '<a class="crumb" href="#'+href+'">'+ic('al',15)+'<span>'+esc(label)+'</span></a>'}

/* ---------- páginas ---------- */
var PAGES={};

PAGES.inicio=function(){return {nav:'inicio',live:'Início',html:
 '<div class="band-status"><div class="wrap"><a href="#aviso"><span>Situação das travessias: operação normal</span>'+ic('ur',14)+'</a></div></div>'+
 '<div class="wrap hero"><div class="hero-copy"><p class="eyebrow t">Maré em movimento</p>'+
 '<h1 class="lg">O caminho mais bonito começa <span class="teal">por aqui.</span></h1>'+
 '<p class="lead">Salvador, ilhas e litoral baiano: sua próxima travessia começa no mar.</p>'+
 '<div class="cta-row"><a class="btn" href="#reserva" data-buy="mg">Comprar passagem '+ic('ur',14)+'</a><a class="link" href="#horarios-mg">Ver horários '+ic('dn',14)+'</a></div></div>'+
 '<figure class="hero-img"><img src="'+IMG_HARBOR+'" alt="Vista aérea de barcos e píer no porto de Salvador"><figcaption class="rate"><span class="stars" aria-label="Avaliação 4,2 de 5">'+ic('star',14)+ic('star',14)+ic('star',14)+ic('star',14)+ic('star',14)+'<span style="margin-left:6px">4.2</span></span><span>7.908 avaliações</span></figcaption></figure></div>'+
 '<div class="band-dest"><div class="wrap"><p class="eyebrow">Escolha seu destino</p><div class="dest-row"><a href="#horarios-mg">Mar Grande '+ic('ur',14)+'</a><a href="#horarios-msp">Morro de São Paulo '+ic('ur',14)+'</a></div></div></div>'+
 '<div class="wrap fact"><h2>Uma conexão essencial para a Bahia.</h2><p>42 vagas - cerca de 300 mil passageiros/mês</p></div>'}};

function pHorarios(dest){
  var D=DEST[dest],list=deps(dest);
  var rows=list.map(function(d,i){
    return '<li class="dep"><div><div class="t">'+d.t+'</div>'+(i===0&&dest==='mg'?'<div class="sub">Primeira saída</div>':'')+'<div class="op">'+esc(d.op)+'</div></div>'+
    '<div class="r"><a class="btn-o" href="#reserva" data-buy="'+dest+'" data-time="'+d.t+'" aria-label="Comprar passagem das '+d.t+' para '+D.name+'">Comprar '+ic('ur',13)+'</a><span class="st '+d.st+'">'+(d.st==='ok'?'Normal':'Atraso / 15 min')+'</span></div></li>'}).join('');
  return {nav:'passagens',live:'Horários e travessias, '+D.name,html:pg(
   '<a class="back" href="#inicio">'+ic('al',15)+'<span>Voltar ao início</span></a><p class="eyebrow">Planeje sua viagem</p>'+
   '<h1>Horários &amp; <span class="teal">Travessias</span></h1>'+
   '<div class="status" role="status"><span class="dot">'+ic('ok',18)+'</span><div><b>Operação normal</b><span>Situação ilustrativa, confirmar antes da viagem.</span></div></div>'+
   '<div class="tabs" role="group" aria-label="Destino"><a href="#horarios-mg"'+(dest==='mg'?' aria-current="page"':'')+'>Mar Grande</a><a href="#horarios-msp"'+(dest==='msp'?' aria-current="page"':'')+'>Morro de São Paulo</a></div>'+
   '<div class="route"><h2>Salvador '+ic('swap',20)+' '+D.name+'</h2><p>'+D.mode+'</p></div><p class="eyebrow">Horários</p><ul class="deps">'+rows+'</ul><p class="note">'+D.note+'</p>','col wide')};
}
PAGES['horarios-mg']=function(){return pHorarios('mg')};
PAGES['horarios-msp']=function(){return pHorarios('msp')};
PAGES.horarios=function(){return {redirect:'horarios-mg'}};

PAGES.reserva=function(){
  var b=S.b,u=me(),list=deps(b.dest);
  if(!list.some(function(x){return x.t===b.time}))b.time=defTime(b.dest);
  var back='horarios-'+b.dest;
  var dopts=Object.keys(DEST).map(function(k){return '<option value="'+k+'"'+(k===b.dest?' selected':'')+'>'+DEST[k].name+'</option>'}).join('');
  var topts=list.map(function(x){return '<option value="'+x.t+'"'+(x.t===b.time?' selected':'')+'>'+x.t+'</option>'}).join('');
  return {mode:'back',back:back,backLabel:'Horários',nav:'passagens',live:'Reserva online. Onde vamos?',html:pg(
   crumb(back,'Horários')+'<p class="eyebrow">Reserva online</p><h1>Onde vamos?</h1>'+
   '<form id="fReserva" novalidate>'+
   '<span class="lbl">Trajeto</span><div class="field-box"><span>Salvador</span>'+ic('ar',20)+'<select id="dest" aria-label="Destino da viagem">'+dopts+'</select></div>'+
   '<div class="two"><div><label class="lbl" for="date">Data da viagem</label><input class="fld" id="date" type="date" min="'+todayISO()+'" value="'+b.date+'" required aria-describedby="dateErr"><p class="err" id="dateErr" role="alert" hidden></p></div>'+
   '<div><label class="lbl" for="time">Horário</label><select class="fld" id="time">'+topts+'</select></div></div>'+
   '<span class="lbl">Passageiros</span><div class="pax"><div><b>Adultos</b><span>A partir de 12 anos</span></div><div class="stepper"><button type="button" id="minus" aria-label="Diminuir passageiros">−</button><output id="n" aria-live="polite" aria-label="Quantidade de adultos">'+b.adults+'</output><button type="button" id="plus" aria-label="Aumentar passageiros">+</button></div></div>'+
   '<hr><div class="sum"><span>Valor por passageiro</span><b id="unit">'+brl(PRICE[b.dest])+'</b></div><div class="sum big"><span>Total estimado</span><b id="tot">'+brl(PRICE[b.dest]*b.adults)+'</b></div>'+
   '<div class="info">'+ic('info',18)+'<span>'+(u?'Você está identificado como '+esc(u.name.split(' ')[0])+'. Sua escolha será mantida até o pagamento.':'Para continuar, entre ou crie uma conta. Sua escolha será mantida.')+'</span></div>'+
   '<button class="btn block" type="submit">'+(u?'Revisar e pagar':'Continuar para identificação')+' '+ic('ur',15)+'</button></form>','col'),
   after:function(){
    $('#dest').addEventListener('change',function(e){S.b.dest=e.target.value;S.b.time=defTime(S.b.dest);render()});
    $('#time').addEventListener('change',function(e){S.b.time=e.target.value});
    $('#date').addEventListener('change',function(e){S.b.date=e.target.value;$('#dateErr').hidden=true;e.target.removeAttribute('aria-invalid')});
    function upd(){$('#n').textContent=S.b.adults;$('#tot').textContent=brl(PRICE[S.b.dest]*S.b.adults)}
    $('#minus').addEventListener('click',function(){if(S.b.adults>1){S.b.adults--;upd()}});
    $('#plus').addEventListener('click',function(){if(S.b.adults<10){S.b.adults++;upd()}});
    $('#fReserva').addEventListener('submit',function(e){e.preventDefault();
      var d=$('#date'),v=d.value,er=$('#dateErr');
      if(!v||v<todayISO()){er.textContent=!v?'Escolha a data da viagem.':'Escolha uma data a partir de hoje.';er.hidden=false;d.setAttribute('aria-invalid','true');d.focus();return}
      S.b.date=v;S.flow='compra';go(me()?'revisar':'entrar')})}};
};

function resumoReserva(){var b=S.b;return '<div class="card soft resume"><p class="eyebrow">Sua reserva</p><div class="rt">Salvador '+ic('ar',16)+' '+DEST[b.dest].name+'</div><span class="sm">'+fmtDate(b.date)+' / '+b.time+' / '+b.adults+(b.adults>1?' passageiros':' passageiro')+'</span></div>'}
function afterAuth(){var f=S.flow;S.flow=null;if(f==='compra')go('revisar');else go('area')}
function pwdField(id,label,auto,ph){return '<label class="lbl" for="'+id+'">'+label+'</label><div class="pwd"><input class="fld" id="'+id+'" type="password" autocomplete="'+auto+'" placeholder="'+ph+'" required><button type="button" data-eye="'+id+'" aria-label="Mostrar senha" aria-pressed="false">'+ic('eyeoff',20)+'</button></div>'}

PAGES.entrar=function(){
  var compra=S.flow==='compra';
  return {mode:'back',back:compra?'reserva':'inicio',backLabel:compra?'Reserva':'Início',live:'Entre na sua conta',html:pg(
   crumb(compra?'reserva':'inicio',compra?'Reserva':'Início')+'<div class="circ">'+ic('ur',22)+'</div><p class="eyebrow t">'+(compra?'Sua viagem continua aqui':'Área do passageiro')+'</p><h1>Entre na sua conta.</h1>'+
   '<p class="lead">'+(compra?'Identifique-se para guardar sua passagem e seguir para o pagamento.':'Identifique-se para acessar suas passagens e os dados da conta.')+'</p>'+(compra?resumoReserva():'')+
   '<form id="fLogin" novalidate><label class="lbl" for="email">E-mail</label><input class="fld" id="email" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" required>'+
   pwdField('pass','Senha','current-password','Digite sua senha')+
   '<div class="forgot"><a href="#esqueci-senha">Esqueci minha senha</a></div><p class="err" id="lErr" role="alert" hidden></p>'+
   '<button class="btn block" type="submit">Entrar e continuar '+ic('ar',15)+'</button></form>'+
   '<p class="sep">Ainda não tem conta?</p><a class="btn block ghost" href="#cadastro">Criar uma conta</a>','col'),
   after:function(){
    $('#fLogin').addEventListener('submit',function(e){e.preventDefault();
      var em=$('#email').value.trim().toLowerCase(),pw=$('#pass').value,er=$('#lErr');
      function fail(m,el){er.textContent=m;er.hidden=false;if(el){el.setAttribute('aria-invalid','true');el.focus()}}
      $('#email').removeAttribute('aria-invalid');$('#pass').removeAttribute('aria-invalid');er.hidden=true;
      if(!/^\S+@\S+\.\S+$/.test(em))return fail('Digite um e-mail válido.',$('#email'));
      if(!pw)return fail('Digite sua senha.',$('#pass'));
      if(sb){
        var bt=$('#fLogin button[type=submit]');bt.disabled=true;
        return sb.auth.signInWithPassword({email:em,password:pw}).then(function(r){
          if(r.error){bt.disabled=false;var m=/confirm/i.test(r.error.message)?'Confirme seu e-mail antes de entrar (veja sua caixa de entrada).':'E-mail ou senha incorretos. Tente de novo ou use "Esqueci minha senha".';return fail(m,$('#pass'))}
          return loadAccount(r.data.user).then(afterAuth)
        }).catch(function(){bt.disabled=false;fail('Não foi possível conectar. Verifique sua internet e tente de novo.')})
      }
      var u=users().filter(function(x){return x.email===em})[0];
      if(!u)return fail('Não encontramos uma conta com este e-mail. Confira o endereço ou crie uma conta.',$('#email'));
      sha(pw).then(function(h){if(u.h!==h)return fail('Senha incorreta. Tente de novo ou use "Esqueci minha senha".',$('#pass'));store.set('ttnb.session',em);afterAuth()})})}};
};

PAGES.cadastro=function(){
  var compra=S.flow==='compra';
  return {mode:'back',back:'inicio',backLabel:'Início',live:'Crie sua conta',html:pg(
   crumb('inicio','Início')+'<div class="circ">'+ic('plus',22)+'</div><p class="eyebrow t">Cadastro rápido</p><h1>Crie sua conta.</h1>'+
   '<p class="lead">'+(compra?'Falta pouco para garantir sua travessia.':'Falta pouco para acessar sua área do passageiro.')+'</p>'+(compra?resumoReserva():'')+
   '<form id="fCad" novalidate><label class="lbl" for="nome">Nome completo</label><input class="fld" id="nome" type="text" autocomplete="name" placeholder="Informe nome e sobrenome" required>'+
   '<p class="err" id="eNome" role="alert" hidden></p>'+
   '<label class="lbl" for="email">E-mail</label><input class="fld" id="email" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" required><p class="err" id="eEmail" role="alert" hidden></p>'+
   pwdField('pass','Senha','new-password','........')+'<p class="err" id="ePass" role="alert" hidden></p>'+
   '<label class="check"><input type="checkbox" id="terms"><span>Aceito os termos de uso e a política de privacidade.</span></label><p class="err" id="eTerms" role="alert" hidden></p>'+
   '<div style="height:14px"></div><button class="btn block" type="submit">Criar conta e continuar '+ic('ar',15)+'</button></form>'+
   '<p class="sep">Já tem conta?</p><a class="btn block ghost" href="#entrar">Entrar</a>','col'),
   after:function(){
    $('#fCad').addEventListener('submit',function(e){e.preventDefault();
      var nome=$('#nome').value.trim().replace(/\s+/g,' '),em=$('#email').value.trim().toLowerCase(),pw=$('#pass').value,ok=true,first=null;
      function set(id,eid,msg){var el=$('#'+id),er=$('#'+eid);if(msg){er.textContent=msg;er.hidden=false;if(el.type!=='checkbox')el.setAttribute('aria-invalid','true');ok=false;if(!first)first=el}else{er.hidden=true;if(el.removeAttribute)el.removeAttribute('aria-invalid')}}
      set('nome','eNome',nome.split(' ').length<2||nome.length<5?'Informe nome e sobrenome.':'');
      set('email','eEmail',!/^\S+@\S+\.\S+$/.test(em)?'Digite um e-mail válido.':(users().some(function(x){return x.email===em})?'Já existe uma conta com este e-mail. Entre para continuar.':''));
      set('pass','ePass',pw.length<6?'A senha precisa ter pelo menos 6 caracteres.':'');
      set('terms','eTerms',$('#terms').checked?'':'Aceite os termos para criar a conta.');
      if(!ok){first.focus();return}
      if(sb){
        var bt=$('#fCad button[type=submit]');bt.disabled=true;
        return sb.auth.signUp({email:em,password:pw,options:{data:{nome:nome}}}).then(function(r){
          if(r.error){bt.disabled=false;var dup=/registered|exists/i.test(r.error.message);set('email','eEmail',dup?'Já existe uma conta com este e-mail. Entre para continuar.':r.error.message);first.focus();return}
          if(!r.data.session){bt.disabled=false;set('email','eEmail','Conta criada, mas o Supabase pede confirmação por e-mail. Desative "Confirm email" em Authentication → Sign In / Providers → Email.');return}
          return sb.from('perfis').insert({id:r.data.user.id,nome:nome,email:em}).then(function(p){
            if(p.error&&window.console)console.warn('Erro ao salvar perfil:',p.error.message);
            cacheUser(r.data.user.id,nome,em);afterAuth()})
        }).catch(function(){bt.disabled=false;set('email','eEmail','Não foi possível conectar. Tente de novo.')})
      }
      sha(pw).then(function(h){var all=users();all.push({name:nome,email:em,h:h});store.set('ttnb.users',JSON.stringify(all));store.set('ttnb.session',em);afterAuth()})})}};
};

PAGES['esqueci-senha']=function(){return {mode:'back',back:'entrar',backLabel:'Entrar',live:'Recuperar senha',html:pg(
  crumb('entrar','Entrar')+'<div class="circ warm">'+ic('lock',22)+'</div><p class="eyebrow t">Recuperação de acesso</p><h1>Recupere sua senha.</h1>'+
  '<p class="lead">Informe o e-mail da sua conta e enviaremos as instruções para criar uma nova senha.</p>'+
  '<form id="fEsq" novalidate><label class="lbl" for="email">E-mail</label><input class="fld" id="email" type="email" inputmode="email" autocomplete="email" placeholder="voce@email.com" required><p class="err" id="eErr" role="alert" hidden></p>'+
  '<div style="height:18px"></div><button class="btn block" type="submit">Enviar instruções '+ic('ar',15)+'</button></form>'+
  '<div id="done" hidden><div class="info good" role="status">'+ic('ok',18)+'<span>Se existir uma conta com este e-mail, as instruções serão enviadas. Esta é uma simulação: nenhum e-mail é enviado de verdade.</span></div><a class="btn block ghost" href="#entrar">Voltar para entrar</a></div>','col'),
  after:function(){$('#fEsq').addEventListener('submit',function(e){e.preventDefault();var el=$('#email'),er=$('#eErr');
    if(!/^\S+@\S+\.\S+$/.test(el.value.trim())){er.textContent='Digite um e-mail válido.';er.hidden=false;el.setAttribute('aria-invalid','true');el.focus();return}
    this.hidden=true;$('#done').hidden=false;$('#done .info').focus&&0})}}};

function guardCompra(){if(!me())return {redirect:S.b?'entrar':'reserva'};return null}

PAGES.revisar=function(){
  var u=me();if(!u){S.flow='compra';return {redirect:'entrar'}}
  var b=S.b,tot=PRICE[b.dest]*b.adults;
  return {mode:'back',back:'reserva',backLabel:'Reserva',live:'Revise e pague',html:pg(
   crumb('reserva','Reserva')+'<p class="eyebrow">Reserva online</p><h1>Revise e pague.</h1>'+
   '<div class="card"><p class="eyebrow">Trajeto</p><div class="resume"><div class="rt">Salvador '+ic('ar',18)+' '+DEST[b.dest].name+'</div><span class="sm">'+fmtDate(b.date)+' / '+b.time+'</span><span class="sm">'+b.adults+(b.adults>1?' adultos':' adulto')+' / '+esc(opOf(b.dest,b.time))+'</span></div></div>'+
   '<div class="total"><span>Total da viagem</span><b>'+brl(tot)+'</b></div>'+
   '<div class="stack"><a class="opt" href="#pix">'+PIXICON+'<span><b>Pix</b><span>Confirmação imediata</span></span></a>'+
   '<a class="opt" href="#credito"><i class="cc red"></i><span><b>Cartão de crédito</b><span>Simulação sem cobrança</span></span></a>'+
   '<a class="opt" href="#debito"><i class="cc blue"></i><span><b>Cartão de débito</b><span>Simulação sem cobrança</span></span></a></div>'+
   '<div class="info neutral" style="margin-top:20px">'+ic('lock',18)+'<span>Escolha uma forma de pagamento para prosseguir.</span></div><p class="fine">Dados protegidos.</p>','col')};
};

function finalize(method){
  var u=me(),b=S.b,tot=PRICE[b.dest]*b.adults;
  var t={id:genId(),dest:b.dest,date:b.date,time:b.time,adults:b.adults,op:opOf(b.dest,b.time),total:tot,method:method,created:Date.now()};
  addTicket(u.email,t);dbSaveTicket(u,t);S.done={id:t.id,at:Date.now()};S.pix=null;
  S.b={dest:b.dest,date:defaultDate(),time:defTime(b.dest),adults:1};
  return t;
}
function copyText(txt,btn){
  var done=function(){var o=btn.textContent;btn.textContent='Copiado';setTimeout(function(){btn.textContent=o},1800)};
  function sel(){var c=btn.parentNode.querySelector('code');var r=document.createRange();r.selectNodeContents(c);var s=getSelection();s.removeAllRanges();s.addRange(r);btn.textContent='Selecionado';setTimeout(function(){btn.textContent='Copiar'},1800)}
  try{navigator.clipboard.writeText(txt).then(done,sel)}catch(e){sel()}
}

PAGES.pix=function(){
  var u=me();if(!u||!S.b){S.flow='compra';return {redirect:u?'reserva':'entrar'}}
  var b=S.b,tot=PRICE[b.dest]*b.adults;
  if(!S.pix)S.pix={deadline:Date.now()+15*60*1000,key:genId()};
  var amount=tot.toFixed(2);
  var payload='00020126580014BR.GOV.BCB.PIX0136ttnb-simulacao-'+S.pix.key.toLowerCase()+'5204000053039865406'+amount.replace('.','').padStart(4,'0')+'5802BR5925TERMINAL NAUTICO DA BAHIA6008SALVADOR62070503***6304'+S.pix.key.slice(0,4);
  return {mode:'back',back:'revisar',backLabel:'Pagamento',live:'Pix, aguardando pagamento',html:pg(
   crumb('revisar','Pagamento')+'<div class="center"><div class="circ warm lg">'+ic('hour',30)+'</div><p class="eyebrow t">Pix, aguardando pagamento</p><h1>Escaneie para pagar.</h1><p class="lead">Seu lugar fica reservado por 15 minutos enquanto o pagamento é concluído.</p></div>'+
   '<div class="qrbox"><div class="qr">'+qrSVG(payload)+'</div></div>'+
   '<div class="codebox"><code>'+esc(payload)+'</code><button type="button" id="copy">Copiar</button></div>'+
   '<div class="total" style="margin-top:16px"><span>Valor do Pix</span><b>'+brl(tot)+'</b></div>'+
   '<p class="expira">'+ic('alarm',18)+'<span>Expira em <span id="cd">'+mmss(S.pix.deadline-Date.now())+'</span></span></p>'+
   '<p class="fine" style="margin-top:0">Leia o QR code para efetuar o pagamento</p>'+
   '<p class="err center" id="exp" role="alert" hidden>O tempo da reserva terminou. Volte e refaça a reserva.</p>'+
   '<div style="height:14px"></div><button class="btn block" id="go" type="button">Ir para passagem</button>','col'),
   after:function(){
    $('#copy').addEventListener('click',function(){copyText(payload,this)});
    function tick(){var left=S.pix?S.pix.deadline-Date.now():0;$('#cd').textContent=mmss(left);if(left<=0){$('#exp').hidden=false;$('#go').disabled=true}}
    tick();every(tick,1000);
    $('#go').addEventListener('click',function(){var t=finalize('Pix');go('bilhete-'+t.id)})}};
};

function cardPage(kind){
  return function(){
    var u=me();if(!u||!S.b){S.flow='compra';return {redirect:u?'reserva':'entrar'}}
    var b=S.b,tot=PRICE[b.dest]*b.adults,cred=kind==='credito';
    var parc='';var max=cred?3:1;for(var i=1;i<=max;i++)parc+='<option value="'+i+'">'+i+'x de '+brl(tot/i)+' sem juros</option>';
    return {mode:'back',back:'revisar',backLabel:'Pagamento',live:cred?'Cartão de crédito':'Cartão de débito',html:pg(
     crumb('revisar','Pagamento')+'<h1>'+(cred?'Cartão de crédito.':'Cartão de débito.')+'</h1>'+
     '<div class="total"><span>Valor total</span><b>'+brl(tot)+'</b></div>'+
     '<form id="fCard" novalidate autocomplete="off">'+
     '<label class="lbl" for="cn">Nome impresso no cartão</label><input class="fld" id="cn" type="text" autocomplete="cc-name" placeholder="Informe o nome como consta no cartão"><p class="err" id="e1" role="alert" hidden></p>'+
     '<label class="lbl" for="cnum">Número do cartão</label><input class="fld" id="cnum" type="text" inputmode="numeric" autocomplete="cc-number" placeholder="0000 0000 0000 0000" maxlength="19"><p class="err" id="e2" role="alert" hidden></p>'+
     '<div class="two"><div><label class="lbl" for="cval">Validade</label><input class="fld" id="cval" type="text" inputmode="numeric" autocomplete="cc-exp" placeholder="MM / AA" maxlength="7"><p class="err" id="e3" role="alert" hidden></p></div>'+
     '<div><label class="lbl" for="ccvv">CVV</label><input class="fld" id="ccvv" type="password" inputmode="numeric" autocomplete="cc-csc" placeholder="•••" maxlength="4"><p class="err" id="e4" role="alert" hidden></p></div></div>'+
     '<label class="lbl" for="cpar">Parcelas</label><select class="fld" id="cpar"'+(cred?'':' disabled')+'>'+parc+'</select>'+
     '<div class="info neutral">'+ic('lock',18)+'<span>Política de privacidade e LGPD, dados não retidos.</span></div>'+
     '<button class="btn block" type="submit" id="pay">Efetuar pagamento '+ic('ar',15)+'</button></form>','col'),
     after:function(){
      $('#cnum').addEventListener('input',function(){var d=this.value.replace(/\D/g,'').slice(0,16);this.value=d.replace(/(.{4})/g,'$1 ').trim()});
      $('#cval').addEventListener('input',function(){var d=this.value.replace(/\D/g,'').slice(0,4);this.value=d.length>2?d.slice(0,2)+' / '+d.slice(2):d});
      $('#ccvv').addEventListener('input',function(){this.value=this.value.replace(/\D/g,'').slice(0,4)});
      $('#fCard').addEventListener('submit',function(e){e.preventDefault();
        var ok=true,first=null;
        function chk(id,eid,bad,msg){var el=$('#'+id),er=$('#'+eid);if(bad){er.textContent=msg;er.hidden=false;el.setAttribute('aria-invalid','true');ok=false;if(!first)first=el}else{er.hidden=true;el.removeAttribute('aria-invalid')}}
        var nm=$('#cn').value.trim(),num=$('#cnum').value.replace(/\D/g,''),v=$('#cval').value.replace(/\D/g,''),cv=$('#ccvv').value;
        chk('cn','e1',nm.length<3,'Informe o nome como consta no cartão.');
        chk('cnum','e2',num.length!==16,'Digite os 16 números do cartão.');
        var mm=parseInt(v.slice(0,2),10),yy=parseInt(v.slice(2),10),now=new Date(),cy=now.getFullYear()%100,cm=now.getMonth()+1;
        chk('cval','e3',v.length!==4||mm<1||mm>12||yy<cy||(yy===cy&&mm<cm),'Informe uma validade futura, como 08 / 29.');
        chk('ccvv','e4',cv.length<3,'Digite o CVV de 3 ou 4 números.');
        if(!ok){first.focus();return}
        var btn=$('#pay');btn.disabled=true;btn.textContent='Processando pagamento...';
        setTimeout(function(){finalize(cred?'Cartão de crédito':'Cartão de débito');go('concluido')},1100)})}};
  };
}
PAGES.credito=cardPage('credito');
PAGES.debito=cardPage('debito');

PAGES.concluido=function(){
  if(!S.done)return {redirect:me()?'area':'inicio'};
  return {mode:'back',back:'inicio',backLabel:'Início',live:'Pagamento concluído',html:pg(
   '<div class="center" style="padding-top:34px"><div class="circ lg" style="width:96px;height:96px">'+ic('ok',52)+'</div><h1>Pagamento concluído</h1><p class="lead">Prossiga para acessar sua passagem. Validade de 15 minutos até o embarque.</p>'+
   '<p class="expira">'+ic('alarm',18)+'<span>Expira em <span id="cd">'+mmss(15*60*1000-(Date.now()-S.done.at))+'</span></span></p></div>'+
   '<div style="height:18px"></div><a class="btn block" href="#bilhete-'+S.done.id+'">Ir para passagem</a>','col'),
   after:function(){every(function(){var el=$('#cd');if(el)el.textContent=mmss(15*60*1000-(Date.now()-S.done.at))},1000)}};
};

PAGES.bilhete=function(r){
  var u=me(),t=u?ticketsOf(u.email).filter(function(x){return x.id===r.id})[0]:null;
  if(!t)return {nav:'area',live:'Passagem não encontrada',html:pg('<div class="center" style="padding-top:30px"><div class="circ danger lg">'+ic('bang',30)+'</div><h1>Passagem não encontrada.</h1><p class="lead">'+(u?'Não achamos esta passagem na sua conta.':'Entre na sua conta para ver suas passagens.')+'</p><a class="btn block" href="#area">Ir para a área do passageiro</a></div>','col')};
  var D=DEST[t.dest],code='TTNB-'+t.id;
  return {nav:'area',live:'Seu bilhete está pronto',html:pg(
   '<div class="center"><div class="circ lg">'+ic('ok',32)+'</div><p class="eyebrow t">Pagamento autorizado</p><h1>Seu bilhete está pronto.</h1><p class="lead">Apresente o QR code da passagem no momento do embarque.</p></div>'+
   '<article class="ticket" aria-label="Bilhete '+code+'"><div class="t-top"><span>TERMINAL NÁUTICO</span><span>TTNB</span></div><hr class="t-dash">'+
   '<div class="t-route"><span class="code">SSA</span><span class="arr"></span><span class="code">'+D.code+'</span></div><div class="t-names"><span>Salvador</span><span>'+D.name+'</span></div>'+
   '<div class="t-grid"><div><small>DATA</small><b>'+fmtTicketDate(t.date)+'</b></div><div><small>EMBARQUE</small><b>'+t.time+'</b></div><div><small>PASSAGEIROS</small><b>'+t.adults+(t.adults>1?' ADULTOS':' ADULTO')+'</b></div><div><small>OPERADOR</small><b>'+esc(t.op.toUpperCase())+'</b></div></div>'+
   '<div class="t-qr"><div class="qr">'+qrSVG('TTNB|'+t.id+'|'+t.dest+'|'+t.date+'|'+t.time+'|'+t.adults)+'</div><small>'+code+' · QR PASSAGEM</small></div></article>'+
   '<a class="btn block" href="#inicio">Voltar ao início</a>','col')};
};

PAGES.filometro=function(){
  var pct=32,mins=Math.floor((Date.now()-S.open)/60000)+8;
  return {nav:'filometro',live:'Como está o movimento?',html:pg(
   '<a class="back" href="#inicio">'+ic('al',15)+'<span>Voltar ao início</span></a><p class="eyebrow">Acompanhe o terminal</p><h1>Como está o <span class="teal">movimento?</span></h1>'+
   '<section class="fil" aria-label="Nível de ocupação"><div class="gauge"><svg viewBox="0 0 200 110" aria-hidden="true"><path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="var(--track)" stroke-width="18" stroke-linecap="round" pathLength="100"/><path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="var(--ok)" stroke-width="18" stroke-linecap="round" pathLength="100" stroke-dasharray="'+pct+' 100"/></svg><div class="pct">'+pct+'%</div></div><p class="pct-l sm" style="margin-top:8px;letter-spacing:.07em;font-size:11px">NÍVEL DE OCUPAÇÃO</p>'+
   '<p class="mov"><i></i>MOVIMENTO TRANQUILO</p><h2>Um bom momento para embarcar.</h2><p class="t">O fluxo está leve. Chegue com antecedência para organizar seu embarque.</p>'+
   '<div class="wait"><div class="row"><span>ESPERA ESTIMADA</span><b>~ 15 <small style="font-weight:400;color:var(--muted)">min</small></b></div><div class="bar" role="img" aria-label="Espera estimada de 15 minutos"><i style="width:'+pct+'%"></i></div><span class="sm">Atualizada há '+mins+' min</span></div></section>'+
   '<div class="peak">'+ic('timer',22)+'<div><b>Horário de maior movimento</b><span>Geralmente por volta das 16:00.</span></div></div>'+
   '<p class="fine">Dados obtidos pelo sistema de bilhetagem e monitoramento CFTV</p>','col')};
};

var WX={
  sunc:'<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><circle cx="12" cy="12" r="6" fill="#f6a623"/><g stroke="#f6a623" stroke-width="2" stroke-linecap="round"><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M5 19l2-2"/></g><path d="M12 25a5 5 0 0 1 1-9.9A7 7 0 0 1 26.5 17 4 4 0 0 1 26 25z" fill="#dfe8ee"/></svg>',
  sun:'<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="7" fill="#f6a623"/><g stroke="#f6a623" stroke-width="2" stroke-linecap="round"><path d="M16 3v4M16 25v4M3 16h4M25 16h4M7 7l3 3M22 22l3 3M25 7l-3 3M7 25l3-3"/></g></svg>',
  cloudm:'<svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><path d="M21 5a8 8 0 1 0 6 13 7 7 0 0 1-6-13z" fill="#cdd9e2"/><path d="M8 27a5 5 0 0 1 1-9.9A7 7 0 0 1 22.5 19 4 4 0 0 1 22 27z" fill="#9db3c2"/></svg>'
};
PAGES.clima=function(){
  var hrs=[['15h','28°',WX.sunc],['16h','30°',WX.sun],['17h','30°',WX.sun],['18h','26°',WX.cloudm]];
  return {nav:'clima',live:'O tempo em Salvador',html:pg(
   '<a class="back" href="#inicio">'+ic('al',15)+'<span>Voltar ao início</span></a><p class="eyebrow">Condições na capital</p><h1>O tempo em <span class="teal">Salvador.</span></h1>'+
   '<section class="wx" aria-label="Tempo agora"><div class="top"><span>SALVADOR, BA</span><span>HOJE 14:00</span></div><div class="big">'+WX.sunc.replace('width="30" height="30"','width="56" height="56"')+'<b>28°</b></div><p class="desc">Parcialmente nublado</p>'+
   '<div class="mets"><div><small>VENTO</small><b>18 km/h</b></div><div><small>CHUVA</small><b>20%</b></div><div><small>SENSAÇÃO</small><b>31°C</b></div></div></section>'+
   '<section class="card hours" aria-label="Próximas horas"><div class="hd"><h3>Próximas horas</h3><span>HOJE</span></div><ul>'+hrs.map(function(h){return '<li><span>'+h[0]+'</span>'+h[2]+'<b>'+h[1]+'</b></li>'}).join('')+'</ul></section>'+
   '<div class="info neutral" style="margin-top:18px">'+ic('info',18)+'<span>Chuvas fortes e condições do mar podem alterar as travessias.</span></div>'+
   '<p class="fine">Dados disponibilizados pelo Instituto nacional de meteorologia (INMET)</p>','col')};
};

PAGES.noticias=function(){return {nav:'noticias',live:'Notícias e avisos',html:pg(
  '<p class="eyebrow">Fique por dentro</p><h1>Notícias &amp; <span class="teal">avisos.</span></h1>'+
  '<div class="news"><article class="nc"><img src="'+IMG_BUILD+'" alt="Fachada amarela do prédio do terminal, com tendas e árvores"><div class="b"><p class="eyebrow">Informação ao passageiro</p><h3>Consulte as condições da travessia antes de sair.</h3><a class="link" href="#aviso">Ver comunicado '+ic('ur',12)+'</a></div></article>'+
  '<article class="nc"><img src="'+IMG_MARINA+'" alt="Vista aérea da marina com barcos atracados"><div class="b"><p class="eyebrow">Dica de viagem</p><h3>Viaje preparado para o mar.</h3><a class="link" href="#horarios-mg">Planejar travessia '+ic('ur',12)+'</a></div></article></div>','wide-pg')};};

PAGES.aviso=function(){return {mode:'back',back:'horarios-mg',backLabel:'Horários',nav:'aviso',live:'Atualização operacional',html:pg(
  crumb('horarios-mg','Horários')+'<div class="circ danger">'+ic('bang',24)+'</div><p class="eyebrow" style="color:var(--danger);font-weight:700">Atualização operacional</p><h1>Travessias suspensas temporariamente.</h1>'+
  '<p class="lead">Devido às fortes chuvas e às condições do mar, as saídas entre Salvador e Morro de São Paulo estão suspensas até nova avaliação.</p>'+
  '<div class="kv"><span>ÚLTIMA ATUALIZAÇÃO</span><b>Hoje, 14:20</b></div>'+
  '<section class="todo"><h3>O que fazer agora?</h3><ul><li>Não se dirija ao embarque até nova atualização.</li><li>Entre em contato com a empresa onde comprou sua passagem.</li><li>Bilhetes e remarcações devem ser tratados com o operador.</li></ul></section>'+
  '<div class="card soft" style="margin:20px 0"><p class="eyebrow">Informações do terminal</p><p class="tel">(71) 3241-9783</p></div>'+
  '<a class="btn block ghost" href="#horarios-mg">Ver outras travessias</a>','col')};};

PAGES.area=function(){
  var u=me();if(!u){S.flow='area';return {redirect:'entrar'}}
  var all=ticketsOf(u.email).slice().sort(function(a,b){return (a.date+a.time)<(b.date+b.time)?-1:1}),today=todayISO();
  var nextIdx=-1;all.forEach(function(t,i){if(nextIdx<0&&t.date>=today)nextIdx=i});
  var cards=all.map(function(t,i){var past=t.date<today;return '<article class="card"><p class="eyebrow">'+(i===nextIdx?'Próxima viagem: ':'Viagem: ')+fmtTicketDate(t.date)+'</p><div class="rt">Salvador '+ic('ar',18)+' '+DEST[t.dest].name+'</div><span class="sm">'+t.time+' / '+t.adults+(t.adults>1?' adultos':' adulto')+'</span><div><span class="badge'+(past?' off':'')+'">'+(past?'ENCERRADA':'CONFIRMADA')+'</span></div><a class="link" href="#bilhete-'+t.id+'">Ver bilhete '+ic('ur',13)+'</a></article>'}).join('');
  var first=u.name.split(' ')[0];
  return {nav:'area',live:'Área do passageiro',html:pg(
   '<p class="eyebrow">Área do passageiro</p><h1>Olá, '+esc(first)+'.</h1><p class="lead" style="margin-bottom:0">Acompanhe suas passagens e dados da conta.</p>'+
   '<div class="area-grid"><div><div class="user"><span class="avatar" aria-hidden="true">'+esc(first.charAt(0).toUpperCase())+'</span><div><b>'+esc(u.name)+'</b><span>'+esc(u.email)+'</span></div></div>'+
   '<h2>Passagens</h2><div class="tk">'+(cards||'<div class="card soft"><p>Você ainda não tem passagens.</p><a class="link" href="#reserva" data-buy="mg">Comprar passagem '+ic('ur',13)+'</a></div>')+'</div></div>'+
   '<aside><h2 style="margin-top:6px">Acesso rápido</h2><ul class="quick"><li><a href="#horarios-mg"><span>Consultar horários</span>'+ic('ur',14)+'</a></li><li><a href="#filometro"><span>Ver filômetro</span>'+ic('ur',14)+'</a></li><li><a href="#clima"><span>Previsão do tempo</span>'+ic('ur',14)+'</a></li></ul>'+
   '<button class="btn block ghost" type="button" id="out">Sair da conta</button></aside></div>',''),
   after:function(){$('#out').addEventListener('click',function(){if(sb)sb.auth.signOut();store.del('ttnb.session');S.flow=null;go('inicio')})}};
};

PAGES.menu=function(){
  if(wide())return {redirect:'inicio'};
  var items=[['01','Início','inicio'],['02','Criar uma conta','cadastro','menu'],['03','Passagens','horarios-mg'],['04','Filômetro','filometro'],['05','Previsão do tempo','clima'],['06','Notícias e avisos','noticias'],['07','Área do passageiro','area'],['08','Atualização operacional','aviso']];
  return {mode:'menu',live:'Menu de navegação',html:pg('<p class="eyebrow">Navegação</p><ol class="menu-list">'+items.map(function(i){return '<li><a href="#'+i[2]+'"'+(i[3]?' data-flow="'+i[3]+'"':'')+'><span class="n">'+i[0]+'</span><span class="l">'+i[1]+'</span>'+ic('ur',16)+'</a></li>'}).join('')+'</ol>'+
   '<div class="card soft help"><p class="eyebrow">Precisa de ajuda?</p><p class="tel">(71) 3241-9783</p><p class="sm">Comércio - Salvador, BA</p></div><a class="btn block" href="#reserva" data-buy="mg">Comprar passagem '+ic('ur',14)+'</a>','col')};
};

/* ---------- renderização ---------- */
function render(){
  clearTimers();
  var r=parse();
  if(S.cur&&S.cur!=='menu')S.last=S.cur;
  S.cur=r.raw;
  var fn=PAGES[r.r]||PAGES.inicio,p=fn(r);
  if(p.redirect){S.cur=null;location.replace('#'+p.redirect);if(location.hash==='#'+p.redirect)render();return}
  app.innerHTML=header(p)+'<main id="main" tabindex="-1">'+p.html+'</main>';
  window.scrollTo(0,0);
  var m=document.getElementById('main');try{m.focus({preventScroll:true})}catch(e){}
  live.textContent=p.live||'';
  if(p.after)p.after();
}
window.addEventListener('hashchange',render);

/* cliques com comportamento extra */
document.addEventListener('click',function(e){
  var a=e.target.closest&&e.target.closest('[data-buy]');
  if(a){var d=a.getAttribute('data-buy'),t=a.getAttribute('data-time');S.b.dest=d;S.b.time=t||defTime(d)}
  var f=e.target.closest&&e.target.closest('[data-flow]');
  if(f)S.flow=f.getAttribute('data-flow');
  var eye=e.target.closest&&e.target.closest('[data-eye]');
  if(eye){var inp=document.getElementById(eye.getAttribute('data-eye')),show=inp.type==='password';inp.type=show?'text':'password';eye.setAttribute('aria-pressed',show?'true':'false');eye.setAttribute('aria-label',show?'Ocultar senha':'Mostrar senha');eye.innerHTML=ic(show?'eye':'eyeoff',20)}
});

if(window.matchMedia)try{window.matchMedia('(min-width:1024px)').addEventListener('change',function(){if(S.cur==='menu')go('inicio');else render()})}catch(e){}
if(sb){
  sb.auth.getSession().then(function(r){var s=r.data&&r.data.session;
    if(s)return loadAccount(s.user);store.del('ttnb.session')
  }).catch(function(){}).then(render)
}else render();
})();
