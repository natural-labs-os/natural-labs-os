/** Local PNG export. No upload, no storage, no extra dependencies. */
export function downloadSummary(menu,date,warehouse){
  const canvas=document.createElement('canvas'),width=1000;canvas.width=width;
  const ctx=canvas.getContext('2d');const lines=[];
  function wrap(text,max){const result=[];let line='';for(const word of String(text).split(/\s+/)){if(line&&ctx.measureText(line+' '+word).width>max){result.push(line);line=word;}else line+=(line?' ':'')+word;while(ctx.measureText(line).width>max&&line.length>1){let cut=line.length-1;while(cut>1&&ctx.measureText(line.slice(0,cut)).width>max)cut--;result.push(line.slice(0,cut));line=line.slice(cut);}}if(line)result.push(line);return result;}
  ctx.font='32px sans-serif';const header=[...wrap(menu.providerName,880),...wrap(warehouse,880)];for(const d of menu.dishes)lines.push({names:wrap(d.name,730),count:d.count??0});
  canvas.height=330+header.length*44+lines.reduce((n,r)=>n+Math.max(1,r.names.length)*44+30,0);
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,canvas.height);ctx.fillStyle='#182d26';ctx.font='bold 42px sans-serif';ctx.fillText('NATURAL LABS',60,75);ctx.font='28px sans-serif';ctx.fillText('Resumen de almuerzos · '+date,60,126);let y=185;ctx.font='32px sans-serif';for(const h of header){ctx.fillText(h,60,y);y+=44;}y+=20;
  for(const r of lines){ctx.strokeStyle='#d8dfda';ctx.beginPath();ctx.moveTo(60,y-25);ctx.lineTo(940,y-25);ctx.stroke();ctx.font='32px sans-serif';for(const name of r.names){ctx.fillText(name,60,y+15);y+=44;}ctx.textAlign='right';ctx.fillText(String(r.count),940,y-29);ctx.textAlign='left';y+=30;}
  ctx.font='bold 40px sans-serif';ctx.fillText('TOTAL',60,y+30);ctx.textAlign='right';ctx.fillText(String(lines.reduce((n,r)=>n+r.count,0)),940,y+30);
  canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`almuerzos-${date}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png');
}
