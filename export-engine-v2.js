/* UNI Maps Export Engine 2.0 — isolated from editor state. */
(() => {
"use strict";
const NS="http://www.w3.org/2000/svg";
const el=(tag,attrs={},text)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;};
const pause=()=>new Promise(r=>setTimeout(r,0));
const check=s=>{if(s?.aborted)throw new DOMException("Export cancelled","AbortError");};
const pad={none:0,compact:12,normal:32,spacious:64};
const cap=()=>uniExportAppleMobile()?{side:4096,area:10000000}:{side:8192,area:24000000};
function scopeIds(o,model=state){
 const ids=o.scope==="visible"||o.scope==="view"?uniVisibility(model.nodes,model.rootId,model.focusId,model.noteMode,model.selectedIds):o.scope==="branch"?uniTreeIds(model.nodes,model.primarySelectedId,!o.collapsed):o.collapsed?new Set(model.nodes.keys()):uniVisibility(model.nodes,model.rootId,null,"all",new Set());
 if(o.scope==="branch"&&!model.nodes.has(model.primarySelectedId))throw Error("Сначала выберите узел на карте.");
 if(o.notes&&(o.scope==="branch"||o.scope==="all"))for(const n of model.nodes.values())if(n.isSticker&&ids.has(n.noteAnchorId))ids.add(n.id);
 for(const id of ids){const n=model.nodes.get(id);if(!n||(!o.notes&&(n.isSticker)))ids.delete(id);}
 return ids;
}
function rounded(x,y,w,h,r){
 const k=Math.min(1,w/(r[0]+r[1]||1),w/(r[2]+r[3]||1),h/(r[0]+r[3]||1),h/(r[1]+r[2]||1));
 const [a,b,c,d]=r.map(v=>v*k);
 return 'M '+(x+a)+' '+y+' H '+(x+w-b)+' Q '+(x+w)+' '+y+' '+(x+w)+' '+(y+b)+' V '+(y+h-c)+' Q '+(x+w)+' '+(y+h)+' '+(x+w-c)+' '+(y+h)+' H '+(x+d)+' Q '+x+' '+(y+h)+' '+x+' '+(y+h-d)+' V '+(y+a)+' Q '+x+' '+y+' '+(x+a)+' '+y+' Z';
}
// Measure a complete row in one operation. Only wrapped text needs grapheme ranges.
const segmenter=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
function textRuns(label,origin,group,include,ctx){
 const walker=document.createTreeWalker(label,NodeFilter.SHOW_TEXT),range=document.createRange();
 let t;
 while((t=walker.nextNode())){
  const s=getComputedStyle(t.parentElement),size=parseFloat(s.fontSize),under=!!t.parentElement.closest("u");
  ctx.font=[s.fontStyle,s.fontWeight,s.fontSize,s.fontFamily].join(" ");
  const m=ctx.measureText("Mg"),a=m.fontBoundingBoxAscent??size*.8,d=m.fontBoundingBoxDescent??size*.2;
  const draw=run=>{
   if(!run?.text.trim())return;
   const x=run.left-origin.left,y=run.top-origin.top+(run.height-a-d)/2+a,w=run.right-run.left;
   group.append(el("text",{x,y,fill:s.color,"font-family":s.fontFamily,"font-size":size,"font-weight":s.fontWeight,"font-style":s.fontStyle,"xml:space":"preserve",textLength:w,lengthAdjust:"spacingAndGlyphs"},run.text));
   if(under)group.append(el("path",{d:"M "+x+" "+(y+size*.1)+" H "+(x+w),stroke:s.color,"stroke-width":Math.max(1,size/16)}));
   include(x,run.top-origin.top,w,run.height);
  };
  range.selectNodeContents(t);
  const rows=range.getClientRects();
  if(rows.length===1 && !/[\n\r]/.test(t.data)){
   const r=rows[0];draw({text:t.data,left:r.left,right:r.right,top:r.top,height:r.height});continue;
  }
  let run=null,offset=0;
  for(const part of segmenter?segmenter.segment(t.data):t.data){
   const p=part.segment??part;
   range.setStart(t,offset);offset+=p.length;range.setEnd(t,offset);
   const r=range.getBoundingClientRect();
   if(!r.width||!r.height||p.includes("\n")){draw(run);run=null;continue;}
   if(!run||Math.abs(r.top-run.top)>.5||Math.abs(r.left-run.right)>2){
    draw(run);run={text:p,left:r.left,right:r.right,top:r.top,height:r.height};
   }else{run.text+=p;run.right=r.right;}
  }
  draw(run);
 }
}

function measureNode(n){
 const node=document.createElement("div");
 node.className="node "+(n.isPlainText?"plain-text":getShapeClass(n.shape))+(n.isSticker?" sticker":"");
 Object.assign(node.style,{left:"0",top:"0",width:n.width+"px",minHeight:Math.max(n.isSticker?120:48,n.height||0)+"px",
  background:n.isPlainText?"transparent":n.color||"#fff9c4",boxSizing:"border-box",transition:"none",transform:"none"});
 const label=document.createElement("span");
 label.className="node-label";
 Object.assign(label.style,{color:n.isPlainText?"#333333":getContrastColor(n.color),fontSize:(n.fontSize||14)+"px",
  minWidth:"0",maxWidth:"100%",overflowWrap:"anywhere",maxHeight:"none",overflow:"visible"});
 label.innerHTML=sanitizeNodeHtml(n.text);
 node.append(label);return node;
}

// The editor may have laid out only visible nodes. Reflow the copy when restoring
// hidden content. Keep hand-placed objects fixed unless expanded text collides.
function placeSnapshot(nodes,byId,model,o,grew){
 if(o.scope==="view")return;
 const full=o.scope==="all"||o.scope==="branch";
 const root=o.scope==="branch"?model.primarySelectedId:model.rootId;
 const expand=full&&o.collapsed&&nodes.some(n=>n.collapsed);
 const hiddenNotes=full&&model.noteMode!=="all"&&nodes.some(n=>n.isSticker);
 if(model.layoutMode&&model.layoutMode!=="manual"&&(expand||hiddenNotes||grew.size||full&&model.focusId)&&byId.has(root)){
  if(expand)for(const n of nodes)n.collapsed=false;
  const positions=uniLayoutPositions(byId,root,model.layoutMode,o.notes?"all":"hidden");
  for(const [id,p] of positions)Object.assign(byId.get(id),p);
  return;
 }
 if(!grew.size&&!expand)return;
 const placed=[];
 for(const n of [...nodes].sort((a,b)=>a.y-b.y)){
  let top=n.y-n.height/2;
  // Sort by bottom so a downwards adjustment can never re-enter an earlier box.
  for(const b of placed){
   if(Math.abs(n.x-b.x)>=(n.width+b.width)/2||top>=b.bottom||top+n.height<=b.top)continue;
   if(grew.has(n.id)||b.grew||expand&&n.x===b.x&&n.y===b.y){
    top=b.bottom+16;grew.add(n.id);
   }
  }
  n.y=top+n.height/2;
  const box={...n,top,bottom:top+n.height,grew:grew.has(n.id)};
  const at=placed.findIndex(b=>b.bottom>box.bottom);
  placed.splice(at<0?placed.length:at,0,box);
 }
}
function intersects(a,b){
 return a.x<=b.x+b.w&&a.x+a.w>=b.x&&a.y<=b.y+b.h&&a.y+a.h>=b.y;
}
async function scene(o,signal,model=state){
 const ids=scopeIds(o,model),nodes=Array.from(model.nodes.values()).filter(n=>ids.has(n.id)).map(n=>({...n}));
 if(!nodes.length)throw Error("Здесь нет элементов. Выберите другую область карты.");
 const lineStyle=uniLineSelect.value,background=getComputedStyle(mapShell).backgroundColor;
 const view={x:-model.panX/model.scale,y:-model.panY/model.scale,w:mapShell.clientWidth/model.scale,h:mapShell.clientHeight/model.scale};
 check(signal);
 const host=document.createElement("div");host.style.cssText="position:fixed;left:-4096px;top:0;width:1024px;height:1px;visibility:hidden;pointer-events:none;";
 host.setAttribute("aria-hidden","true");document.body.append(host);
 const group=el("g"),edges=el("g"),shapes=el("g");group.append(edges,shapes);
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 const include=(x,y,w,h)=>{if(![x,y,w,h].every(Number.isFinite))throw Error("Проверьте координаты узлов карты.");x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x+w);y1=Math.max(y1,y+h);};
 const edgeBoxes=[],boxes=[],byId=new Map(nodes.map(n=>[n.id,n]));
 const canvas=document.createElement("canvas");
 canvas.width=canvas.height=1;
 const ctx=canvas.getContext("2d");
 try{
 const copies=nodes.map(measureNode);
 host.append(...copies);
 const grew=new Set();
 const measured=copies.map((node,i)=>{
  const n=nodes[i],r=node.getBoundingClientRect();
  if(r.height>n.height+.5||r.width>n.width+.5)grew.add(n.id);
  n.width=r.width;n.height=r.height;
  return r;
 });
 placeSnapshot(nodes,byId,model,o,grew);
 for(const n of nodes){
  const p=byId.get(n.isSticker?n.noteAnchorId:n.parentId);
  if(!p||n.isPlainText||p.isPlainText)continue;
  const box={x:Math.min(p.x,n.x)-2,y:Math.min(p.y,n.y)-2,w:Math.abs(p.x-n.x)+4,h:Math.abs(p.y-n.y)+4};
  if(o.scope==="view"&&!intersects(box,view))continue;
  edgeBoxes.push(box);
  const d=n.isSticker?"M "+p.x+" "+p.y+" L "+n.x+" "+n.y:uniConnectionPath(p.x,p.y,n.x,n.y,lineStyle);
  edges.append(el("path",{d,fill:"none",stroke:n.isSticker?"#888":"#737373","stroke-width":n.isSticker?1.5:2,"stroke-dasharray":n.isSticker?"3 5":lineStyle==="original"?"4 4":lineStyle==="dotted"?"1 7":"none","stroke-linecap":lineStyle==="dotted"||n.isSticker?"round":"butt","stroke-linejoin":"round"}));
  include(box.x,box.y,box.w,box.h);
 }
 for(let i=0;i<nodes.length;i++){
  check(signal);
  const n=nodes[i],node=copies[i],label=node.firstElementChild,s=getComputedStyle(node);
  const w=n.width,h=n.height,x=n.x-w/2,y=n.y-h/2,origin={left:measured[i].left-x,top:measured[i].top-y};
  if(o.scope==="view"&&!intersects({x,y,w,h},view))continue;
  const unit=el("g");shapes.append(unit);
  boxes.push({x,y,w,h});include(x-1,y-1,w+2,h+2);
  if(!n.isPlainText){
   const radii=[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomRightRadius,s.borderBottomLeftRadius].map(v=>parseFloat(v)||0);
   const d=rounded(x,y,w,h,radii);
   // Vector approximation of the editor shadow; no bitmap/filter dependency.
   unit.append(el("path",{d,transform:"translate(0 4)",fill:"#000","fill-opacity":".07"}));include(x,y,w,h+4);
   unit.append(el("path",{d,fill:s.backgroundColor,stroke:s.borderTopColor,"stroke-width":parseFloat(s.borderTopWidth)||1}));
   if(n.isSticker){const f=Math.min(25,w/3,h/3);unit.append(el("path",{d:"M "+(x+w-f)+" "+(y+h-2)+" L "+(x+w-2)+" "+(y+h-f)+" L "+(x+w-2)+" "+(y+h-2)+" Z",fill:"#000","fill-opacity":".08"}));}
  }
  textRuns(label,origin,unit,include,ctx);
  if(i%20===19)await pause();
 }
 }finally{host.remove();}
 if(!boxes.length)throw Error("В этой области нет узлов. Выберите всю карту или переместите карту на экране.");
 if(o.scope==="view"){x0=view.x;y0=view.y;x1=x0+view.w;y1=y0+view.h;}
 const p=o.scope==="view"?0:pad[o.padding];
 const bounds={x:x0-p,y:y0-p,w:Math.max(1,x1-x0+2*p),h:Math.max(1,y1-y0+2*p)};
 return {group,bounds,boxes,edgeBoxes,background,count:boxes.length,minFont:Math.min(...nodes.map(n=>n.fontSize||14))};
}
function svgFor(s,o,b=s.bounds,pdf=false){
 const svg=el("svg",{xmlns:NS,width:b.w,height:b.h,viewBox:[b.x,b.y,b.w,b.h].join(" "),overflow:"hidden"});
 if(o.bg!=="transparent")svg.append(el("rect",{x:b.x,y:b.y,width:b.w,height:b.h,fill:o.bg==="white"?"#fff":s.background}));
 if(o.grid){const defs=el("defs"),pattern=el("pattern",{id:"uniGrid",width:32,height:32,patternUnits:"userSpaceOnUse"});pattern.append(el("circle",{cx:6.4,cy:9.6,r:1,fill:"#000","fill-opacity":".05"}));defs.append(pattern);svg.append(defs,el("rect",{x:b.x,y:b.y,width:b.w,height:b.h,fill:"url(#uniGrid)"}));}
 // Limit each printed tile to its intersecting geometry.
 const g=b===s.bounds?s.group.cloneNode(true):el("g");
 if(b!==s.bounds){
  for(const [index,list] of [s.edgeBoxes,s.boxes].entries()){
   const layer=el("g"),items=s.group.children[index].children;
   const bleed={x:b.x-5,y:b.y-5,w:b.w+10,h:b.h+10};
   list.forEach((rect,i)=>{if(intersects(rect,bleed))layer.append(items[i].cloneNode(true));});
   g.append(layer);
  }
 }
 if(pdf)g.querySelectorAll("text").forEach(t=>t.remove());
 svg.append(g);return svg;
}
const xml=svg=>new XMLSerializer().serializeToString(svg);
function bestScale(s){
 const {w,h}=s.bounds,c=cap();
 let scale=Math.floor(100*Math.min(4,c.side/w,c.side/h,Math.sqrt(c.area/w/h)))/100;
 while(scale>0 && Math.ceil(w*scale)*Math.ceil(h*scale)>c.area)scale=Math.round(scale*100-1)/100;
 return scale;
}
function checkedSize(s,o){
 const z=pngSize(s,o),c=cap();
 if(!Number.isFinite(o.ratio)||o.ratio<.1||o.ratio>8||z.w>c.side||z.h>c.side||z.w*z.h>c.area)
  throw Error("Слишком большой PNG. Лимит стороны "+c.side+" px, площади "+c.area/1e6+" Мп. "+(bestScale(s)>=.1?"Выберите «Авто» или PDF.":"Выберите отдельную ветку, SVG или PDF."));
 return z;
}
function pngSize(s,o){return {w:Math.max(1,Math.ceil(s.bounds.w*o.ratio)),h:Math.max(1,Math.ceil(s.bounds.h*o.ratio))};}
async function png(s,o,signal){
 const {w,h}=checkedSize(s,o);
 const svg=svgFor(s,o);svg.setAttribute("width",w);svg.setAttribute("height",h);
 const url=URL.createObjectURL(new Blob([xml(svg)],{type:"image/svg+xml;charset=utf-8"}));const canvas=document.createElement("canvas");
 try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error("Не удалось отрисовать карту. Попробуйте SVG."));img.src=url;});check(signal);canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");if(!ctx)throw Error("Не хватает памяти. Снизьте масштаб PNG.");ctx.drawImage(img,0,0,w,h);const blob=await uniExportBlob(canvas,"image/png");check(signal);return blob;}finally{canvas.width=canvas.height=1;URL.revokeObjectURL(url);}
}
const paper={A4:[595.28,841.89],A3:[841.89,1190.55],A2:[1190.55,1683.78]};
function pages(s,o){
 const b=s.bounds;
 if(o.mode==="digital"){if(b.w*.75>14400||b.h*.75>14400)throw Error("Размер листа превышает 200 дюймов. Выберите печать на нескольких листах или SVG.");return [{b,w:b.w*.75,h:b.h*.75,k:.75,x:0,y:0}];}
 let [w,h]=paper[o.paper];if(o.orientation==="landscape"||(o.orientation==="auto"&&b.w>b.h))[w,h]=[h,w];
 const m=o.margin*72/25.4,aw=w-2*m,ah=h-2*m-(o.mode==="multi"?14:0);
 if(aw<=0||ah<=0)throw Error("Уменьшите поля страницы.");
 if(o.mode==="print"){const k=Math.min(aw/b.w,ah/b.h);return [{b,w,h,k,x:m+(aw-b.w*k)/2,y:m+(ah-b.h*k)/2}];}
 const k=.75,tw=aw/k,th=ah/k,over=Math.min(o.overlap*96/25.4,tw/3,th/3);
 const nx=Math.max(1,Math.ceil((b.w-over)/(tw-over))),ny=Math.max(1,Math.ceil((b.h-over)/(th-over)));
 if(nx*ny>250)throw Error("Больше 250 страниц. Увеличьте размер бумаги или выберите одну ветку.");
 const out=[];for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)out.push({b:{x:b.x+i*(tw-over),y:b.y+j*(th-over),w:tw,h:th},w,h,k,x:m,y:m});return out;
}
// Write selectable text ourselves. svg2pdf otherwise substitutes the metrics
// of a fallback font, which makes the last words spill over note borders.
function pdfText(doc,s){
 const seen=new Set(),runs=[];
 for(const text of s.group.querySelectorAll("text")){
  const get=key=>text.getAttribute(key);
  const style=(Number(get("font-weight"))>=600?"bold":"")+(get("font-style")==="italic"?"italic":"")||"normal";
  const value=text.textContent.normalize("NFC").replace(/\t/g,"    ");
  doc.setFont("NotoSans",style);
  const font=doc.getFont().metadata;
  for(const char of value){
   const key=style+char;
   if(seen.has(key))continue;
   if(char.codePointAt(0)>65535||!font.characterToGlyph(char.codePointAt(0)))
    throw Error("Шрифт PDF не содержит «"+char+"». Чтобы сохранить все символы, выберите PNG или SVG.");
   seen.add(key);
  }
  const size=+get("font-size"),w=+get("textLength");
  doc.setFontSize(size);
  const advance=doc.getTextWidth(value);
  if(!advance)continue;
  const color=get("fill").match(/[\d.]+/g).slice(0,3).map(Number);
  runs.push({value,style,size,color,w,x:+get("x"),y:+get("y"),scale:w/advance});
 }
 return runs;
}
function paintText(doc,runs,p){
 const {b,k}=p;
 for(const r of runs){
  if(r.x+r.w<b.x||r.x>b.x+b.w||r.y+r.size*.35<b.y||r.y-r.size>b.y+b.h)continue;
  doc.setFont("NotoSans",r.style).setFontSize(r.size*k);
  doc.setTextColor(...r.color);
  doc.text(r.value,p.x+(r.x-b.x)*k,p.y+(r.y-b.y)*k,{horizontalScale:r.scale});
 }
}
async function pdf(s,o,signal,progress=()=>{}){
 check(signal);
 const pp=pages(s,o),J=window.jspdf?.jsPDF;if(!J||!window.UNI_EXPORT_FONT)throw Error("Шрифт или модуль PDF не загрузился. Обновите страницу.");
 const p0=pp[0],doc=new J({unit:"pt",format:[p0.w,p0.h],orientation:p0.w>p0.h?"landscape":"portrait",compress:true,putOnlyUsedFonts:true});
 if(typeof doc.svg!=="function")throw Error("Модуль PDF недоступен. Обновите страницу.");
 for(const [style,data] of Object.entries({normal:window.UNI_EXPORT_FONT,bold:window.UNI_EXPORT_FONT_BOLD,italic:window.UNI_EXPORT_FONT_ITALIC,bolditalic:window.UNI_EXPORT_FONT_BOLDITALIC})){if(!data)throw Error("Missing PDF font: "+style);const name="NotoSans-"+style+".ttf";doc.addFileToVFS(name,data);doc.addFont(name,"NotoSans",style);}
 const runs=pdfText(doc,s);
 for(let i=0;i<pp.length;i++){
  check(signal);const p=pp[i];if(i)doc.addPage([p.w,p.h],p.w>p.h?"landscape":"portrait");
  const svg=svgFor(s,o,p.b,true);svg.style.cssText="position:fixed;left:-100000px;top:0;pointer-events:none";document.body.append(svg);
  try{
   doc.saveGraphicsState();
   // A stroked rectangle consumes the path. Clip the unfinished path instead
   // so strict PDF readers don't end up with an empty clipping region.
   doc.rect(p.x,p.y,p.b.w*p.k,p.b.h*p.k,null);
   doc.clip();doc.discardPath();
   await doc.svg(svg,{x:p.x,y:p.y,width:p.b.w*p.k,height:p.b.h*p.k});
   paintText(doc,runs,p);
   doc.restoreGraphicsState();
  }finally{svg.remove();}
  if(o.mode==="multi"){doc.setFont("NotoSans","normal");doc.setTextColor(65,65,65);doc.setFontSize(9);doc.text((i+1)+" / "+pp.length,p.w/2,p.h-8,{align:"center"});}
  progress("PDF "+(i+1)+" / "+pp.length);await pause();
 }
 check(signal);return doc.output("blob");
}
function open(){
 if(document.getElementById("uniExportV2"))return;
 if(state.inlineEditingId)closeInlineEditor(true);
 const back=document.querySelector("#exportContainer button");
 const modal=document.createElement("div");
 modal.id="uniExportV2";modal.setAttribute("role","dialog");
 modal.setAttribute("aria-modal","true");modal.setAttribute("aria-labelledby","exportTitle");
 modal.innerHTML=`
 <section>
  <header><h2 id="exportTitle">Экспорт карты <small>2.0</small></h2><button data-close aria-label="Закрыть">×</button></header>
  <div class="ex-content">
   <div class="ex-formats" role="group" aria-label="Формат файла">
    <button aria-pressed="true" data-format="PDF">PDF</button>
    <button aria-pressed="false" data-format="PNG">PNG</button>
    <button aria-pressed="false" data-format="SVG">SVG</button>
   </div>
   <div class="ex-preview" aria-label="Предпросмотр"></div>
   <p data-hint></p>
   <div class="ex-fields">
    <label>Область карты<select name="scope"><option value="all">Вся карта</option><option value="visible">Видимые узлы</option><option value="branch">Выбранная ветка</option><option value="view">Как на экране</option></select></label>
    <label data-png>Масштаб PNG<select name="quality"><option value="auto">Авто · до 4×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option><option value="custom">Свой масштаб</option></select></label>
    <label data-custom>Масштаб от 0,1 до 8<input name="ratio" type="number" min=".1" max="8" step=".1" value="3" inputmode="decimal"></label>
    <label data-pdf>Формат PDF<select name="mode"><option value="digital">Единый лист</option><option value="print">Печать на листе</option><option value="multi">Несколько листов</option></select></label>
    <label data-paper>Бумага<select name="paper"><option>A4</option><option>A3</option><option>A2</option></select></label>
    <label data-paper>Ориентация<select name="orientation"><option value="auto">Авто</option><option value="portrait">Книжная</option><option value="landscape">Альбомная</option></select></label>
    <label data-paper>Поля, мм<input name="margin" type="number" min="0" max="50" value="10" inputmode="numeric"></label>
    <label data-multi>Нахлёст, мм<input name="overlap" type="number" min="0" max="30" value="5" inputmode="numeric"></label>
   </div>
   <details><summary>Фон, отступы и содержимое</summary>
    <div class="ex-fields">
     <label>Фон<select name="bg"><option value="original">Как на карте</option><option value="white">Белый</option><option value="transparent">Прозрачный</option></select></label>
     <label data-padding>Отступы<select name="padding"><option value="none">Нет</option><option value="compact">12 px</option><option value="normal" selected>32 px</option><option value="spacious">64 px</option></select></label>
    </div>
    <div class="ex-checks">
     <label><input type="checkbox" name="notes" checked> Заметки</label>
     <label><input type="checkbox" name="grid"> Сетка</label>
     <label data-collapse><input type="checkbox" name="collapsed" checked> Раскрыть свёрнутые ветки</label>
    </div>
   </details>
  </div>
  <footer>
   <p data-info role="status" aria-live="polite"></p>
   <button data-export disabled>Создать PDF</button><button data-cancel hidden>Отменить</button>
  </footer>
 </section>`;
 document.body.append(modal);
 const q=s=>modal.querySelector(s),field=n=>q('[name="'+n+'"]'),value=n=>field(n).value;
 const info=q("[data-info]"),preview=q(".ex-preview"),submit=q("[data-export]"),cancel=q("[data-cancel]");
 const app=document.getElementById("uniApp");
 app.inert=true;back.disabled=true;
 let format="PDF",controller,timer,current,cached,saving=false;
 function options(){
  return {format,scope:value("scope"),mode:value("mode"),paper:value("paper"),orientation:value("orientation"),
   margin:field("margin").valueAsNumber,overlap:field("overlap").valueAsNumber,
   ratio:value("quality")==="custom"?field("ratio").valueAsNumber:Number(value("quality")),
   bg:value("bg"),padding:value("padding"),notes:field("notes").checked,grid:field("grid").checked,collapsed:field("collapsed").checked};
 }
 function message(msg,error=false){info.textContent=msg;info.classList.toggle("ex-error",error);}
 function refresh(){
  if(saving)return;
  controller?.abort();clearTimeout(timer);
  current=null;submit.disabled=true;
  const o=options(),isPdf=format==="PDF",paper=isPdf&&o.mode!=="digital",png=format==="PNG";
  for(const [sel,show] of [["png",png],["custom",png&&value("quality")==="custom"],["pdf",isPdf],["paper",paper],
    ["multi",paper&&o.mode==="multi"],["collapse",["all","branch"].includes(o.scope)],["padding",o.scope!=="view"]]){
   modal.querySelectorAll("[data-"+sel+"]").forEach(n=>n.hidden=!show);
  }
  q("[data-hint]").textContent=isPdf?(o.mode==="multi"?"Показан первый лист. Граница может пройти через узел.":"Векторный PDF. Текст можно выделять и копировать."):
   png?"Изображение для уроков, презентаций и чатов.":"Векторная карта для редактирования и масштабирования.";
  submit.textContent="Создать "+format;
  message("Готовим предпросмотр…");
  timer=setTimeout(()=>prepare(o),60);
 }
 async function prepare(o){
  const job=controller=new AbortController();
  try{
   for(const input of modal.querySelectorAll('input[type="number"]')){
    if(!input.closest("[hidden]")&&(!input.value||!input.validity.valid))throw Error("Проверьте значение в поле «"+input.parentNode.textContent.trim()+"».");
   }
   const key=JSON.stringify([o.scope,o.collapsed,o.notes,o.padding]);
   if(cached?.key!==key){
    const snapshot=await scene(o,job.signal);check(job.signal);cached={key,snapshot};
   }
   const s=cached.snapshot;
   let svg,summary=s.count+" "+(s.count%100>=11&&s.count%100<=14?"элементов":s.count%10===1?"элемент":[2,3,4].includes(s.count%10)?"элемента":"элементов")+" · ";
   if(o.format==="PDF"){
    const pp=pages(s,o),p=pp[0],pt=s.minFont*p.k;
    summary+=pp.length+" стр. · текст от "+pt.toFixed(1)+" pt";
    if(pt<8)summary+=" · Мелкий текст. Попробуйте несколько листов.";
    if(o.mode!=="digital"){
     svg=el("svg",{viewBox:"0 0 "+p.w+" "+p.h});
     svg.append(el("rect",{width:p.w,height:p.h,fill:"white",stroke:"#aaa"}));
     const inner=svgFor(s,o,p.b);
     for(const [k,v] of Object.entries({x:p.x,y:p.y,width:p.b.w*p.k,height:p.b.h*p.k}))inner.setAttribute(k,v);
     svg.append(inner);
    }
   }else if(o.format==="PNG"){
    if(value("quality")==="auto")o.ratio=bestScale(s);
    const z=checkedSize(s,o);
    summary+=z.w+" × "+z.h+" px · "+o.ratio+"×";
   }else summary+=Math.ceil(s.bounds.w)+" × "+Math.ceil(s.bounds.h)+" px";
   svg??=svgFor(s,o);
   preview.classList.toggle("ex-transparent",o.bg==="transparent");
   preview.replaceChildren(svg);
   message(summary);current={o,s,summary};submit.disabled=false;
  }catch(e){if(!job.signal.aborted){preview.replaceChildren();message(e.message,true);}}
 }
 function busy(b){
  saving=b;cancel.hidden=!b;submit.hidden=b;
  q(".ex-content").inert=b;
  if(b)cancel.focus();else if(!document.getElementById("uniExportReady"))submit.focus();
 }
 async function save(){
  if(!current||saving)return;
  const {s,o,summary}=current;
  const job=controller=new AbortController(),signal=job.signal;
  busy(true);message("Создаём "+o.format+"…");
  try{
   await pause();check(signal);
   const blob=o.format==="SVG"?new Blob([xml(svgFor(s,o))],{type:"image/svg+xml;charset=utf-8"}):
    o.format==="PNG"?await png(s,o,signal):await pdf(s,o,signal,t=>message(t));
   check(signal);
   if(!blob.size)throw Error("Получен пустой файл. Попробуйте другой формат.");
   message(summary);
   uniExportReady(blob,"uni-map-"+getDateString()+"."+o.format.toLowerCase(),false);
  }catch(e){message(signal.aborted?"Создание отменено":e.message,!signal.aborted);}
  finally{if(modal.isConnected){busy(false);if(document.getElementById("uniExportReady"))modal.inert=true;}}
 }
 function close(){
  clearTimeout(timer);controller?.abort();modal.remove();
  app.inert=false;back.disabled=false;back.focus({preventScroll:true});
  document.removeEventListener("keydown",keyDown,true);
 }
 function keyDown(e){
  const ready=document.getElementById("uniExportReady");
  if(e.key==="Escape"){
   e.preventDefault();e.stopPropagation();
   if(ready)ready.querySelector("#uniExportClose").click();
   else if(saving)controller.abort();
   else close();
  }
  if(e.key==="Tab"){
   const focusable=[...(ready||modal).querySelectorAll('button,select,input,summary,a[href]')].filter(n=>!n.disabled&&n.getClientRects().length&&!n.closest("[inert]"));
   const from=e.shiftKey?focusable[0]:focusable.at(-1),to=e.shiftKey?focusable.at(-1):focusable[0];
   if(from===document.activeElement){e.preventDefault();to?.focus();}
  }
 }
 for(const button of modal.querySelectorAll("[data-format]"))button.onclick=()=>{
  format=button.dataset.format;
  for(const b of modal.querySelectorAll("[data-format]"))b.setAttribute("aria-pressed",String(b===button));
  refresh();
 };
 modal.addEventListener("input",refresh);
 modal.addEventListener("change",refresh);
 document.addEventListener("keydown",keyDown,true);
 q("[data-close]").onclick=close;submit.onclick=save;cancel.onclick=()=>controller?.abort();
 q("[data-format]").focus();refresh();
}
window.UniExportV2={open,scene,svgFor,pngSize,pages,png,pdf,bestScale};
})();
