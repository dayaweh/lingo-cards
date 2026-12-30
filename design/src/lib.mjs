// Blocos de desenho para o FigCraft: cada função devolve um nó de node.create.
import fs from 'node:fs'; import svgpath from 'svgpath'; import {execFileSync} from 'node:child_process'; import path from 'node:path';
const root = path.resolve(import.meta.dirname,'..');
export const clean = o => Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined));
let font='Lexend'; export const setFont=f=>{font=f};
// Caixa com auto layout. w/h: número = fixo, 'fill' = preenche, omitido = abraça o conteúdo.
export function box(dir,{w,h,name,x,y,abs,...p}={},children=[]){
  const s=v=>v==='fill'?'fill':typeof v==='number'?'fixed':'hug';
  return clean({type:'frame',name:name||(dir==='vertical'?'Coluna':'Linha'),x,y,width:typeof w==='number'?w:undefined,height:typeof h==='number'?h:undefined,
    props:clean({fill:'none',...p,layout:dir,sizingH:s(w),sizingV:s(h),absolute:abs}),children:children.flat().filter(Boolean)});
}
export const row=(p,...c)=>box('horizontal',{crossAlign:'center',...p},c);
export const col=(p,...c)=>box('vertical',p,c);
export const free=({w,h,x,y,name,abs,...p},...c)=>clean({type:'frame',name:name||'Área',x,y,width:w,height:h,props:clean({fill:'none',absolute:abs,...p}),children:c.flat().filter(Boolean)});
export function text(s,size,weight,fill,{w,x,y,name,...p}={}){
  const wrap=typeof w==='number'||w==='fill';
  return clean({type:'text',text:s,name:name||s.slice(0,40),x,y,width:typeof w==='number'?w:undefined,
    props:clean({fontFamily:font,fontWeight:weight,fontSize:size,fill,lineHeight:Math.round(size*(size>30?1.18:1.45)),sizingH:w==='fill'?'fill':undefined,textAutoResize:wrap?'height':undefined,...p})});
}
export const rect=({w,h,x,y,name,abs,...p})=>clean({type:'rectangle',name:name||'Forma',x,y,width:w,height:h,props:clean({absolute:abs,...p})});
export const spacer=()=>box('horizontal',{w:'fill',h:1,name:'Espaço'});
const nodes=JSON.parse(fs.readFileSync(path.join(root,'node_modules/lucide-static/icon-nodes.json'),'utf8'));
const n=Number;
function toPath([tag,a]){
  if(tag==='path')return a.d;
  if(tag==='circle')return `M${n(a.cx)-n(a.r)} ${a.cy}a${a.r} ${a.r} 0 1 0 ${2*a.r} 0a${a.r} ${a.r} 0 1 0 ${-2*a.r} 0`;
  if(tag==='ellipse')return `M${n(a.cx)-n(a.rx)} ${a.cy}a${a.rx} ${a.ry} 0 1 0 ${2*a.rx} 0a${a.rx} ${a.ry} 0 1 0 ${-2*a.rx} 0`;
  if(tag==='line')return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
  if(tag==='polyline'||tag==='polygon')return 'M'+a.points+(tag==='polygon'?'Z':'');
  if(tag==='rect'){const r=n(a.rx||a.ry||0),x=n(a.x||0),y=n(a.y||0),w=n(a.width),h=n(a.height);
    return `M${x+r} ${y}h${w-2*r}a${r} ${r} 0 0 1 ${r} ${r}v${h-2*r}a${r} ${r} 0 0 1 ${-r} ${r}h${2*r-w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2*r-h}a${r} ${r} 0 0 1 ${r} ${-r}z`;}
  throw Error(tag);
}
export function icon(nm,size,color,sw=2.25){
  if(!nodes[nm])throw Error('ícone '+nm);
  const k=size/24;
  return {type:'frame',name:'Ícone '+nm,width:size,height:size,props:{fill:'none'},children:nodes[nm].map(e=>({type:'vector',name:nm,x:0,y:0,path:svgpath(toPath(e)).scale(k).round(3).toString(),props:{fill:'none',stroke:color,strokeWeight:sw*k,strokeCap:'round',strokeJoin:'round',strokeAlign:'center'}}))};
}
// Botão com base: a face fica sobre uma base mais escura de 4px.
export function press(base,{depth=4,r=14,w,name='Botão'},face){
  return box('vertical',{name,w,fill:base,cornerRadius:r,padding:[0,0,depth,0]},[face]);
}
const cli='C:/Program Files/ArtCraft/FigCraft/figcraft-cli.exe';
export function build({out,screens,shots,pages}){
  // Uma chamada: cria tudo; depois exporta cada tela em PNG, em paralelo pelo chamador.
  const cmds=[]; 
  for(const s of screens)cmds.push({command:'node.create',params:{...s,select:false}});
  const f=path.join(root,'.script.json'); fs.writeFileSync(f,JSON.stringify(cmds));
  const o=execFileSync(cli,['run',f,'--out',out],{encoding:'utf8',maxBuffer:1<<28});
  fs.rmSync(f); const bad=o.split('\n').filter(l=>/"warnings"|"error"/.test(l)); if(bad.length)console.log(bad.slice(0,3).map(l=>l.slice(0,600)).join('\n'));
  return o;
}
