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
 if(o.scope==="branch"&&!model.nodes.has(model.primarySelectedId))throw Error("Select a branch first.");
 if(o.notes&&(o.scope==="branch"||o.scope==="all"))for(const n of model.nodes.values())if(n.isSticker&&ids.has(n.noteAnchorId))ids.add(n.id);
 for(const id of ids){const n=model.nodes.get(id);if(!n||(!o.notes&&(n.isSticker||n.isPlainText)))ids.delete(id);}
 return ids;
}
function rounded(x,y,w,h,r){
 const k=Math.min(1,w/(r[0]+r[1]||1),w/(r[2]+r[3]||1),h/(r[0]+r[3]||1),h/(r[1]+r[2]||1));
 const [a,b,c,d]=r.map(v=>v*k);
 return 'M '+(x+a)+' '+y+' H '+(x+w-b)+' Q '+(x+w)+' '+y+' '+(x+w)+' '+(y+b)+' V '+(y+h-c)+' Q '+(x+w)+' '+(y+h)+' '+(x+w-c)+' '+(y+h)+' H '+(x+d)+' Q '+x+' '+(y+h)+' '+x+' '+(y+h-d)+' V '+(y+a)+' Q '+x+' '+y+' '+(x+a)+' '+y+' Z';
}
function textRuns(label,origin,group,include){
 const walker=document.createTreeWalker(label,NodeFilter.SHOW_TEXT),range=document.createRange(),ctx=document.createElement("canvas").getContext("2d");
 let t;
 while((t=walker.nextNode())){
  const s=getComputedStyle(t.parentElement),size=parseFloat(s.fontSize),bold=Number(s.fontWeight)>=600||s.fontWeight==="bold",italic=s.fontStyle==="italic",under=!!t.parentElement.closest("u");
  ctx.font=[s.fontStyle,s.fontWeight,s.fontSize,s.fontFamily].join(" ");
  const m=ctx.measureText("Mg"),a=m.fontBoundingBoxAscent??size*.8,d=m.fontBoundingBoxDescent??size*.2;
  let run=null,offset=0;
  const flush=()=>{if(!run)return;const x=run.left-origin.left,y=run.top-origin.top+(run.height-a-d)/2+a;
   group.append(el("text",{x,y,fill:s.color,"font-family":s.fontFamily,"font-size":size,"font-weight":bold?"bold":"normal","font-style":italic?"italic":"normal","xml:space":"preserve"},run.text));
   if(under)group.append(el("path",{d:"M "+x+" "+(y+size*.1)+" H "+(run.right-origin.left),stroke:s.color,"stroke-width":Math.max(1,size/16)}));
   include(x,run.top-origin.top,run.right-run.left,run.height);run=null;};
  const parts=typeof Intl.Segmenter==="function"?Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(t.nodeValue),v=>v.segment):Array.from(t.nodeValue);
  for(const p of parts){range.setStart(t,offset);offset+=p.length;range.setEnd(t,offset);const r=range.getBoundingClientRect();if(!r.width||!r.height){flush();continue;}
   if(!run||Math.abs(r.top-run.top)>.5||Math.abs(r.left-run.right)>2){flush();run={text:p,left:r.left,right:r.right,top:r.top,height:r.height};}else{run.text+=p;run.right=r.right;}}
  flush();
 }
}
async function scene(o,signal,model=state){
 const ids=scopeIds(o,model),nodes=Array.from(model.nodes.values()).filter(n=>ids.has(n.id)).map(n=>({...n}));
 if(!nodes.length)throw Error("No elements in this scope.");
 const lineStyle=uniLineSelect.value,background=getComputedStyle(mapShell).backgroundColor;
 const view={x:-model.panX/model.scale,y:-model.panY/model.scale,w:mapShell.clientWidth/model.scale,h:mapShell.clientHeight/model.scale};
 const host=document.createElement("div");host.style.cssText="position:fixed;left:-100000px;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none;";
 host.setAttribute("aria-hidden","true");document.body.append(host);
 const group=el("g"),edges=el("g"),shapes=el("g");group.append(edges,shapes);
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 const include=(x,y,w,h)=>{if(![x,y,w,h].every(Number.isFinite))throw Error("Invalid geometry");x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x+w);y1=Math.max(y1,y+h);};
 const boxes=[],byId=new Map(nodes.map(n=>[n.id,n]));
 try{
 for(const n of nodes){
  const p=byId.get(n.isSticker?n.noteAnchorId:n.parentId);
  if(!p||n.isPlainText||p.isPlainText)continue;
  const d=n.isSticker?"M "+p.x+" "+p.y+" L "+n.x+" "+n.y:uniConnectionPath(p.x,p.y,n.x,n.y,lineStyle);
  edges.append(el("path",{d,fill:"none",stroke:n.isSticker?"#888":"#737373","stroke-width":n.isSticker?1.5:2,"stroke-dasharray":n.isSticker?"3 5":lineStyle==="original"?"4 4":lineStyle==="dotted"?"1 7":"none","stroke-linecap":lineStyle==="dotted"||n.isSticker?"round":"butt","stroke-linejoin":"round"}));
  include(Math.min(p.x,n.x)-2,Math.min(p.y,n.y)-2,Math.abs(p.x-n.x)+4,Math.abs(p.y-n.y)+4);
 }
 const origin=host.getBoundingClientRect();
 for(let i=0;i<nodes.length;i++){
  check(signal);const n=nodes[i],node=document.createElement("div");
  node.className="node "+(n.isPlainText?"plain-text":getShapeClass(n.shape))+(n.isSticker?" sticker":"");
  Object.assign(node.style,{left:n.x+"px",top:n.y+"px",width:n.width+"px",height:n.height+"px",background:n.isPlainText?"transparent":n.color||"#fff9c4",transition:"none",transform:"translate(-50%, -50%)"});
  const label=document.createElement("span");label.className="node-label";label.style.color=n.isPlainText?"#333333":getContrastColor(n.color);label.style.fontSize=(n.fontSize||14)+"px";label.innerHTML=sanitizeNodeHtml(n.text);node.append(label);host.append(node);
  // Preserve all note text, including content hidden by the editor's scrolling box.
  if(n.isSticker){label.style.maxHeight="none";label.style.overflow="visible";const extra=label.scrollHeight+34;if(extra>node.offsetHeight)node.style.height=extra+"px";}
  const r=node.getBoundingClientRect(),s=getComputedStyle(node),x=r.left-origin.left,y=r.top-origin.top,w=r.width,h=r.height;
  boxes.push({x,y,w,h});include(x-1,y-1,w+2,h+2);
  if(!n.isPlainText){
   const radii=[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomRightRadius,s.borderBottomLeftRadius].map(v=>parseFloat(v)||0);
   const d=rounded(x,y,w,h,radii);
   // Vector approximation of the editor shadow; no bitmap/filter dependency.
   shapes.append(el("path",{d,transform:"translate(0 4)",fill:"#000","fill-opacity":".07"}));include(x,y,w,h+4);
   shapes.append(el("path",{d,fill:s.backgroundColor,stroke:s.borderTopColor,"stroke-width":parseFloat(s.borderTopWidth)||1}));
   if(n.isSticker){const f=Math.min(25,w/3,h/3);shapes.append(el("path",{d:"M "+(x+w-f)+" "+(y+h-2)+" L "+(x+w-2)+" "+(y+h-f)+" L "+(x+w-2)+" "+(y+h-2)+" Z",fill:"#000","fill-opacity":".08"}));}
  }
  textRuns(label,origin,shapes,include);node.remove();
  if(i%20===19)await pause();
 }
 }finally{host.remove();}
 if(o.scope==="view"){x0=view.x;y0=view.y;x1=x0+view.w;y1=y0+view.h;}
 const p=o.scope==="view"?0:pad[o.padding];
 const bounds={x:x0-p,y:y0-p,w:Math.max(1,x1-x0+2*p),h:Math.max(1,y1-y0+2*p)};
 return {group,bounds,boxes,background,count:nodes.length,minFont:Math.min(...nodes.map(n=>n.fontSize||14))};
}
function svgFor(s,o,b=s.bounds,pdf=false){
 const svg=el("svg",{xmlns:NS,width:b.w,height:b.h,viewBox:[b.x,b.y,b.w,b.h].join(" "),overflow:"hidden"});
 if(o.bg!=="transparent")svg.append(el("rect",{x:b.x,y:b.y,width:b.w,height:b.h,fill:o.bg==="white"?"#fff":s.background}));
 if(o.grid){const defs=el("defs"),pattern=el("pattern",{id:"uniGrid",width:32,height:32,patternUnits:"userSpaceOnUse"});pattern.append(el("circle",{cx:6.4,cy:9.6,r:1,fill:"#000","fill-opacity":".05"}));defs.append(pattern);svg.append(defs,el("rect",{x:b.x,y:b.y,width:b.w,height:b.h,fill:"url(#uniGrid)"}));}
 const g=s.group.cloneNode(true);
 if(pdf)g.querySelectorAll("text").forEach(t=>{t.setAttribute("font-family","NotoSans");});
 svg.append(g);return svg;
}
const xml=svg=>new XMLSerializer().serializeToString(svg);
function pngSize(s,o){return {w:Math.max(1,Math.ceil(s.bounds.w*o.ratio)),h:Math.max(1,Math.ceil(s.bounds.h*o.ratio))};}
async function png(s,o,signal){
 const {w,h}=pngSize(s,o),c=cap();
 if(w>c.side||h>c.side||w*h>c.area)throw Error("Requested PNG exceeds the safe canvas limit. Choose a lower quality, SVG or PDF.");
 const svg=svgFor(s,o);svg.setAttribute("width",w);svg.setAttribute("height",h);
 const url=URL.createObjectURL(new Blob([xml(svg)],{type:"image/svg+xml;charset=utf-8"}));const canvas=document.createElement("canvas");
 try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=()=>no(Error("SVG rasterization failed"));img.src=url;});check(signal);canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas unavailable");ctx.drawImage(img,0,0,w,h);const blob=await uniExportBlob(canvas,"image/png");check(signal);return blob;}finally{canvas.width=canvas.height=1;URL.revokeObjectURL(url);}
}
const paper={A4:[595.28,841.89],A3:[841.89,1190.55],A2:[1190.55,1683.78]};
function pages(s,o){
 const b=s.bounds;
 if(o.mode==="digital"){if(b.w*.75>14400||b.h*.75>14400)throw Error("Digital page exceeds 200 inches. Choose Multi-page.");return [{b,w:b.w*.75,h:b.h*.75,k:.75,x:0,y:0}];}
 let [w,h]=paper[o.paper];if(o.orientation==="landscape"||(o.orientation==="auto"&&b.w>b.h))[w,h]=[h,w];
 const m=o.margin*72/25.4,aw=w-2*m,ah=h-2*m-(o.mode==="multi"?14:0);
 if(aw<=0||ah<=0)throw Error("Margins are too large.");
 if(o.mode==="print"){const k=Math.min(aw/b.w,ah/b.h);return [{b,w,h,k,x:m+(aw-b.w*k)/2,y:m+(ah-b.h*k)/2}];}
 const k=.75,tw=aw/k,th=ah/k,over=Math.min(o.overlap*96/25.4,tw/3,th/3);
 const nx=Math.max(1,Math.ceil((b.w-over)/(tw-over))),ny=Math.max(1,Math.ceil((b.h-over)/(th-over)));
 if(nx*ny>250)throw Error("More than 250 pages. Choose larger paper or Digital Canvas.");
 const out=[];for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)out.push({b:{x:b.x+i*(tw-over),y:b.y+j*(th-over),w:tw,h:th},w,h,k,x:m,y:m});return out;
}
async function pdf(s,o,signal,progress){
 const pp=pages(s,o),J=window.jspdf?.jsPDF;if(!J||!window.UNI_EXPORT_FONT)throw Error("PDF dependencies unavailable.");
 const p0=pp[0],doc=new J({unit:"pt",format:[p0.w,p0.h],orientation:p0.w>p0.h?"landscape":"portrait",compress:true,putOnlyUsedFonts:true});
 if(typeof doc.svg!=="function")throw Error("Vector PDF renderer unavailable.");
 for(const [style,data] of Object.entries({normal:window.UNI_EXPORT_FONT,bold:window.UNI_EXPORT_FONT_BOLD,italic:window.UNI_EXPORT_FONT_ITALIC,bolditalic:window.UNI_EXPORT_FONT_BOLDITALIC})){if(!data)throw Error("Missing PDF font: "+style);const name="NotoSans-"+style+".ttf";doc.addFileToVFS(name,data);doc.addFont(name,"NotoSans",style);}
 for(let i=0;i<pp.length;i++){
  check(signal);const p=pp[i];if(i)doc.addPage([p.w,p.h],p.w>p.h?"landscape":"portrait");
  const svg=svgFor(s,o,p.b,true);svg.style.cssText="position:fixed;left:-100000px;top:0;pointer-events:none";document.body.append(svg);
  try{doc.saveGraphicsState();doc.rect(p.x,p.y,p.b.w*p.k,p.b.h*p.k);doc.clip();doc.discardPath();await doc.svg(svg,{x:p.x,y:p.y,width:p.b.w*p.k,height:p.b.h*p.k});doc.restoreGraphicsState();}finally{svg.remove();}
  if(o.mode==="multi"){doc.setFont("NotoSans","normal");doc.setFontSize(9);doc.text((i+1)+" / "+pp.length,p.w/2,p.h-8,{align:"center"});}
  progress("PDF "+(i+1)+" / "+pp.length);await pause();
 }
 check(signal);return doc.output("blob");
}
function open(){
 if(document.getElementById("uniExportV2"))return;
 const modal=document.createElement("div");modal.id="uniExportV2";modal.setAttribute("role","dialog");modal.setAttribute("aria-modal","true");modal.setAttribute("aria-label","Export map");
 modal.innerHTML='<section><header><strong>Export map</strong><button data-close aria-label="Close">×</button></header><div class="ex-fields"><label>Format<select name="format"><option>PDF</option><option>PNG</option><option>SVG</option></select></label><label>Scope<select name="scope"><option value="all">Entire map</option><option value="visible">Visible structure</option><option value="branch">Selected branch</option><option value="view">Current view</option></select></label><label data-png>Quality<select name="quality"><option value="1">Standard · 1×</option><option value="2">High · 2×</option><option value="4">Ultra · 4×</option><option value="custom">Custom</option></select></label><label data-custom>Custom scale<input name="ratio" type="number" min=".1" max="8" step=".1" value="3"></label><label data-pdf>Page mode<select name="mode"><option value="digital">Digital Canvas</option><option value="print">Print Ready</option><option value="multi">Multi-page</option></select></label><label data-paper>Paper<select name="paper"><option>A4</option><option>A3</option><option>A2</option></select></label><label data-paper>Orientation<select name="orientation"><option value="auto">Auto</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label><label data-paper>Margins (mm)<input name="margin" type="number" min="0" max="50" value="10"></label><label data-multi>Overlap (mm)<input name="overlap" type="number" min="0" max="30" value="5"></label><label>Background<select name="bg"><option value="original">Original</option><option value="white">White</option><option value="transparent">Transparent</option></select></label><label>Padding<select name="padding"><option value="none">None</option><option value="compact">Compact</option><option value="normal" selected>Normal</option><option value="spacious">Spacious</option></select></label></div><div class="ex-checks"><label><input type="checkbox" name="notes" checked> Include notes</label><label><input type="checkbox" name="grid"> Include grid</label><label><input type="checkbox" name="collapsed" checked> Include collapsed branches</label></div><div class="ex-preview" aria-label="Preview"></div><p data-info role="status"></p><footer><button data-preview>Preview</button><button data-export>Export</button><button data-cancel hidden>Cancel</button></footer></section>';
 document.body.append(modal);const q=s=>modal.querySelector(s),v=n=>q('[name="'+n+'"]'),info=q("[data-info]"),preview=q(".ex-preview");
 let controller=null,revision=0;
 const opts=()=>({format:v("format").value,scope:v("scope").value,mode:v("mode").value,paper:v("paper").value,orientation:v("orientation").value,margin:Number(v("margin").value),overlap:Number(v("overlap").value),ratio:Number(v("quality").value==="custom"?v("ratio").value:v("quality").value),bg:v("bg").value,padding:v("padding").value,notes:v("notes").checked,grid:v("grid").checked,collapsed:v("collapsed").checked});
 function refresh(){const o=opts();for(const [sel,show] of [["[data-png]",o.format==="PNG"],["[data-custom]",o.format==="PNG"&&v("quality").value==="custom"],["[data-pdf]",o.format==="PDF"],["[data-paper]",o.format==="PDF"&&o.mode!=="digital"],["[data-multi]",o.format==="PDF"&&o.mode==="multi"]])modal.querySelectorAll(sel).forEach(n=>n.hidden=!show);v("collapsed").disabled=!["all","branch"].includes(o.scope);v("padding").disabled=o.scope==="view";}
 function describe(s,o){let msg=s.count+" elements · "+Math.ceil(s.bounds.w)+" × "+Math.ceil(s.bounds.h)+" map px";
 if(o.format==="PNG"){const z=pngSize(s,o),c=cap();msg+=" · "+z.w+" × "+z.h+" px · ~"+Math.ceil(z.w*z.h*4/1048576)+" MiB raw canvas";if(z.w>c.side||z.h>c.side||z.w*z.h>c.area)msg+=" · exceeds safe limit";}
 if(o.format==="PDF"){const p=pages(s,o);msg+=" · "+p.length+" page(s) · smallest text ~"+(s.minFont*p[0].k).toFixed(1)+" pt";if(s.minFont*p[0].k<8)msg+=" · warning: small print";if(o.mode==="multi")msg+=" · preview: first page; tiles may split elements";}
 return msg;}
 function busy(b){q("[data-export]").disabled=b;q("[data-preview]").disabled=b;q("[data-cancel]").hidden=!b;modal.querySelectorAll("input,select").forEach(n=>n.disabled=b);if(!b)refresh();}
 async function run(exporting){if(controller)return;const o=opts(),rev=++revision;controller=new AbortController();const signal=controller.signal;busy(true);info.textContent="Preparing map…";
 try{if(!Number.isFinite(o.ratio)||o.ratio<=0||o.ratio>8||o.margin<0||o.margin>50||o.overlap<0||o.overlap>30)throw Error("Invalid export settings.");
 const s=await scene(o,signal);check(signal);if(rev!==revision)return;
 let svg=svgFor(s,o);
 if(o.format==="PDF"&&o.mode!=="digital"){const p=pages(s,o)[0],page=el("svg",{viewBox:"0 0 "+p.w+" "+p.h});page.append(el("rect",{width:p.w,height:p.h,fill:"white",stroke:"#aaa"}));const inner=svgFor(s,o,p.b);inner.setAttribute("x",p.x);inner.setAttribute("y",p.y);inner.setAttribute("width",p.b.w*p.k);inner.setAttribute("height",p.b.h*p.k);page.append(inner);svg=page;}
 svg.style.width="100%";svg.style.height="100%";preview.replaceChildren(svg);info.textContent=describe(s,o);
 if(exporting){await pause();const blob=o.format==="SVG"?new Blob([xml(svgFor(s,o))],{type:"image/svg+xml;charset=utf-8"}):o.format==="PNG"?await png(s,o,signal):await pdf(s,o,signal,t=>info.textContent=t);check(signal);info.textContent="File ready · "+(blob.size/1024).toFixed(0)+" KB";uniExportReady(blob,"uni-map-"+getDateString()+"."+o.format.toLowerCase(),false);}
 }catch(e){info.textContent=e.name==="AbortError"?"Cancelled":e.message;console.error(e);}finally{controller=null;busy(false);}}
 modal.addEventListener("change",()=>{refresh();preview.replaceChildren();info.textContent="Preview to calculate output size.";});
 q("[data-preview]").onclick=()=>run(false);q("[data-export]").onclick=()=>run(true);q("[data-cancel]").onclick=()=>controller?.abort();
 q("[data-close]").onclick=()=>{if(controller){controller.abort();return;}modal.remove();};
 refresh();run(false);
}
window.UniExportV2={open,scene,svgFor,pngSize,pages,png,pdf};
const style=document.createElement("style");style.textContent="#uniExportV2{position:fixed;inset:0;z-index:1090;background:#0006;display:grid;place-items:center;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));box-sizing:border-box}#uniExportV2 section{background:#fff;color:#262626;border-radius:20px;padding:18px;width:min(100%,520px);max-height:100%;overflow:auto;box-sizing:border-box;display:grid;gap:12px}#uniExportV2 header,#uniExportV2 footer{display:flex;justify-content:space-between;align-items:center;gap:8px}#uniExportV2 header strong{font-size:20px}#uniExportV2 .ex-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}#uniExportV2 label{font-size:12px;display:grid;gap:4px}#uniExportV2 select,#uniExportV2 input[type=number]{width:100%;min-height:40px;border:1px solid #ccc;border-radius:9px;padding:6px;background:white;font-size:16px;box-sizing:border-box}#uniExportV2 .ex-checks{display:flex;flex-wrap:wrap;gap:12px}#uniExportV2 .ex-checks label{display:flex;align-items:center}#uniExportV2 .ex-preview{height:clamp(100px,24vh,240px);background:#eee;border-radius:10px;overflow:hidden}#uniExportV2 button{min-height:44px;border:1px solid #ccc;border-radius:12px;padding:8px 14px;background:white}#uniExportV2 [data-export]{background:#404040;color:white;flex:1}#uniExportV2 [hidden]{display:none!important}#uniExportV2 [data-info]{font-size:12px;overflow-wrap:anywhere;margin:0}";document.head.append(style);
})();
