const $=id=>document.getElementById(id);
const K={t:'erp_it_is_takip_v2',a:'erp_it_ai_settings_v1',l:'erp_it_custom_logo_v1',d:'erp_it_design_v2',n:'erp_it_note_prefs_v1',fn:'erp_it_free_notes_v1',nc:'erp_it_note_cats_v1'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const getTodayISO=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10)};
const dayDiff=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5);
const ST={todo:'Yapılacak',doing:'Çalışılıyor',wait:'Top Karşıda',inbox:'Inbox',done:'Tamamlandı'};
const PL={1:'P1 - Kritik',2:'P2 - Önemli',3:'P3 - Hızlı Kazanım',4:'P4 - Bekleyen'};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){toast('Kayıt başarısız: tarayıcı depolaması dolu veya kapalı.');return false}};
const load=(k,d)=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}};

function copyTextFallback(text){
  if(navigator.clipboard&&navigator.clipboard.writeText){
    return navigator.clipboard.writeText(text).catch(()=>execCopy(text));
  }
  return execCopy(text);
}
function execCopy(text){
  return new Promise((res,rej)=>{
    const ta=document.createElement('textarea');
    ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();
    try{const ok=document.execCommand('copy');ta.remove();ok?res():rej()}catch(e){ta.remove();rej(e)}
  });
}

const INITIAL_TASKS=()=>[];

let tasks=load(K.t,null)||INITIAL_TASKS();
let freeNotes=load(K.fn,[]);
if(!Array.isArray(freeNotes))freeNotes=[];
const DEF_NOTE_CATS=['Genel','Toplantı','SQL & Teknik','ERP / Süreç','Analiz','Kişisel'];
let noteCats=load(K.nc,null);
if(!Array.isArray(noteCats)||!noteCats.length)noteCats=[...DEF_NOTE_CATS];
let noteCatFilter='__all',catAddAssignCurrent=false;
let tab='active',editId=null,chat=[],ctrl=null,mCb=null;
let drawerImgs={};
const persist=()=>save(K.t,tasks);
const persistNotes=()=>save(K.fn,freeNotes);
const persistNoteCats=()=>save(K.nc,noteCats);
const getNoteCat=n=>(n&&typeof n.cat==='string'&&n.cat.trim())?n.cat.trim():'Genel';
function syncNoteCats(){
  const clean=[];
  const seen=new Set();
  const pushCat=c=>{
    const v=String(c||'').trim();
    if(!v)return;
    const low=v.toLowerCase();
    if(!seen.has(low)){seen.add(low);clean.push(v)}
  };
  pushCat('Genel');
  noteCats.forEach(pushCat);
  freeNotes.forEach(n=>pushCat(getNoteCat(n)));
  noteCats=clean;
  persistNoteCats();
}
syncNoteCats();

/* ---------- Not İstatistik Yardımcıları ---------- */
function noteStats(txt,imgs){
  const s=String(txt||'');
  const trimmed=s.trim();
  const imgCount=imgs&&typeof imgs==='object'?Object.keys(imgs).length:0;
  if(!trimmed&&!imgCount)return{has:false,words:0,chars:0,lines:0,cbTotal:0,cbDone:0,imgCount:0};
  const lines=trimmed?s.replace(/\r\n/g,'\n').split('\n'):[];
  let cbTotal=0,cbDone=0;
  for(const l of lines){
    const m=l.match(/^\s*[-*]\s+\[([ xX])\]\s+/);
    if(m){cbTotal++;if(m[1].toLowerCase()==='x')cbDone++}
  }
  const cleanTxt=trimmed.replace(/!\[[^\]]*\]\([^)]+\)/g,'').trim();
  const words=cleanTxt?cleanTxt.split(/\s+/).filter(Boolean).length:0;
  return{has:true,words,chars:s.length,lines:lines.length,cbTotal,cbDone,imgCount};
}

/* ---------- Görsel Sıkıştırma & Yönetim Yardımcıları ---------- */
function getActiveImgsMap(target){
  if(target==='drawer')return drawerImgs;
  if(noteMode==='free'){
    const fn=freeNoteId&&freeNotes.find(x=>x.id===freeNoteId);
    if(!fn)return {};
    if(!fn.imgs||typeof fn.imgs!=='object')fn.imgs={};
    return fn.imgs;
  }
  if(noteFromDrawer)return drawerImgs;
  const t=noteId&&tasks.find(x=>x.id===noteId);
  if(!t)return {};
  if(!t.imgs||typeof t.imgs!=='object')t.imgs={};
  return t.imgs;
}
function compressImageFile(file){
  return new Promise((resolve,reject)=>{
    const fr=new FileReader();
    fr.onerror=()=>reject(new Error('read'));
    fr.onload=()=>{
      const img=new Image();
      img.onerror=()=>reject(new Error('img'));
      img.onload=()=>{
        try{
          const maxDim=1600;
          let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
          if(w>maxDim||h>maxDim){
            const ratio=Math.min(maxDim/w,maxDim/h);
            w=Math.max(1,Math.round(w*ratio));
            h=Math.max(1,Math.round(h*ratio));
          }
          const c=document.createElement('canvas');
          c.width=w;c.height=h;
          const ctx=c.getContext('2d');
          ctx.drawImage(img,0,0,w,h);
          let out=c.toDataURL('image/webp',0.82);
          if(!out||!out.startsWith('data:image/webp')){
            out=c.toDataURL('image/jpeg',0.84);
          }
          resolve(out);
        }catch(err){
          resolve(fr.result);
        }
      };
      img.src=fr.result;
    };
    fr.readAsDataURL(file);
  });
}
async function addImagesToTarget(fileList,target){
  const files=Array.from(fileList||[]).filter(f=>f&&f.type&&f.type.startsWith('image/'));
  if(!files.length)return;
  const imgsMap=getActiveImgsMap(target);
  const ta=$(target==='drawer'?'f_notes':'nm_text');
  let added=0;
  for(const f of files){
    try{
      const dataUrl=await compressImageFile(f);
      const id='img_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6);
      const cleanName=(f.name||'').replace(/\.[^.]+$/,'').replace(/[\[\]()]/g,'').trim();
      const label=cleanName||'Ekran Görüntüsü';
      imgsMap[id]=dataUrl;
      const snippet=`\n![${label}](img:${id})\n`;
      if(target==='note'){
        const isEdit=$('noteModal').dataset.view!=='read';
        if(isEdit&&ta){
          const s=ta.selectionStart,e=ta.selectionEnd,v=ta.value;
          ta.value=v.slice(0,s)+snippet+v.slice(e);
          ta.setSelectionRange(s+snippet.length,s+snippet.length);
        }else if(ta){
          ta.value=(ta.value?ta.value.replace(/\s+$/,'')+'\n':'')+snippet.trim()+'\n';
        }
      }else if(ta){
        const s=ta.selectionStart??ta.value.length,e=ta.selectionEnd??ta.value.length,v=ta.value;
        ta.value=v.slice(0,s)+snippet+v.slice(e);
        ta.setSelectionRange(s+snippet.length,s+snippet.length);
      }
      added++;
    }catch(err){
      toast('Görsel işlenemedi.');
    }
  }
  if(!added)return;
  if(target==='note'){
    renderNoteGallery();
    onNoteInput(true);
    renderNotePreview();
  }else{
    renderDrawerImgStrip();
  }
  toast(added>1?`${added} görsel nota eklendi.`:'Ekran görüntüsü nota eklendi.');
}
function triggerNoteImg(){$('nm_imgFile').click()}
function triggerDrawerImg(){$('f_imgFile').click()}
function handleImgInput(inp){
  if(inp.files&&inp.files.length)addImagesToTarget(inp.files,'note');
  inp.value='';
}
function handleDrawerImgInput(inp){
  if(inp.files&&inp.files.length)addImagesToTarget(inp.files,'drawer');
  inp.value='';
}
function insertExistingImgTag(imgId){
  mdInsert(`\n![Ekran Görüntüsü](img:${imgId})\n`);
}
function removeImgById(imgId,target,skipConfirm){
  const exec=()=>{
    const imgsMap=getActiveImgsMap(target);
    delete imgsMap[imgId];
    const re=new RegExp(`\\n?!\\[[^\\]]*\\]\\(img:${imgId}\\)\\n?`,'g');
    if(target==='note'){
      $('nm_text').value=$('nm_text').value.replace(re,'\n').replace(/^\n+/,'');
      renderNoteGallery();
      onNoteInput(true);
      renderNotePreview();
    }else{
      $('f_notes').value=$('f_notes').value.replace(re,'\n').replace(/^\n+/,'');
      renderDrawerImgStrip();
    }
    if(lbState.imgId===imgId)closeLightbox();
    toast('Görsel kaldırıldı.');
  };
  if(skipConfirm)exec();
  else mOpen('Bu görsel nottan kalıcı olarak silinecek. Emin misiniz?',exec);
}
function renderNoteGallery(){
  const g=$('nm_gallery');
  if(!g)return;
  const imgsMap=getActiveImgsMap('note');
  const keys=Object.keys(imgsMap);
  if(!keys.length){
    g.classList.add('hidden');
    g.innerHTML='';
    return;
  }
  g.classList.remove('hidden');
  g.innerHTML=`<span class="text-xs font-semibold shrink-0 flex items-center gap-1.5 mr-1" style="color:var(--muted)"><i data-lucide="images" style="width:14px;height:14px;color:var(--accent)"></i>${keys.length} görsel</span>`+
    keys.map((k,idx)=>`
      <div class="nm-gitem" onclick="openLightbox('img:${k}','Görsel #${idx+1}','note')" title="Büyütmek için tıkla">
        <img src="${imgsMap[k]}" alt="Görsel ${idx+1}">
        <div class="nm-gitem-acts" onclick="event.stopPropagation()">
          <button type="button" class="nm-gitem-btn" onclick="insertExistingImgTag('${k}')" title="Nota tekrar ekle"><i data-lucide="plus" style="width:12px;height:12px"></i></button>
          <button type="button" class="nm-gitem-btn del" onclick="removeImgById('${k}','note')" title="Sil"><i data-lucide="trash-2" style="width:11px;height:11px"></i></button>
        </div>
      </div>`).join('');
  lucide.createIcons();
}
function renderDrawerImgStrip(){
  const s=$('f_imgStrip');
  if(!s)return;
  const keys=Object.keys(drawerImgs||{});
  if(!keys.length){
    s.classList.add('hidden');
    s.innerHTML='';
    return;
  }
  s.classList.remove('hidden');
  s.innerHTML=keys.map((k,idx)=>`
    <div class="nm-gitem" onclick="openLightbox('img:${k}','Görsel #${idx+1}','drawer')" title="Büyütmek için tıkla">
      <img src="${drawerImgs[k]}" alt="Görsel ${idx+1}">
      <div class="nm-gitem-acts" onclick="event.stopPropagation()">
        <button type="button" class="nm-gitem-btn del" onclick="removeImgById('${k}','drawer')" title="Sil"><i data-lucide="trash-2" style="width:11px;height:11px"></i></button>
      </div>
    </div>`).join('');
  lucide.createIcons();
}

/* ---------- Lightbox ---------- */
let lbState={src:'',title:'',imgId:null,target:'note'};
function openLightbox(ref,title,target){
  let src=ref,imgId=null;
  if(ref.startsWith('img:')){
    imgId=ref.slice(4);
    const map=getActiveImgsMap(target||'note');
    src=map[imgId]||'';
  }
  if(!src){toast('Görsel bulunamadı.');return}
  lbState={src,title:title||'Ekran Görüntüsü',imgId,target:target||'note'};
  $('lb_img').src=src;
  $('lb_title').textContent=lbState.title;
  $('lb_delBtn').style.display=imgId?'':'none';
  $('imgLightbox').classList.add('open');
  lucide.createIcons();
}
function closeLightbox(){
  $('imgLightbox').classList.remove('open');
  $('lb_img').src='';
  lbState={src:'',title:'',imgId:null,target:'note'};
}
function downloadLightboxImg(){
  if(!lbState.src)return;
  const a=document.createElement('a');
  const ext=lbState.src.startsWith('data:image/webp')?'webp':(lbState.src.startsWith('data:image/png')?'png':'jpg');
  const safe=(lbState.title||'gorsel').replace(/[^a-zA-Z0-9_-]+/g,'-');
  a.href=lbState.src;
  a.download=`${safe}-${getTodayISO()}.${ext}`;
  a.click();
}
function deleteLightboxImg(){
  if(!lbState.imgId)return;
  removeImgById(lbState.imgId,lbState.target,false);
}

/* ---------- Tema ---------- */
const PACKS={
  'Atlas Koyu':{
    c:{bg:'#0B1118',card:'#121B26',bar:'#0E1621',head:'#121E2D',accent:'#14B8A6',accent2:'#F59E0B',border:'#1F2E40',text:'#F1F5F9'},
    l:{bg:'#F3F6FA',card:'#FFFFFF',border:'#DCE4EE',text:'#0F172A'}
  },
  'Kahve Dünyası':{
    c:{bg:'#5C1626',card:'#43101C',bar:'#005A43',head:'#005A43',accent:'#007A5B',accent2:'#ECCB46',border:'#752639',text:'#F8F1EC'},
    l:{bg:'#F8F5F0',card:'#FFFFFF',border:'#E5DDD0',text:'#231618'}
  },
  'Linear Gece':{
    c:{bg:'#0B0D14',card:'#131622',bar:'#101320',head:'#171C2E',accent:'#6366F1',accent2:'#A78BFA',border:'#232942',text:'#EEF2FF'},
    l:{bg:'#F4F5FB',card:'#FFFFFF',border:'#DFE3F2',text:'#111827'}
  },
  'Espresso & Altın':{
    c:{bg:'#16110E',card:'#211A16',bar:'#1B1410',head:'#2D211B',accent:'#C27849',accent2:'#E8B86D',border:'#3B2E26',text:'#F5EDE4'},
    l:{bg:'#FAF6F1',card:'#FFFFFF',border:'#E8DDD1',text:'#261B14'}
  },
  'Zümrüt Vadi':{
    c:{bg:'#091412',card:'#10201D',bar:'#0B1A17',head:'#122924',accent:'#10B981',accent2:'#34D399',border:'#1E3833',text:'#ECFDF5'},
    l:{bg:'#F1F8F5',card:'#FFFFFF',border:'#D3E6DF',text:'#0B221C'}
  },
  'Minimal Slate':{
    c:{bg:'#111317',card:'#181B21',bar:'#14171D',head:'#1C2028',accent:'#3B82F6',accent2:'#F59E0B',border:'#282D37',text:'#F3F4F6'},
    l:{bg:'#F6F7F9',card:'#FFFFFF',border:'#E2E6EC',text:'#181C24'}
  }
};
const CLB={bg:'Ana zemin',card:'Kart yüzeyi',bar:'Üst/alt bar',head:'Başlık şeridi',accent:'Ana vurgu',accent2:'İkincil/altın',border:'Kart kenarlığı',text:'Ana metin'};
const DEF_D={v:3,colors:{...PACKS['Atlas Koyu'].c},light:{...PACKS['Atlas Koyu'].l},title:'ERP & IT İş Takip Paneli',sub:'Önceliklendirme ve odak merkezi',sign:'Kahve Dünyası ERP & IT © 2026',pat:true,fx:true,r:12,den:'loose',mode:'dark'};
let D=load(K.d,{});if(D.v!==3)D={};D=Object.assign({},JSON.parse(JSON.stringify(DEF_D)),D);D.colors=Object.assign({},DEF_D.colors,D.colors||{});D.light=Object.assign({},DEF_D.light,D.light||{});
const cur=k=>(D.mode==='light'&&D.light[k])?D.light[k]:D.colors[k];

function applyDesign(){
  const r=document.documentElement,c=D.colors;r.dataset.mode=D.mode;r.dataset.fx=D.fx?'on':'off';
  for(const k of ['bar','head','accent','accent2'])r.style.setProperty('--'+k,c[k]);
  const sc=D.mode==='dark'?c:D.light;for(const k of ['bg','card','border','text'])r.style.setProperty('--'+k,sc[k]);
  r.style.setProperty('--r',D.r+'px');r.style.setProperty('--pat',D.pat?1:0);
  document.body.classList.toggle('compact',D.den==='tight');
  $('hTitle').textContent=D.title;$('hSub').textContent=D.sub;$('fSign').textContent=D.sign;
}
function buildStudio(){
  $('packs').innerHTML=Object.keys(PACKS).map(n=>{
    const p=PACKS[n].c;
    return `<button class="btn text-xs pack-btn" data-p="${esc(n)}"><span class="dots"><span class="dot" style="background:${p.bg}"></span><span class="dot" style="background:${p.accent}"></span><span class="dot" style="background:${p.accent2}"></span></span><span>${esc(n)}</span></button>`;
  }).join('');
  $('packs').querySelectorAll('button').forEach(b=>b.onclick=()=>{
    D.colors={...PACKS[b.dataset.p].c};D.light={...PACKS[b.dataset.p].l};
    save(K.d,D);applyDesign();buildStudio();toast('Tema uygulandı: '+b.dataset.p);
  });
  $('pickers').innerHTML=Object.keys(CLB).map(k=>`<label class="text-xs flex items-center gap-2 p-1.5 rounded-lg" style="background:var(--subtle);border:1px solid var(--border)"><span>${CLB[k]}</span><input type="color" style="width:32px;height:24px;padding:0;margin-left:auto;border:0;background:transparent;cursor:pointer" data-c="${k}" value="${cur(k)}"></label>`).join('');
  $('pickers').querySelectorAll('input').forEach(i=>i.oninput=()=>{(D.mode==='light'&&D.light[i.dataset.c]!==undefined?D.light:D.colors)[i.dataset.c]=i.value;save(K.d,D);applyDesign()});
  $('d_title').value=D.title;$('d_sub').value=D.sub;$('d_sign').value=D.sign;$('d_pat').checked=D.pat;$('d_fx').checked=D.fx;$('d_r').value=D.r;$('d_rv').textContent=D.r;$('d_den').value=D.den;
}
function dsgText(){D.title=$('d_title').value;D.sub=$('d_sub').value;D.sign=$('d_sign').value;D.pat=$('d_pat').checked;D.fx=$('d_fx').checked;D.r=+$('d_r').value;$('d_rv').textContent=D.r;D.den=$('d_den').value;save(K.d,D);applyDesign();render()}
function toggleMode(){D.mode=D.mode==='dark'?'light':'dark';save(K.d,D);applyDesign();buildStudio()}
function copyTheme(){
  const code=btoa(unescape(encodeURIComponent(JSON.stringify(D))));
  copyTextFallback(code).then(()=>toast('Tema kodu kopyalandı.')).catch(()=>showText(code));
}
function showText(t){mOpen('Tema kodu panoya kopyalanamadı. Aşağıdaki kodu elle kopyalayın:\n\n'+t.slice(0,200)+'…',()=>{})}
function pasteTheme(){mOpen('Tema kodunu panodan içe aktarmak için onaylayın.',async()=>{try{const t=await navigator.clipboard.readText();const o=JSON.parse(decodeURIComponent(escape(atob(t.trim()))));if(!o.colors)throw 0;D=Object.assign({},DEF_D,o,{v:3});save(K.d,D);applyDesign();buildStudio();render();toast('Tema içe aktarıldı.')}catch(e){toast('Geçersiz tema kodu veya pano erişimi reddedildi.')}})}
function resetDesign(){D=JSON.parse(JSON.stringify(DEF_D));save(K.d,D);applyDesign();buildStudio();render();toast('Varsayılan tasarıma dönüldü.')}

/* ---------- Logo ---------- */
function drawLogo(){const u=load(K.l,null);$('logo').innerHTML=u?`<img src="${u}" alt="Logo">`:'KD'}
$('logo').onclick=()=>$('logoFile').click();
$('logo').oncontextmenu=e=>{e.preventDefault();resetLogo()};
function setLogo(inp){const f=inp.files[0];if(!f)return;if(f.size>1.5e6){toast('Logo 1.5 MB\'tan küçük olmalı.');return}const fr=new FileReader();fr.onload=()=>{save(K.l,fr.result);drawLogo();toast('Logo güncellendi.')};fr.readAsDataURL(f);inp.value=''}
function resetLogo(){localStorage.removeItem(K.l);drawLogo();toast('Varsayılan logo geri yüklendi.')}

/* ---------- Liste ---------- */
const isActive=t=>t.st==='todo'||t.st==='doing';
const slaLate=t=>t.sla&&t.st!=='done'&&t.sla<getTodayISO();
function setTab(t,sys,pri,st){tab=t;$('fs').value=sys||'';$('fp').value=pri||'';$('fst').value=st||'';$('q').value='';render()}
function onStatusFilter(){
  const v=$('fst').value;
  if(v&&tab!=='all'){
    const ok=(tab==='active'?(v==='todo'||v==='doing'):tab===v);
    if(!ok)tab='all';
  }
  render();
}
function render(){
  const act=tasks.filter(isActive),p1=tasks.filter(t=>t.pri===1&&t.st!=='done'),wt=tasks.filter(t=>t.st==='wait'),ib=tasks.filter(t=>t.st==='inbox');
  $('kpis').innerHTML=[
    ['Aktif İşler',act.length,'activity',"setTab('active')"],
    ['P1 - Kritik',p1.length,'flame',"setTab('all','','1')"],
    ['Top Karşıda',wt.length,'hourglass',"setTab('wait')"],
    ['Gelen Kutusu',ib.length,'inbox',"setTab('inbox')"]
  ].map(k=>`<div class="card kpi" onclick="${k[3]}"><div class="flex justify-between items-center"><span class="text-xs font-semibold" style="color:var(--muted)">${k[0]}</span><span class="kpi-icon"><i data-lucide="${k[2]}" style="width:16px;height:16px"></i></span></div><div class="num mt-3" data-n="${k[1]}">0</div></div>`).join('');

  const stars=tasks.filter(t=>t.star&&t.st!=='done');
  $('t3c').textContent=`${stars.length}/3`;
  $('top3').innerHTML=stars.length?stars.map(t=>{
    const ns=noteStats(t.notes,t.imgs);
    const t3Badge=[ns.cbTotal?`${ns.cbDone}/${ns.cbTotal}`:(ns.words?'Not':''),ns.imgCount?`${ns.imgCount} görsel`:''].filter(Boolean).join(' · ')||'Not';
    return `
    <div class="card top3c">
      <div class="flex gap-1.5 flex-wrap items-center">
        ${badges(t)}
        <span class="mono b-id ml-auto">${esc(t.no)}</span>
      </div>
      <div class="font-display font-semibold text-sm mt-2.5 leading-snug cursor-pointer hover:underline" onclick="openTask('${t.id}')">${esc(t.title)}</div>
      <div class="text-xs mt-2.5 p-2.5 next flex items-start gap-1.5">
        <i data-lucide="corner-down-right" class="w-3.5 h-3.5 shrink-0 mt-0.5" style="color:var(--accent2)"></i>
        <span>${esc(t.next||'Sonraki adım girilmemiş')}</span>
      </div>
      <div class="text-xs mt-2.5 flex items-center gap-1.5" style="color:var(--muted)">
        <i data-lucide="user" class="w-3.5 h-3.5 shrink-0"></i>
        <span class="truncate">${esc(t.who||'Belirtilmemiş')}</span>
        ${ns.has?`<button type="button" class="badge b-note ml-auto" onclick="openNoteModal('${t.id}')" title="Tam ekran notları oku"><i data-lucide="book-open" style="width:11px;height:11px"></i>${t3Badge}</button>`:''}
      </div>
      <div class="flex gap-2 mt-auto pt-3">
        <button class="btn text-xs ${ns.has?'note-has':''}" onclick="openNoteModal('${t.id}')" title="${ns.has?'Notları tam ekran oku / düzenle':'Tam ekran not ekle'}"><i data-lucide="${ns.has?'book-open':'file-plus-2'}" style="width:14px"></i></button>
        <button class="btn text-xs flex-1" onclick="toggleStar('${t.id}')"><i data-lucide="star-off" style="width:14px"></i>Kaldır</button>
        <button class="btn btn-g text-xs flex-1" onclick="complete('${t.id}')"><i data-lucide="check" style="width:14px"></i>Tamamla</button>
      </div>
    </div>`;
  }).join(''):`<div class="card text-sm md:col-span-3 text-center py-6" style="border-style:dashed;background:var(--subtle);color:var(--muted)">Henüz sabitlenmiş iş yok. Önemli bir kaydın yıldızına tıklayarak günün odağına sabitleyebilirsin.</div>`;

  const defs=[['active','Aktif İşler',act.length],['wait','Top Karşıda',wt.length],['inbox','Gelen Kutusu',ib.length],['done','Tamamlananlar',tasks.filter(t=>t.st==='done').length],['all','Tümü',tasks.length]];
  $('tabs').innerHTML=defs.map(d=>`<div class="tab ${tab===d[0]?'on':''}" onclick="setTab('${d[0]}',$('fs').value,$('fp').value)">${d[1]}<span>${d[2]}</span></div>`).join('');

  const q=$('q').value.toLowerCase(),fs=$('fs').value,fp=$('fp').value,fst=$('fst').value;
  let L=tasks.filter(t=>tab==='all'||(tab==='active'?isActive(t):t.st===tab));
  if(fs)L=L.filter(t=>t.sys===fs);if(fp)L=L.filter(t=>String(t.pri)===fp);if(fst)L=L.filter(t=>t.st===fst);
  if(q)L=L.filter(t=>[t.no,t.title,t.who,t.next,t.notes,ST[t.st]].join(' ').toLowerCase().includes(q));
  L.sort((a,b)=>a.pri-b.pri||b.created.localeCompare(a.created));
  $('list').innerHTML=L.length?L.map(rowHTML).join(''):(!tasks.length
    ?`<div class="p-10 text-center flex flex-col items-center justify-center gap-3">
        <div class="w-12 h-12 rounded-2xl flex items-center justify-center" style="background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 26%,transparent)">
          <i data-lucide="layers" class="w-6 h-6"></i>
        </div>
        <div class="font-display font-bold text-base">Panel temiz, başlamaya hazır</div>
        <div class="text-xs max-w-md leading-relaxed" style="color:var(--muted)">Yukarıdaki alandan hızlıca Inbox'a kayıt atabilir veya yeni bir iş ekleyebilirsin.</div>
        <button class="btn btn-p mt-1" onclick="openTask()"><i data-lucide="plus"></i>İlk İşi Ekle</button>
      </div>`
    :`<div class="p-8 text-center text-sm" style="color:var(--muted)">Bu görünümde eşleşen kayıt yok. Filtreleri temizleyebilir veya yeni iş ekleyebilirsin.</div>`);
  updateHeaderNoteCount();
  countUp();lucide.createIcons();
}
function badges(t){
  return `<span class="badge p${t.pri}">${PL[t.pri].split(' ')[0]}</span><span class="badge b-sys">${esc(t.sys)}</span><span class="badge b-st">${ST[t.st]}</span>`;
}
function rowHTML(t){
  const age=dayDiff(t.created,getTodayISO());
  const ageTxt=t.st==='done'?'':(t.st==='wait'?`${age} gündür beklemede`:`${age} gündür açık`);
  const ns=noteStats(t.notes,t.imgs);
  const noteBadgeTxt=[ns.cbTotal?`${ns.cbDone}/${ns.cbTotal}`:(ns.words?`${ns.words} kelime`:''),ns.imgCount?`${ns.imgCount} görsel`:''].filter(Boolean).join(' · ');
  const noteBtn=`<button class="btn text-xs ${ns.has?'note-has':''}" onclick="openNoteModal('${t.id}')" title="${ns.has?'Notları tam ekran oku / düzenle':'Tam ekran detaylı not ekle'}"><i data-lucide="${ns.has?'book-open':'file-plus-2'}" style="width:14px"></i><span class="hidden sm:inline">${ns.has?'Notlar':'Not Ekle'}</span></button>`;
  const acts=t.st==='inbox'?noteBtn+[1,2,3,4].map(p=>`<button class="btn text-xs p${p}" onclick="classify('${t.id}',${p})">P${p}</button>`).join(''):
    t.st==='done'?`${noteBtn}<button class="btn text-xs" onclick="undo('${t.id}')"><i data-lucide="undo-2" style="width:14px"></i>Geri Al</button>`:
    `${noteBtn}<button class="btn text-xs" onclick="toggleStar('${t.id}')" title="Top 3"><i data-lucide="star" style="width:14px;${t.star?'fill:var(--accent2);color:var(--accent2)':''}"></i></button><button class="btn text-xs" onclick="complete('${t.id}')"><i data-lucide="check" style="width:14px"></i>Tamamla</button>`;
  return `<div class="row">
    <div class="flex-1 min-w-0">
      <div class="flex flex-wrap gap-1.5 items-center">
        ${badges(t)}
        <span class="mono b-id">${esc(t.no)}</span>${t.url?`<a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center hover:opacity-80" style="color:var(--accent)" title="Kaydı aç"><i data-lucide="external-link" style="width:14px;height:14px"></i></a>`:''}
        ${ns.has?`<button type="button" class="badge b-note" onclick="openNoteModal('${t.id}')" title="Tam ekran notları aç"><i data-lucide="file-text" style="width:11px;height:11px"></i>${noteBadgeTxt}</button>`:''}
        ${slaLate(t)?'<span class="badge sla"><span class="sla-dot"></span>SLA Geçti</span>':''}
        ${ageTxt?`<span class="text-xs" style="${age>=14&&t.st!=='done'?'color:var(--accent2);font-weight:700':'color:var(--muted)'}">${ageTxt}</span>`:''}
      </div>
      <div class="font-display font-semibold text-sm mt-1.5 cursor-pointer hover:underline" onclick="openTask('${t.id}')">${esc(t.title)}</div>
      <div class="text-xs mt-1 leading-relaxed" style="color:var(--muted)">${t.next?'Sonraki adım: '+esc(t.next):''}${t.who?(t.next?' · ':'')+esc(t.who):''}</div>
    </div>
    <div class="flex gap-1.5 flex-wrap justify-end shrink-0">${acts}</div>
  </div>`;
}
function toggleStar(id){const t=tasks.find(x=>x.id===id);if(!t.star&&tasks.filter(x=>x.star&&x.st!=='done').length>=3){toast('Günün Top 3 limiti doldu (3/3). Önce birini kaldırın.');return}t.star=!t.star;persist();render()}
function complete(id){const t=tasks.find(x=>x.id===id);t.st='done';t.star=false;persist();render();burst();toast('Tamamlandı: '+t.no)}
function undo(id){tasks.find(x=>x.id===id).st='todo';persist();render();toast('Kayıt Yapılacak durumuna alındı.')}
function classify(id,p){const t=tasks.find(x=>x.id===id);t.pri=p;t.st=p===4?'wait':'todo';persist();render();toast(`${t.no} → P${p}`)}
function quickInbox(){const v=$('qi').value.trim();if(!v){toast('Önce talebi yazın.');return}tasks.unshift({id:'t'+Date.now(),no:'INBOX',title:v,sys:'Diğer',pri:3,st:'inbox',who:'',next:'',notes:'',imgs:{},created:getTodayISO(),sla:'',star:false,url:''});$('qi').value='';persist();setTab('inbox');toast('Inbox\'a eklendi.')}

/* ---------- Tam Ekran Not Stüdyosu ---------- */
let NP=Object.assign({fs:16,width:'focus'},load(K.n,{}));
let noteMode='task',noteId=null,freeNoteId=null,noteFromDrawer=false,noteDirty=false,noteTimer=null,mdCodes=[];

function updateHeaderNoteCount(){
  const el=$('hdr_nc');
  if(!el)return;
  const n=freeNotes.length;
  el.textContent=n;
  el.classList.toggle('hidden',n===0);
}
function toggleNoteSidebar(force){
  const nm=$('noteModal');
  const next=typeof force==='boolean'?force:!nm.classList.contains('sb-open');
  nm.classList.toggle('sb-open',next);
  if(next)renderNoteSidebar();
}
function renderNoteCatChips(){
  const wrap=$('nm_catChips');
  if(!wrap)return;
  const counts={};
  for(const n of freeNotes){
    const c=getNoteCat(n);
    counts[c]=(counts[c]||0)+1;
  }
  const chips=[
    `<button type="button" class="nm-cat-chip ${noteCatFilter==='__all'?'on':''}" onclick="setNoteCatFilter(-1)"><span>Tümü</span><span class="nm-cat-cnt">${freeNotes.length}</span></button>`
  ];
  noteCats.forEach((c,i)=>{
    const cnt=counts[c]||0;
    const isOn=noteCatFilter===c;
    chips.push(`<span class="nm-cat-chip ${isOn?'on':''}" onclick="setNoteCatFilter(${i})" title="${esc(c)} kategorisindeki notları filtrele">
      <span class="truncate">${esc(c)}</span>
      ${cnt?`<span class="nm-cat-cnt">${cnt}</span>`:''}
      ${c!=='Genel'?`<button type="button" class="nm-cat-x" onclick="event.stopPropagation();deleteNoteCategory(${i})" title="Kategoriyi sil">×</button>`:''}
    </span>`);
  });
  chips.push(`<button type="button" class="nm-cat-chip" style="border-style:dashed;color:var(--accent)" onclick="toggleAddCatBox(true,false)" title="Yeni kategori ekle">+ Kategori</button>`);
  wrap.innerHTML=chips.join('');
}
function setNoteCatFilter(idx){
  noteCatFilter=idx===-1?'__all':(noteCats[idx]||'__all');
  renderNoteSidebar();
}
function toggleAddCatBox(open,assignCurrent=false){
  const row=$('nm_catAddRow'),inp=$('nm_catInp');
  if(!row||!inp)return;
  catAddAssignCurrent=!!assignCurrent;
  if(open){
    if(!$('noteModal').classList.contains('sb-open'))toggleNoteSidebar(true);
    row.classList.remove('hidden');
    inp.value='';
    setTimeout(()=>inp.focus(),20);
  }else{
    row.classList.add('hidden');
    catAddAssignCurrent=false;
  }
  lucide.createIcons();
}
function addNoteCategory(){
  const inp=$('nm_catInp');
  const val=(inp?.value||'').trim();
  if(!val){toast('Kategori adı boş olamaz.');return}
  let existing=noteCats.find(c=>c.toLowerCase()===val.toLowerCase());
  if(!existing){
    noteCats.push(val);
    persistNoteCats();
    existing=val;
    toast('Kategori eklendi: '+val);
  }else{
    toast('Bu kategori zaten mevcut.');
  }
  const assignNow=catAddAssignCurrent&&noteMode==='free'&&freeNoteId;
  toggleAddCatBox(false);
  if(assignNow){
    changeFreeNoteCat(existing);
  }else{
    noteCatFilter=existing;
    renderNoteSidebar();
    if(noteMode==='free'&&freeNoteId){
      const fn=freeNotes.find(x=>x.id===freeNoteId);
      if(fn)renderFreeNoteContext(fn);
    }
  }
}
function deleteNoteCategory(idx){
  const cat=noteCats[idx];
  if(!cat||cat==='Genel')return;
  const affected=freeNotes.filter(n=>getNoteCat(n)===cat).length;
  const msg=affected
    ?`"${cat}" kategorisi silinecek ve içindeki ${affected} not "Genel" kategorisine taşınacak. Emin misiniz?`
    :`"${cat}" kategorisi silinecek. Emin misiniz?`;
  mOpen(msg,()=>{
    if(affected){
      freeNotes.forEach(n=>{if(getNoteCat(n)===cat)n.cat='Genel'});
      persistNotes();
    }
    noteCats=noteCats.filter(c=>c!==cat);
    persistNoteCats();
    if(noteCatFilter===cat)noteCatFilter='__all';
    if(noteMode==='free'&&freeNoteId){
      const fn=freeNotes.find(x=>x.id===freeNoteId);
      if(fn){
        $('nm_badges').innerHTML=`<span class="badge b-sys">${esc(getNoteCat(fn))}</span>`;
        renderFreeNoteContext(fn);
      }
    }
    renderNoteSidebar();
    toast('Kategori silindi.');
  });
}
function changeFreeNoteCat(newCat){
  if(noteMode!=='free'||!freeNoteId)return;
  const fn=freeNotes.find(x=>x.id===freeNoteId);
  if(!fn)return;
  const cat=(newCat||'').trim()||'Genel';
  if(!noteCats.includes(cat)){noteCats.push(cat);persistNoteCats()}
  fn.cat=cat;
  fn.updated=new Date().toISOString();
  persistNotes();
  $('nm_badges').innerHTML=`<span class="badge b-sys">${esc(cat)}</span>`;
  renderFreeNoteContext(fn);
  if($('noteModal').classList.contains('sb-open'))renderNoteSidebar();
  toast('Kategori güncellendi: '+cat);
}
function renderNoteSidebar(){
  const list=$('nm_sbList');
  if(!list)return;
  renderNoteCatChips();
  const q=($('nm_sbSearch')?.value||'').trim().toLowerCase();
  const fns=freeNotes.filter(n=>{
    const c=getNoteCat(n);
    if(noteCatFilter!=='__all'&&c!==noteCatFilter)return false;
    return !q||[n.title,n.notes,c].join(' ').toLowerCase().includes(q);
  });
  const tks=tasks.filter(t=>!q||[t.no,t.title,t.notes].join(' ').toLowerCase().includes(q))
    .slice().sort((a,b)=>{
      const ah=noteStats(a.notes,a.imgs).has?1:0,bh=noteStats(b.notes,b.imgs).has?1:0;
      return bh-ah||a.pri-b.pri;
    });

  const fnHead=noteCatFilter==='__all'?'Serbest Notlar':`Serbest Notlar · ${noteCatFilter}`;
  let html=`<div class="nm-sb-sec"><span class="truncate">${esc(fnHead)}</span><span>${fns.length}</span></div>`;
  if(fns.length){
    html+=fns.map(n=>{
      const ns=noteStats(n.notes,n.imgs);
      const cat=getNoteCat(n);
      const active=noteMode==='free'&&freeNoteId===n.id;
      const meta=[n.created||'',ns.words?`${ns.words} kelime`:'',ns.imgCount?`${ns.imgCount} görsel`:''].filter(Boolean).join(' · ')||'Boş not';
      return `<div class="nm-sb-item ${active?'on':''}" onclick="openFreeNoteModal('${n.id}')">
        <i data-lucide="notebook-pen" class="w-4 h-4 shrink-0 mt-0.5" style="color:var(--accent)"></i>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5">
            <div class="text-xs font-semibold truncate">${esc(n.title||'Başlıksız Not')}</div>
          </div>
          <div class="flex items-center gap-1.5 flex-wrap mt-1">
            <span class="nm-sb-cat">${esc(cat)}</span>
            <span class="text-[11px] truncate" style="color:var(--muted)">${esc(meta)}</span>
          </div>
        </div>
        <button type="button" class="nm-sb-del" onclick="event.stopPropagation();deleteCurrentFreeNote('${n.id}')" title="Notu sil"><i data-lucide="trash-2" style="width:13px;height:13px"></i></button>
      </div>`;
    }).join('');
  }else{
    html+=`<div class="text-xs px-3 py-2" style="color:var(--muted)">${q||noteCatFilter!=='__all'?'Bu filtrede serbest not yok.':'Henüz serbest not yok. Yukarıdan oluşturabilirsin.'}</div>`;
  }

  html+=`<div class="nm-sb-sec mt-2"><span>İş Notları</span><span>${tks.length}</span></div>`;
  if(tks.length){
    html+=tks.map(t=>{
      const ns=noteStats(t.notes,t.imgs);
      const active=noteMode==='task'&&!noteFromDrawer&&noteId===t.id;
      const meta=[t.no,ns.cbTotal?`${ns.cbDone}/${ns.cbTotal}`:(ns.words?`${ns.words} kelime`:'Not yok'),ns.imgCount?`${ns.imgCount} görsel`:''].filter(Boolean).join(' · ');
      return `<div class="nm-sb-item ${active?'on':''}" onclick="openNoteModal('${t.id}',false,true)">
        <i data-lucide="${ns.has?'file-text':'file'}" class="w-4 h-4 shrink-0 mt-0.5" style="color:${ns.has?'var(--accent2)':'var(--muted)'}"></i>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-semibold truncate">${esc(t.title)}</div>
          <div class="text-[11px] truncate mt-0.5" style="color:var(--muted)">${esc(meta)}</div>
        </div>
      </div>`;
    }).join('');
  }else{
    html+=`<div class="text-xs px-3 py-2" style="color:var(--muted)">Eşleşen iş kaydı yok.</div>`;
  }

  list.innerHTML=html;
  lucide.createIcons();
}
function openNotesHub(){
  closeAll(true);
  noteCatFilter='__all';
  $('noteModal').classList.add('sb-open');
  if(freeNotes.length){
    openFreeNoteModal(freeNotes[0].id,false);
  }else{
    createFreeNote();
  }
}
function createFreeNote(){
  if(noteDirty)saveNoteNow(false);
  const now=new Date().toISOString();
  const cat=noteCatFilter!=='__all'?noteCatFilter:'Genel';
  const n={id:'fn'+Date.now(),title:'Yeni Not',cat,notes:'',imgs:{},created:getTodayISO(),updated:now};
  freeNotes.unshift(n);
  persistNotes();
  updateHeaderNoteCount();
  $('noteModal').classList.add('sb-open');
  openFreeNoteModal(n.id,true);
  setTimeout(()=>{const ti=$('nm_titleInp');if(ti){ti.focus();ti.select()}},30);
}
function openFreeNoteModal(id,forceEdit=false){
  if($('noteModal').classList.contains('open')&&noteDirty)saveNoteNow(false);
  const fn=freeNotes.find(x=>x.id===id);
  if(!fn){toast('Not bulunamadı.');return}
  noteMode='free';
  freeNoteId=fn.id;
  noteId=null;
  noteFromDrawer=false;
  applyNotePrefs();
  const cat=getNoteCat(fn);
  $('nm_badges').innerHTML=`<span class="badge b-sys">${esc(cat)}</span>`;
  $('nm_no').classList.add('hidden');
  $('nm_title').classList.add('hidden');
  $('nm_titleInp').classList.remove('hidden');
  $('nm_titleInp').value=fn.title||'';
  $('nm_delNoteBtn').classList.remove('hidden');
  const raw=fn.notes||'';
  $('nm_text').value=raw;
  noteDirty=false;
  updateNoteStatus('Kaydedildi');
  renderFreeNoteContext(fn);
  updateNoteStats(raw);
  renderNoteGallery();
  renderNotePreview();
  $('noteModal').classList.add('open');
  document.body.style.overflow='hidden';
  if($('noteModal').classList.contains('sb-open'))renderNoteSidebar();
  const hasContent=raw.trim()||Object.keys(fn.imgs||{}).length>0;
  setNoteView(forceEdit||!hasContent?'edit':'read');
  lucide.createIcons();
}
function renderFreeNoteContext(fn){
  const curCat=getNoteCat(fn);
  const opts=noteCats.map(c=>`<option value="${esc(c)}" ${c===curCat?'selected':''}>${esc(c)}</option>`).join('');
  const parts=[
    `<span class="flex items-center gap-1.5">
      <i data-lucide="folder" style="width:13px;height:13px;color:var(--accent)"></i>
      <span>Kategori:</span>
      <select class="nm-cat-sel" onchange="changeFreeNoteCat(this.value)" title="Not kategorisini değiştir">${opts}</select>
      <button type="button" class="btn text-xs" style="padding:3px 7px" onclick="toggleAddCatBox(true,true)" title="Yeni kategori oluştur ve bu nota ata"><i data-lucide="folder-plus" style="width:13px;height:13px"></i></button>
    </span>`,
    `<span class="flex items-center gap-1.5"><i data-lucide="calendar" style="width:13px;height:13px"></i>Oluşturulma: ${esc(fn.created||getTodayISO())}</span>`,
    `<button type="button" class="btn text-xs ml-auto" style="padding:3px 9px" onclick="convertFreeNoteToTask()"><i data-lucide="arrow-up-right" style="width:12px;height:12px"></i>İşe Dönüştür</button>`
  ];
  $('nm_ctx').innerHTML=parts.join('');
  $('nm_ctx').style.display='flex';
  lucide.createIcons();
}
function onFreeNoteTitleInput(){
  if(noteMode!=='free'||!freeNoteId)return;
  const fn=freeNotes.find(x=>x.id===freeNoteId);
  if(!fn)return;
  fn.title=$('nm_titleInp').value;
  fn.updated=new Date().toISOString();
  noteDirty=true;
  if(noteTimer)clearTimeout(noteTimer);
  updateNoteStatus('Kaydediliyor…');
  noteTimer=setTimeout(()=>saveNoteNow(false),450);
  if($('noteModal').classList.contains('sb-open'))renderNoteSidebar();
}
function deleteCurrentFreeNote(targetId){
  const id=targetId||freeNoteId;
  if(!id)return;
  mOpen('Bu serbest not kalıcı olarak silinecek. Emin misiniz?',()=>{
    freeNotes=freeNotes.filter(x=>x.id!==id);
    persistNotes();
    updateHeaderNoteCount();
    if(noteMode==='free'&&freeNoteId===id){
      noteDirty=false;
      if(freeNotes.length){
        openFreeNoteModal(freeNotes[0].id,false);
      }else{
        freeNoteId=null;
        closeNoteModal(true);
      }
    }else if($('noteModal').classList.contains('sb-open')){
      renderNoteSidebar();
    }
    toast('Serbest not silindi.');
  });
}
function convertFreeNoteToTask(){
  if(noteMode!=='free'||!freeNoteId)return;
  saveNoteNow(false);
  const fn=freeNotes.find(x=>x.id===freeNoteId);
  if(!fn)return;
  const cat=getNoteCat(fn);
  const sys=/analiz|toplantı/i.test(cat)?'Analiz/Toplantı':'Diğer';
  const newTask={
    id:'t'+Date.now(),
    no:'NOT',
    title:(fn.title||'').trim()||'Not Kaydı',
    sys,
    pri:3,
    st:'todo',
    who:'',
    next:'',
    notes:fn.notes||'',
    imgs:fn.imgs&&typeof fn.imgs==='object'?{...fn.imgs}:{},
    created:getTodayISO(),
    sla:'',
    star:false,
    url:''
  };
  tasks.unshift(newTask);
  persist();
  render();
  openNoteModal(newTask.id,false,true);
  toast('Not yeni bir iş kaydına dönüştürüldü.');
}

function applyNotePrefs(){
  document.documentElement.style.setProperty('--nm-fs',NP.fs+'px');
  $('noteModal').dataset.width=NP.width;
  $('nm_fsLbl').textContent=NP.fs+'px';
  const wb=$('nm_wbtn');
  if(wb)wb.title=NP.width==='focus'?'Geniş görünüme geç':'Odak genişliğine geç';
}
function stepNoteFont(delta){
  NP.fs=Math.max(13,Math.min(22,NP.fs+delta));
  save(K.n,NP);applyNotePrefs();
}
function toggleNoteWidth(){
  NP.width=NP.width==='focus'?'wide':'focus';
  save(K.n,NP);applyNotePrefs();
}
function setNoteView(v){
  if(v==='split'&&innerWidth<=900)v='edit';
  $('noteModal').dataset.view=v;
  ['read','split','edit'].forEach(m=>{const b=$('nm_v_'+m);if(b)b.classList.toggle('on',m===v)});
  if(v==='read'||v==='split')renderNotePreview();
  if(v==='edit'||v==='split')setTimeout(()=>$('nm_text').focus(),20);
}
function getNoteContextTask(){
  if(noteMode==='free'){
    const fn=freeNotes.find(x=>x.id===freeNoteId);
    if(!fn)return null;
    return {
      id:fn.id,
      no:'NOT',
      title:(fn.title||'').trim()||'Başlıksız Not',
      sys:'Not',
      pri:3,
      st:'todo',
      who:'',
      url:'',
      sla:'',
      next:'',
      imgs:fn.imgs||{}
    };
  }
  if(noteFromDrawer){
    return {
      id:editId,
      no:$('f_no').value.trim()||'TASLAK',
      title:$('f_title').value.trim()||'Başlıksız İş',
      sys:$('f_sys').value,
      pri:+$('f_pri').value,
      st:$('f_st').value,
      who:$('f_who').value.trim(),
      url:$('f_url').value.trim(),
      sla:$('f_sla').value,
      next:$('f_next').value.trim(),
      imgs:drawerImgs
    };
  }
  return tasks.find(x=>x.id===noteId);
}
function openNoteModal(id,fromDrawer=false,keepSidebar=false){
  if($('noteModal').classList.contains('open')&&noteDirty)saveNoteNow(false);
  noteMode='task';
  freeNoteId=null;
  noteId=id||null;
  noteFromDrawer=!!fromDrawer;
  const t=getNoteContextTask();
  if(!t){toast('Kayıt bulunamadı.');return}
  if(!fromDrawer&&!keepSidebar)closeAll(true);
  if(!keepSidebar)$('noteModal').classList.remove('sb-open');
  applyNotePrefs();
  $('nm_badges').innerHTML=badges(t);
  $('nm_no').classList.remove('hidden');
  $('nm_no').textContent=t.no||'KAYITSIZ';
  $('nm_title').classList.remove('hidden');
  $('nm_title').textContent=t.title||'Başlıksız İş';
  $('nm_titleInp').classList.add('hidden');
  $('nm_delNoteBtn').classList.add('hidden');
  const raw=fromDrawer?$('f_notes').value:(t.notes||'');
  $('nm_text').value=raw;
  noteDirty=false;
  updateNoteStatus(noteFromDrawer&&!editId?'Taslak (Çekmeceden kaydedilir)':'Kaydedildi');
  renderNoteContext(t);
  updateNoteStats(raw);
  renderNoteGallery();
  renderNotePreview();
  $('noteModal').classList.add('open');
  document.body.style.overflow='hidden';
  if($('noteModal').classList.contains('sb-open'))renderNoteSidebar();
  setNoteView((raw.trim()||Object.keys(getActiveImgsMap('note')).length)?'read':'edit');
  lucide.createIcons();
}
function openNoteFromDrawer(){openNoteModal(editId,true)}
function renderNoteContext(t){
  const parts=[];
  if(t.next)parts.push(`<span class="flex items-center gap-1.5"><i data-lucide="corner-down-right" style="width:13px;height:13px;color:var(--accent2)"></i><strong style="color:var(--text)">Sonraki adım:</strong> ${esc(t.next)}</span>`);
  if(t.who)parts.push(`<span class="flex items-center gap-1.5"><i data-lucide="user" style="width:13px;height:13px"></i>${esc(t.who)}</span>`);
  if(t.sla){
    const late=t.st!=='done'&&t.sla<getTodayISO();
    parts.push(`<span class="flex items-center gap-1.5" style="${late?'color:#FB7185;font-weight:600':''}"><i data-lucide="calendar" style="width:13px;height:13px"></i>SLA: ${esc(t.sla)}${late?' (Geçti)':''}</span>`);
  }
  if(t.url)parts.push(`<a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 hover:underline" style="color:var(--accent)"><i data-lucide="external-link" style="width:13px;height:13px"></i>Kaydı Aç</a>`);
  if(!noteFromDrawer&&t.id){
    parts.push(`<button type="button" class="btn text-xs ml-auto" style="padding:3px 9px" onclick="openTaskFromNote()"><i data-lucide="sliders-horizontal" style="width:12px;height:12px"></i>İş Detayını Düzenle</button>`);
  }
  $('nm_ctx').innerHTML=parts.join('');
  $('nm_ctx').style.display=parts.length?'flex':'none';
}
function openTaskFromNote(){
  const id=noteId;
  saveNoteNow(false);
  closeNoteModal(true);
  if(id)openTask(id);
}
function updateNoteStatus(txt){
  const el=$('nm_status');
  if(el)el.textContent=txt;
}
function updateNoteStats(txt){
  const ns=noteStats(txt,getActiveImgsMap('note'));
  $('nm_stats').innerHTML=[
    `<span>${ns.words} kelime</span>`,
    `<span>${ns.chars} karakter</span>`,
    `<span>${ns.lines} satır</span>`,
    ns.imgCount?`<span style="color:var(--accent2);font-weight:600">${ns.imgCount} görsel</span>`:'',
    ns.cbTotal?`<span style="color:var(--accent);font-weight:600">Yapılacaklar: ${ns.cbDone}/${ns.cbTotal}</span>`:''
  ].filter(Boolean).join('<span>·</span>');
}
function onNoteInput(immediate=false){
  const val=$('nm_text').value;
  noteDirty=true;
  updateNoteStats(val);
  if($('noteModal').dataset.view!=='edit')renderNotePreview();
  if(noteMode==='task'&&noteFromDrawer){
    $('f_notes').value=val;
    renderDrawerImgStrip();
  }
  if(noteTimer)clearTimeout(noteTimer);
  if(noteMode==='free'||noteId){
    updateNoteStatus('Kaydediliyor…');
    if(immediate)saveNoteNow(false);
    else noteTimer=setTimeout(()=>saveNoteNow(false),550);
  }else{
    updateNoteStatus('Çekmeceyle senkron');
  }
}
function saveNoteNow(showToast){
  if(noteTimer){clearTimeout(noteTimer);noteTimer=null}
  const val=$('nm_text').value;
  if(noteMode==='free'&&freeNoteId){
    const fn=freeNotes.find(x=>x.id===freeNoteId);
    if(fn){
      fn.title=$('nm_titleInp').value.trim()||'Başlıksız Not';
      fn.notes=val;
      fn.updated=new Date().toISOString();
      const ok=persistNotes();
      updateHeaderNoteCount();
      if($('noteModal').classList.contains('sb-open'))renderNoteSidebar();
      noteDirty=false;
      updateNoteStatus(ok?'Kaydedildi':'Depolama hatası');
      if(showToast&&ok)toast('Not kaydedildi.');
      return;
    }
  }
  if(noteFromDrawer){
    $('f_notes').value=val;
    renderDrawerImgStrip();
  }
  if(noteId){
    const t=tasks.find(x=>x.id===noteId);
    if(t){
      t.notes=val;
      if(noteFromDrawer)t.imgs={...drawerImgs};
      const ok=persist();
      render();
      if($('noteModal').classList.contains('sb-open'))renderNoteSidebar();
      noteDirty=false;
      updateNoteStatus(ok?'Kaydedildi':'Depolama hatası');
      if(showToast&&ok)toast('Notlar kaydedildi.');
      return;
    }
  }
  noteDirty=false;
  updateNoteStatus('Çekmeceye aktarıldı');
  if(showToast)toast('Notlar iş formuna aktarıldı. Kayıt için çekmecede Kaydet\'e basın.');
}
function closeNoteModal(skipRender){
  if(!$('noteModal').classList.contains('open'))return;
  if(noteDirty)saveNoteNow(false);
  $('noteModal').classList.remove('open');
  $('noteModal').classList.remove('dragover');
  $('noteModal').classList.remove('sb-open');
  document.body.style.overflow='';
  noteId=null;freeNoteId=null;noteMode='task';noteFromDrawer=false;
  if(!skipRender)render();
}
function copyFullNote(){
  const val=$('nm_text').value;
  if(!val.trim()){toast('Kopyalanacak not yok.');return}
  copyTextFallback(val).then(()=>toast('Notlar panoya kopyalandı.')).catch(()=>toast('Kopyalama başarısız.'));
}
function downloadNoteMd(){
  const t=getNoteContextTask();
  const val=$('nm_text').value;
  const safeName=((noteMode==='free'?t?.title:t?.no)||'notlar').replace(/[^a-zA-Z0-9_-]+/g,'-');
  const head=`# ${noteMode==='free'?(t?.title||'Not'):((t?.no?t.no+' — ':'')+(t?.title||'Notlar'))}\n\n`;
  const b=new Blob([head+val],{type:'text/markdown;charset=utf-8'}),a=document.createElement('a');
  a.href=URL.createObjectURL(b);a.download=`${safeName}-${getTodayISO()}.md`;a.click();URL.revokeObjectURL(a.href);
  toast('Not .md olarak indirildi.');
}
function askAIAboutNote(){
  const t=getNoteContextTask();
  const val=$('nm_text').value;
  saveNoteNow(false);
  closeNoteModal(true);
  const txt=noteMode==='free'
    ?`Şu not için yardımcı ol: ${t?.title||'Not'}\n\n${val}`
    :(t?`Şu kayıt ve detaylı notları için yardımcı ol:\n${t.no} — ${t.title}\nSonraki adım: ${t.next||'-'}\nNotlar:\n${val}`:'Bu not için yardımcı ol:\n'+val);
  openAI(txt);
}

/* ---------- Editör Araç Çubuğu ---------- */
function mdWrap(before,after,placeholder){
  const ta=$('nm_text'),s=ta.selectionStart,e=ta.selectionEnd,v=ta.value;
  const sel=v.slice(s,e)||placeholder;
  ta.value=v.slice(0,s)+before+sel+after+v.slice(e);
  ta.focus();
  ta.setSelectionRange(s+before.length,s+before.length+sel.length);
  onNoteInput();
}
function mdPrefix(prefix){
  const ta=$('nm_text'),s=ta.selectionStart,e=ta.selectionEnd,v=ta.value;
  const lineStart=v.lastIndexOf('\n',s-1)+1;
  const lineEnd=v.indexOf('\n',e);
  const endPos=lineEnd===-1?v.length:lineEnd;
  const block=v.slice(lineStart,endPos).split('\n').map(l=>prefix+l).join('\n');
  ta.value=v.slice(0,lineStart)+block+v.slice(endPos);
  ta.focus();
  ta.setSelectionRange(lineStart+prefix.length,lineStart+block.length);
  onNoteInput();
}
function mdInsert(snippet){
  const ta=$('nm_text'),s=ta.selectionStart,e=ta.selectionEnd,v=ta.value;
  ta.value=v.slice(0,s)+snippet+v.slice(e);
  ta.focus();
  ta.setSelectionRange(s+snippet.length,s+snippet.length);
  onNoteInput();
}
function mdTimestamp(){
  const d=new Date();
  const p=n=>String(n).padStart(2,'0');
  const stamp=`\n### ${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())} — `;
  mdInsert(stamp);
}

/* ---------- Markdown Okuma Motoru ---------- */
function resolveImgRef(ref,imgsMap){
  if(ref.startsWith('img:')){
    const id=ref.slice(4);
    return {src:(imgsMap&&imgsMap[id])||'',id};
  }
  return {src:ref,id:null};
}
function fmtInline(str,imgsMap){
  let s=esc(str);
  const toks=[];
  const put=h=>{const k='\u0000T'+toks.length+'\u0000';toks.push(h);return k};
  s=s.replace(/`([^`\n]+)`/g,(_,c)=>put(`<code>${c}</code>`));
  s=s.replace(/!\[([^\]]*)\]\((img:[a-zA-Z0-9_-]+|data:image\/[^\s)]+|https?:\/\/[^\s)]+)\)/g,(_,alt,ref)=>{
    const r=resolveImgRef(ref,imgsMap);
    if(!r.src)return put(`<span class="text-xs" style="color:var(--muted)">[Görsel bulunamadı: ${alt||'resim'}]</span>`);
    const safeAlt=alt||'Ekran Görüntüsü';
    return put(`<img class="md-inline-img" src="${r.src}" alt="${safeAlt}" onclick="openLightbox('${ref}','${safeAlt.replace(/'/g,'')}','note')">`);
  });
  s=s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,(_,txt,u)=>put(`<a href="${u}" target="_blank" rel="noopener noreferrer">${txt}</a>`));
  s=s.replace(/(https?:\/\/[^\s<)]+)/g,u=>put(`<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`));
  s=s.replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>');
  s=s.replace(/~~([^~\n]+)~~/g,'<del>$1</del>');
  s=s.replace(/==([^=\n]+)==/g,'<mark>$1</mark>');
  s=s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,'$1<em>$2</em>');
  return s.replace(/\u0000T(\d+)\u0000/g,(_,i)=>toks[+i]);
}
function isBlockStart(l,nextL){
  if(!l||!l.trim())return true;
  if(/^```/.test(l))return true;
  if(/^\s*!\[([^\]]*)\]\((img:[a-zA-Z0-9_-]+|data:image\/[^\s)]+|https?:\/\/[^\s)]+)\)\s*$/.test(l))return true;
  if(/^#{1,4}\s+/.test(l))return true;
  if(/^\s*([-*_])\1{2,}\s*$/.test(l))return true;
  if(/^\s*>\s?/.test(l))return true;
  if(/^\s*[-*]\s+\[[ xX]\]\s+/.test(l))return true;
  if(/^\s*[-*]\s+/.test(l))return true;
  if(/^\s*\d+\.\s+/.test(l))return true;
  if(l.includes('|')&&nextL&&/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(nextL))return true;
  return false;
}
function renderMarkdown(raw,imgsMap){
  mdCodes=[];
  const text=String(raw||'').replace(/\r\n/g,'\n');
  const hasImgs=imgsMap&&Object.keys(imgsMap).length>0;
  if(!text.trim()&&!hasImgs){
    return `<div class="text-center py-16 space-y-3" style="color:var(--muted)">
      <div class="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center" style="background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 26%,transparent)">
        <i data-lucide="file-text" class="w-6 h-6"></i>
      </div>
      <div class="font-display font-bold text-base" style="color:var(--text)">Bu iş için henüz detaylı not yok</div>
      <div class="text-xs max-w-sm mx-auto leading-relaxed">Toplantı notlarını, SQL sorgularını, ekran görüntülerini (<span class="kbd">Ctrl+V</span>) veya yapılacak adımlarını tam ekranda düzenleyebilirsin.</div>
      <div class="flex justify-center gap-2 mt-2">
        <button type="button" class="btn btn-p" onclick="setNoteView('edit')"><i data-lucide="pencil"></i>Not Yazmaya Başla</button>
        <button type="button" class="btn" onclick="triggerNoteImg()"><i data-lucide="image-plus"></i>Resim Ekle</button>
      </div>
    </div>`;
  }
  const lines=text.split('\n');
  const out=[];
  let i=0;
  while(i<lines.length){
    const l=lines[i];
    if(!l.trim()){i++;continue}
    // Tek satır görsel bloğu
    const im=l.match(/^\s*!\[([^\]]*)\]\((img:[a-zA-Z0-9_-]+|data:image\/[^\s)]+|https?:\/\/[^\s)]+)\)\s*$/);
    if(im){
      const alt=im[1]||'Ekran Görüntüsü';
      const ref=im[2];
      const r=resolveImgRef(ref,imgsMap);
      if(r.src){
        const safeAltJS=esc(alt).replace(/'/g,'&#39;');
        out.push(`<figure class="md-fig">
          <div class="md-fig-imgwrap" onclick="openLightbox('${esc(ref)}','${safeAltJS}','note')">
            <img src="${r.src}" alt="${esc(alt)}">
          </div>
          <figcaption class="md-fig-bar">
            <span class="flex items-center gap-1.5 truncate"><i data-lucide="image" style="width:13px;height:13px;color:var(--accent)"></i>${esc(alt)}</span>
            <span class="flex items-center gap-1 shrink-0">
              <button type="button" class="btn text-xs" style="padding:3px 7px" onclick="openLightbox('${esc(ref)}','${safeAltJS}','note')" title="Tam ekran büyüt"><i data-lucide="maximize-2" style="width:12px;height:12px"></i>Büyüt</button>
              ${r.id?`<button type="button" class="btn text-xs" style="padding:3px 7px;color:#FB7185" onclick="removeImgById('${r.id}','note')" title="Görseli sil"><i data-lucide="trash-2" style="width:12px;height:12px"></i></button>`:''}
            </span>
          </figcaption>
        </figure>`);
      }else{
        out.push(`<p class="text-xs" style="color:var(--muted)">[Görsel bulunamadı: ${esc(alt)}]</p>`);
      }
      i++;continue;
    }
    // Kod bloğu
    const fm=l.match(/^```(\w*)\s*$/);
    if(fm){
      const lang=fm[1]||'kod';
      const buf=[];i++;
      while(i<lines.length&&!/^```\s*$/.test(lines[i])){buf.push(lines[i]);i++}
      if(i<lines.length)i++;
      const idx=mdCodes.length;
      mdCodes.push(buf.join('\n'));
      out.push(`<div class="md-code"><div class="md-code-h"><span>${esc(lang)}</span><button type="button" class="btn hb" style="padding:2px 8px;font-size:11px" onclick="copyMdCode(${idx})"><i data-lucide="copy" style="width:12px;height:12px"></i>Kopyala</button></div><pre><code>${esc(buf.join('\n'))}</code></pre></div>`);
      continue;
    }
    // Başlıklar
    const hm=l.match(/^(#{1,4})\s+(.*)$/);
    if(hm){
      const lv=hm[1].length;
      out.push(`<h${lv}>${fmtInline(hm[2],imgsMap)}</h${lv}>`);
      i++;continue;
    }
    // Yatay çizgi
    if(/^\s*([-*_])\1{2,}\s*$/.test(l)){
      out.push('<hr>');i++;continue;
    }
    // Tablo
    if(l.includes('|')&&lines[i+1]&&/^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i+1])){
      const splitRow=r=>r.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim());
      const headers=splitRow(l);
      i+=2;
      const rows=[];
      while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){rows.push(splitRow(lines[i]));i++}
      out.push(`<div class="md-tbl-wrap"><table><thead><tr>${headers.map(h=>`<th>${fmtInline(h,imgsMap)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${headers.map((_,ci)=>`<td>${fmtInline(r[ci]||'',imgsMap)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    // Alıntı
    if(/^\s*>\s?/.test(l)){
      const buf=[];
      while(i<lines.length&&/^\s*>\s?/.test(lines[i])){buf.push(lines[i].replace(/^\s*>\s?/,''));i++}
      out.push(`<blockquote>${buf.map(x=>fmtInline(x,imgsMap)).join('<br>')}</blockquote>`);
      continue;
    }
    // Etkileşimli görev listesi
    if(/^\s*[-*]\s+\[([ xX])\]\s+/.test(l)){
      const items=[];
      while(i<lines.length){
        const cm=lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
        if(!cm)break;
        const done=cm[1].toLowerCase()==='x';
        items.push(`<li><label class="md-cb ${done?'done':''}"><input type="checkbox" ${done?'checked':''} onchange="toggleNoteCb(${i},this.checked)"><span>${fmtInline(cm[2],imgsMap)}</span></label></li>`);
        i++;
      }
      out.push(`<ul class="md-cblist">${items.join('')}</ul>`);
      continue;
    }
    // Madde listesi
    if(/^\s*[-*]\s+/.test(l)){
      const items=[];
      while(i<lines.length&&/^\s*[-*]\s+/.test(lines[i])&&!/^\s*[-*]\s+\[[ xX]\]\s+/.test(lines[i])){
        items.push(`<li>${fmtInline(lines[i].replace(/^\s*[-*]\s+/,''),imgsMap)}</li>`);i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }
    // Numaralı liste
    if(/^\s*\d+\.\s+/.test(l)){
      const items=[];
      while(i<lines.length&&/^\s*\d+\.\s+/.test(lines[i])){
        items.push(`<li>${fmtInline(lines[i].replace(/^\s*\d+\.\s+/,''),imgsMap)}</li>`);i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }
    // Paragraf
    const pbuf=[l];i++;
    while(i<lines.length&&!isBlockStart(lines[i],lines[i+1])){pbuf.push(lines[i]);i++}
    out.push(`<p>${pbuf.map(x=>fmtInline(x,imgsMap)).join('<br>')}</p>`);
  }
  return out.join('');
}
function renderNotePreview(){
  $('nm_preview').innerHTML=renderMarkdown($('nm_text').value,getActiveImgsMap('note'));
  lucide.createIcons();
}
function toggleNoteCb(lineIdx,checked){
  const lines=$('nm_text').value.replace(/\r\n/g,'\n').split('\n');
  if(lines[lineIdx]!==undefined){
    lines[lineIdx]=lines[lineIdx].replace(/\[[ xX]\]/,checked?'[x]':'[ ]');
    $('nm_text').value=lines.join('\n');
    onNoteInput(true);
  }
}
function copyMdCode(idx){
  copyTextFallback(mdCodes[idx]||'').then(()=>toast('Kod bloğu kopyalandı.')).catch(()=>toast('Kopyalama başarısız.'));
}

$('nm_text').addEventListener('input',()=>onNoteInput(false));
$('nm_text').addEventListener('keydown',e=>{
  if(e.key==='Tab'){
    e.preventDefault();
    mdInsert('  ');
  }
});

/* ---------- Ctrl+V Yapıştırma ve Sürükle-Bırak Dinleyicileri ---------- */
document.addEventListener('paste',e=>{
  const noteOpen=$('noteModal').classList.contains('open');
  const drawerOpen=$('dt').classList.contains('open');
  if(!noteOpen&&!drawerOpen)return;
  const items=e.clipboardData&&e.clipboardData.items;
  if(!items)return;
  const imgFiles=[];
  for(const it of items){
    if(it.kind==='file'&&it.type.startsWith('image/')){
      const f=it.getAsFile();
      if(f)imgFiles.push(f);
    }
  }
  if(!imgFiles.length)return;
  e.preventDefault();
  addImagesToTarget(imgFiles,noteOpen?'note':'drawer');
});

let nmDragDepth=0;
const nmEl=$('noteModal');
nmEl.addEventListener('dragenter',e=>{
  if(!nmEl.classList.contains('open'))return;
  if(e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files')){
    e.preventDefault();
    nmDragDepth++;
    nmEl.classList.add('dragover');
  }
});
nmEl.addEventListener('dragover',e=>{
  if(!nmEl.classList.contains('open'))return;
  if(e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes('Files')){
    e.preventDefault();
    e.dataTransfer.dropEffect='copy';
  }
});
nmEl.addEventListener('dragleave',e=>{
  if(!nmEl.classList.contains('open'))return;
  nmDragDepth=Math.max(0,nmDragDepth-1);
  if(nmDragDepth===0)nmEl.classList.remove('dragover');
});
nmEl.addEventListener('drop',e=>{
  if(!nmEl.classList.contains('open'))return;
  e.preventDefault();
  nmDragDepth=0;
  nmEl.classList.remove('dragover');
  const files=e.dataTransfer&&e.dataTransfer.files;
  if(files&&files.length)addImagesToTarget(files,'note');
});

/* ---------- Çekmece / modal / toast ---------- */
function closeAll(keepNote){
  if($('imgLightbox').classList.contains('open'))closeLightbox();
  if(!keepNote&&$('noteModal').classList.contains('open'))closeNoteModal(true);
  document.querySelectorAll('.drawer').forEach(d=>d.classList.remove('open'));
  $('scrim').classList.remove('open');
  mClose(false);
}
function toggleDrawer(id){
  const o=$(id).classList.contains('open');
  closeAll();
  if(!o){$(id).classList.add('open');$('scrim').classList.add('open')}
}
function toast(m){const e=document.createElement('div');e.className='toast';e.textContent=m;$('toasts').appendChild(e);setTimeout(()=>e.remove(),3500)}
function mOpen(txt,cb){$('mTxt').textContent=txt;mCb=cb;$('modal').classList.add('open')}
function mClose(ok){if(!$('modal').classList.contains('open'))return;$('modal').classList.remove('open');const c=mCb;mCb=null;if(ok&&c)c()}
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&$('noteModal').classList.contains('open')){
    e.preventDefault();saveNoteNow(true);return;
  }
  if(e.key==='Escape'){
    if($('modal').classList.contains('open')){mClose(false);return}
    if($('imgLightbox').classList.contains('open')){closeLightbox();return}
    if($('noteModal').classList.contains('open')){closeNoteModal();return}
    closeAll();
  }
});
function openTask(id){
  closeAll();editId=id||null;const t=id?tasks.find(x=>x.id===id):{no:'',title:'',sys:'Jira',pri:3,st:'todo',who:'',url:'',created:getTodayISO(),sla:'',next:'',notes:'',imgs:{},star:false};
  drawerImgs=t.imgs&&typeof t.imgs==='object'?{...t.imgs}:{};
  $('dtT').textContent=id?'İş Detayı':'Yeni İş';
  const m={no:t.no,title:t.title,sys:t.sys,pri:t.pri,st:t.st,who:t.who,url:t.url,cr:t.created,sla:t.sla,next:t.next,notes:t.notes};
  for(const k in m)$('f_'+k).value=m[k];$('f_star').checked=t.star;$('delBtn').style.display=id?'':'none';
  renderDrawerImgStrip();
  $('dt').classList.add('open');$('scrim').classList.add('open');
}
function saveTask(){
  const title=$('f_title').value.trim();if(!title){toast('İş başlığı zorunludur.');return}
  const star=$('f_star').checked,cur=editId&&tasks.find(x=>x.id===editId);
  if(star&&!(cur&&cur.star)&&tasks.filter(x=>x.star&&x.st!=='done').length>=3){toast('Günün Top 3 limiti doldu (3/3).');return}
  const o={no:$('f_no').value.trim()||'KAYITSIZ',title,sys:$('f_sys').value,pri:+$('f_pri').value,st:$('f_st').value,who:$('f_who').value.trim(),url:$('f_url').value.trim(),created:$('f_cr').value||getTodayISO(),sla:$('f_sla').value,next:$('f_next').value.trim(),notes:$('f_notes').value,imgs:{...drawerImgs},star};
  if(o.st==='done')o.star=false;
  if(o.url&&!/^https?:\/\//i.test(o.url)){toast('Kayıt linki http:// veya https:// ile başlamalı.');return}
  if(cur)Object.assign(cur,o);else tasks.unshift({id:'t'+Date.now(),...o});
  persist();closeAll();render();toast('Kaydedildi.');
}
function delTask(){mOpen('Bu kayıt kalıcı olarak silinecek. Emin misiniz?',()=>{tasks=tasks.filter(x=>x.id!==editId);persist();closeAll();render();toast('Kayıt silindi.')})}
function backup(){
  const payload=freeNotes.length||noteCats.length!==DEF_NOTE_CATS.length?{v:2,tasks,freeNotes,noteCats}:tasks;
  const b=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),a=document.createElement('a');
  a.href=URL.createObjectURL(b);a.download='is-takip-yedek-'+getTodayISO()+'.json';a.click();URL.revokeObjectURL(a.href);
  toast('Yedek indirildi.');
}
function restore(inp){
  const f=inp.files[0];if(!f)return;
  const fr=new FileReader();
  fr.onload=()=>{
    try{
      const parsed=JSON.parse(fr.result);
      const rawTasks=Array.isArray(parsed)?parsed:(parsed&&Array.isArray(parsed.tasks)?parsed.tasks:null);
      if(!rawTasks||rawTasks.some(x=>typeof x.title!=='string'||!ST[x.st]))throw 0;
      tasks=rawTasks.map(x=>({id:x.id||'t'+Math.random().toString(36).slice(2,9),no:x.no||'',title:x.title,sys:x.sys||'Diğer',pri:[1,2,3,4].includes(x.pri)?x.pri:3,st:x.st,who:x.who||'',next:x.next||'',notes:x.notes||'',imgs:x.imgs&&typeof x.imgs==='object'?x.imgs:{},created:x.created||getTodayISO(),sla:x.sla||'',star:!!x.star,url:x.url||''}));
      persist();
      let fnCount=0;
      if(parsed&&Array.isArray(parsed.freeNotes)){
        freeNotes=parsed.freeNotes.map(n=>({id:n.id||'fn'+Math.random().toString(36).slice(2,9),title:n.title||'Başlıksız Not',cat:n.cat||'Genel',notes:n.notes||'',imgs:n.imgs&&typeof n.imgs==='object'?n.imgs:{},created:n.created||getTodayISO(),updated:n.updated||new Date().toISOString()}));
        persistNotes();
        fnCount=freeNotes.length;
      }
      if(parsed&&Array.isArray(parsed.noteCats)&&parsed.noteCats.length){
        noteCats=parsed.noteCats;
      }
      syncNoteCats();
      render();
      toast(fnCount?`${tasks.length} iş ve ${fnCount} serbest not yüklendi.`:`${tasks.length} kayıt yüklendi.`);
    }catch(e){toast('Geçersiz yedek dosyası. Bu panelden alınmış bir JSON seçin.')}
  };
  fr.readAsText(f);inp.value='';
}
function resetData(){mOpen('Tüm iş kayıtları ve serbest notlar kalıcı olarak silinecek ve panel sıfırlanacak. Emin misiniz?',()=>{tasks=[];freeNotes=[];noteCats=[...DEF_NOTE_CATS];noteCatFilter='__all';persist();persistNotes();persistNoteCats();tab='active';render();toast('Tüm veriler temizlendi.')})}

/* ---------- AI ---------- */
const MODELS={gemini:['gemini-3.8-flash','gemini-2.5-flash','gemini-2.5-pro'],openai:['gpt-4o-mini','gpt-4o'],anthropic:['claude-sonnet-4-6','claude-haiku-4-5'],openrouter:['openai/gpt-4o-mini','anthropic/claude-sonnet-4.5'],custom:[]};
const PROV_LBL={gemini:'Gemini',openai:'OpenAI',anthropic:'Claude',openrouter:'OpenRouter',custom:'Özel / Yerel'};
let AIS=Object.assign({prov:'gemini',model:'gemini-3.8-flash',custom:'',key:'',base:'',ctx:true,cfgOpen:false,keys:{},models:{},customs:{},bases:{},lists:{}},load(K.a,{}));
AIS.keys=AIS.keys||{};
AIS.models=AIS.models||{};
AIS.customs=AIS.customs||{};
AIS.bases=AIS.bases||{};
AIS.lists=AIS.lists||{};
if(AIS.key&&!AIS.keys[AIS.prov])AIS.keys[AIS.prov]=AIS.key;
if(AIS.model&&!AIS.models[AIS.prov])AIS.models[AIS.prov]=AIS.model;
if(AIS.custom&&!AIS.customs[AIS.prov])AIS.customs[AIS.prov]=AIS.custom;
if(AIS.base&&!AIS.bases[AIS.prov])AIS.bases[AIS.prov]=AIS.base;

function updateAIBadge(){
  const p=AIS.prov||'gemini';
  const mSel=AIS.models[p]||AIS.model||'';
  const mName=mSel==='__c'?(AIS.customs[p]||AIS.custom||'Özel Model'):mSel;
  const hasKey=p==='custom'?!!(AIS.bases[p]||AIS.base||'').trim():!!(AIS.keys[p]||'').trim();
  const txt=`${PROV_LBL[p]||p}${mName?' · '+mName:''}${hasKey?' ✓':''}`;
  const b=$('ai_badge'),s=$('a_cfgSummary');
  if(b)b.textContent=txt;
  if(s)s.textContent=txt;
}
function saveAI(){
  const p=AIS.prov;
  AIS.keys[p]=$('a_key').value;
  AIS.key=AIS.keys[p];
  AIS.models[p]=$('a_model').value;
  AIS.model=AIS.models[p];
  AIS.customs[p]=$('a_custom').value;
  AIS.custom=AIS.customs[p];
  AIS.bases[p]=$('a_base').value;
  AIS.base=AIS.bases[p];
  AIS.ctx=$('a_ctx').checked;
  save(K.a,AIS);
  updateAIBadge();
}
function saveAICfgOpen(){
  const box=$('a_cfgBox');
  if(!box)return;
  AIS.cfgOpen=box.open;
  save(K.a,AIS);
}
function saveAISettingsManual(){
  saveAI();
  const box=$('a_cfgBox');
  if(box){box.open=false;AIS.cfgOpen=false;save(K.a,AIS)}
  const m=AIS.model==='__c'?AIS.custom:AIS.model;
  toast(`AI ayarları kaydedildi: ${PROV_LBL[AIS.prov]||AIS.prov}${m?' ('+m+')':''}`);
}
function fillModels(){
  const p=AIS.prov;
  const l=AIS.lists[p]||MODELS[p]||[];
  const savedM=AIS.models[p]??AIS.model??'';
  $('a_model').innerHTML=l.map(m=>`<option value="${esc(m)}">${esc(m)}</option>`).join('')+'<option value="__c">Özel Model ID Gir...</option>';
  if(savedM==='__c')$('a_model').value='__c';
  else if(l.includes(savedM))$('a_model').value=savedM;
  else if(savedM&&!l.length){$('a_model').value='__c';$('a_custom').value=savedM}
  else $('a_model').value=l.length?l[0]:'__c';
  AIS.model=$('a_model').value;
  AIS.models[p]=AIS.model;
  $('a_custom').classList.toggle('hidden',AIS.model!=='__c');
  updateAIBadge();
}
function provChange(){
  AIS.prov=$('a_prov').value;
  const p=AIS.prov;
  AIS.model=AIS.models[p]||'';
  $('a_key').value=AIS.keys[p]||'';
  $('a_custom').value=AIS.customs[p]||'';
  $('a_base').value=AIS.bases[p]||'';
  $('a_baseW').classList.toggle('hidden',p!=='custom');
  fillModels();
  saveAI();
}
function modelChange(){
  AIS.model=$('a_model').value;
  AIS.models[AIS.prov]=AIS.model;
  $('a_custom').classList.toggle('hidden',AIS.model!=='__c');
  saveAI();
}
function openAI(ctxText){
  closeAll();
  const p=AIS.prov;
  $('a_prov').value=p;
  $('a_key').value=AIS.keys[p]||'';
  $('a_base').value=AIS.bases[p]||AIS.base||'';
  $('a_custom').value=AIS.customs[p]||'';
  $('a_ctx').checked=AIS.ctx!==false;
  $('a_baseW').classList.toggle('hidden',p!=='custom');
  fillModels();
  const box=$('a_cfgBox');
  if(box){
    const needsSetup=(p==='custom'&&!$('a_base').value.trim())||(p!=='custom'&&!$('a_key').value.trim());
    box.open=needsSetup?true:!!AIS.cfgOpen;
  }
  updateAIBadge();
  $('ai').classList.add('open');$('scrim').classList.add('open');
  drawChat();
  if(ctxText){$('a_in').value=ctxText;$('a_in').focus()}
}
function askAIAbout(){const t=editId&&tasks.find(x=>x.id===editId);const txt=t?`Şu kayıt için yardımcı ol: ${t.no} — ${t.title}\nSonraki adım: ${t.next}\nNotlar: ${t.notes}`:'Bu kayıt için yardımcı ol.';openAI(txt)}
function ctxSummary(){const L=a=>a.map(t=>`- ${t.no}: ${t.title} [P${t.pri}, ${ST[t.st]}] adım: ${t.next||'-'}${t.notes?' | not: '+t.notes.slice(0,160).replace(/\n/g,' '):''}`).join('\n')||'-';
  return `Bugün: ${getTodayISO()}. Kullanıcının iş listesi.\nTop 3:\n${L(tasks.filter(t=>t.star&&t.st!=='done'))}\nAktif:\n${L(tasks.filter(isActive))}\nSLA geçenler:\n${L(tasks.filter(slaLate))}\nTop Karşıda:\n${L(tasks.filter(t=>t.st==='wait'))}\nInbox:\n${L(tasks.filter(t=>t.st==='inbox'))}\nTamamlananlar:\n${L(tasks.filter(t=>t.st==='done'))}`}
function drawChat(){$('chat').innerHTML=chat.map((m,i)=>`<div class="msg ${m.r==='user'?'u':'a'}">${esc(m.c)}${m.r!=='user'?`<div class="mt-2"><button class="btn text-xs" onclick="copyMsg(${i})"><i data-lucide="copy" style="width:12px"></i>Kopyala</button></div>`:''}</div>`).join('');$('chat').scrollTop=1e9;lucide.createIcons()}
function copyMsg(i){copyTextFallback(chat[i].c).then(()=>toast('Kopyalandı.')).catch(()=>toast('Kopyalama başarısız; metni elle seçin.'))}
function clearChat(){chat=[];drawChat()}
function quickQ(q){$('a_in').value=q;sendAI()}
function abortAI(){if(ctrl)ctrl.abort('user')}
function errMsg(e,status){
  if(e&&e.name==='AbortError')return ctrl&&ctrl._why==='timeout'?'45 saniyede yanıt gelmedi. Bağlantınızı veya modeli kontrol edip tekrar deneyin.':'İstek iptal edildi.';
  if(status===400)return 'İstek geçersiz (400). Model ID\'yi ve istek biçimini kontrol edin.';
  if(status===401||status===403)return 'Yetkilendirme hatası. API anahtarını kontrol edin.';
  if(status===404)return 'Bulunamadı (404). Model ID veya Base URL hatalı olabilir.';
  if(status===429)return 'İstek sınırı aşıldı (429). Biraz bekleyip tekrar deneyin veya kotanızı kontrol edin.';
  return 'Ağ veya CORS hatası. İnternet bağlantınızı, Base URL\'yi kontrol edin; yerel sunucuda CORS izni gerekebilir.'}
function aiCfg(){const p=AIS.prov,key=$('a_key').value.trim(),m=AIS.model==='__c'?$('a_custom').value.trim():AIS.model;
  const base={openai:'https://api.openai.com/v1',openrouter:'https://openrouter.ai/api/v1',custom:($('a_base').value.trim()||'').replace(/\/$/,'')}[p];return{p,key,m,base}}
async function sendAI(){
  const inp=$('a_in'),txt=inp.value.trim();if(!txt)return;if(ctrl){toast('Önceki yanıt bekleniyor.');return}
  const {p,key,m,base}=aiCfg();if(p!=='custom'&&!key){toast('Önce API anahtarını girin (Sağlayıcı ve API ayarları).');return}if(!m){toast('Bir model seçin.');return}if(p==='custom'&&!base){toast('Özel sağlayıcı için Base URL girin.');return}
  inp.value='';chat.push({r:'user',c:txt});drawChat();
  const sys='Sen ERP ve IT iş takibinde yardımcı olan Türkçe bir asistansın. Kısa ve uygulanabilir yanıt ver.'+($('a_ctx').checked?'\n\n'+ctxSummary():'');
  const hist=chat.map(x=>({role:x.r,content:x.c}));
  ctrl=new AbortController();const to=setTimeout(()=>{ctrl._why='timeout';ctrl.abort()},45000);$('a_cancel').classList.remove('hidden');
  let status=0;
  try{
    let url,opt={method:'POST',signal:ctrl.signal,headers:{'Content-Type':'application/json'}},out;
    if(p==='gemini'){url=`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(key)}`;opt.body=JSON.stringify({systemInstruction:{parts:[{text:sys}]},contents:hist.map(h=>({role:h.role==='user'?'user':'model',parts:[{text:h.content}]}))})}
    else if(p==='anthropic'){url='https://api.anthropic.com/v1/messages';Object.assign(opt.headers,{'x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'});opt.body=JSON.stringify({model:m,max_tokens:1500,system:sys,messages:hist})}
    else{url=base+'/chat/completions';if(key)opt.headers.Authorization='Bearer '+key;opt.body=JSON.stringify({model:m,messages:[{role:'system',content:sys},...hist]})}
    const r=await fetch(url,opt);status=r.status;if(!r.ok)throw new Error('http');
    const j=await r.json();
    out=p==='gemini'?(j.candidates?.[0]?.content?.parts||[]).map(x=>x.text).join(''):p==='anthropic'?(j.content||[]).map(x=>x.text||'').join(''):j.choices?.[0]?.message?.content;
    chat.push({r:'assistant',c:out||'Boş yanıt döndü.'});
  }catch(e){chat.push({r:'assistant',c:'⚠ '+errMsg(e,status)})}
  finally{clearTimeout(to);ctrl=null;$('a_cancel').classList.add('hidden');drawChat()}
}
async function fetchModels(){
  const {p,key,base}=aiCfg();if(p!=='custom'&&!key){toast('Modelleri getirmek için API anahtarı girin.');return}
  try{let url,h={};
    if(p==='gemini')url=`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=100`;
    else if(p==='anthropic'){url='https://api.anthropic.com/v1/models';h={'x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}}
    else{url=base+'/models';if(key)h.Authorization='Bearer '+key}
    const r=await fetch(url,{headers:h});if(!r.ok){toast(errMsg(null,r.status));return}
    const j=await r.json();let l=p==='gemini'?(j.models||[]).filter(x=>(x.supportedGenerationMethods||[]).includes('generateContent')).map(x=>x.name.replace('models/','')):(j.data||[]).map(x=>x.id);
    if(!l.length){toast('Model listesi boş döndü.');return}
    AIS.lists[p]=l.sort();fillModels();saveAI();toast(l.length+' model getirildi.')}
  catch(e){toast(errMsg(e,0))}
}

/* ---------- Efektler ---------- */
const LK=[];const fxOn=()=>document.documentElement.dataset.fx!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
function countUp(){document.querySelectorAll('#kpis .num').forEach((el,i)=>{const to=+el.dataset.n,from=LK[i]??0;LK[i]=to;if(from===to||!fxOn()){el.textContent=to;return}const t0=performance.now();(function f(t){const p=Math.min((t-t0)/550,1);el.textContent=Math.round(from+(to-from)*(1-Math.pow(1-p,3)));if(p<1)requestAnimationFrame(f)})(t0)})}
let LC={x:innerWidth/2,y:innerHeight/2};
document.addEventListener('click',e=>{LC={x:e.clientX,y:e.clientY}},true);
function burst(){
  if(!fxOn())return;
  const cs=getComputedStyle(document.documentElement);
  const cols=[cs.getPropertyValue('--accent').trim(),cs.getPropertyValue('--accent2').trim(),'#38BDF8','#34D399','#F43F5E'];
  for(let i=0;i<24;i++){
    const e=document.createElement('i');e.className='cf';
    const a=Math.random()*6.28,d=55+Math.random()*95;
    e.style.cssText=`left:${LC.x}px;top:${LC.y}px;background:${cols[i%5]};--dx:${Math.cos(a)*d}px;--dy:${Math.sin(a)*d-45}px;--rot:${Math.random()*720}deg`;
    document.body.appendChild(e);setTimeout(()=>e.remove(),950);
  }
}

/* ---------- Başlat ---------- */
applyDesign();applyNotePrefs();buildStudio();drawLogo();updateAIBadge();render();
