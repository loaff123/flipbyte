// Original indexed pixel art
const colors=['101128','251e46','39295e','533776','734588','96518b','bd6389','e97c85',
  'fc997b','ffb878','ffdc96','fff4c7','314076','485b97','608daf','79ccc3',
  'bcfff2','f65d57','c73550','19244a','786baa','aeb0de'].map(c=>'#'+c)

function paint(w,h,data=new Uint8Array(w*h)){
  const dot=(x,y,c)=>{if(x>=0&&y>=0&&x<w&&y<h)data[y*w+x]=c}
  function bar(x,y,width,height,c){
    for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++)dot(i,j,c)
  }
  function line(x,y,u,v,c){
    const n=Math.max(Math.abs(u-x),Math.abs(v-y),1)
    for(let k=0;k<=n;k++)dot(Math.round(x+(u-x)*k/n),Math.round(y+(v-y)*k/n),c)
  }
  function disc(x,y,r,c){
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++)if(i*i+j*j<=r*r)dot(x+i,y+j,c)
  }
  return {data,bar,dot,line,disc}
}
function noise(seed){
  return n=>Math.floor(((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)*n)
}
function bay(){
  const w=192,h=112,frames=[],delays=[],random=noise(223)
  const {dot,bar,line,disc,data}=paint(w,h)
  for(let y=0;y<76;y++)bar(0,y,w,1,1+Math.floor(y/8))
  for(let i=0;i<100;i++)dot(random(w),random(40),[5,8,11,21][random(4)])
  for(const [x,y] of [[12,25],[85,9],[155,21],[104,32],[176,6]]){
    bar(x-1,y,3,1,10);bar(x,y-2,1,5,10);dot(x,y,11)
  }
  line(19,42,82,18,8);line(19,43,82,19,9)
  disc(50,30,20,8);disc(50,29,19,10);disc(46,26,16,11)
  for(let j=11;j<50;j++)for(let i=30;i<=70;i++){
    if((i-50)**2+(j-30)**2>380)continue
    const v=j+Math.floor((i-50)/3)
    if(v===24||v===25||v===37)dot(i,j,9)
    if(v>=40)dot(i,j,8)
  }
  for(let k=0;k<4;k++)line(19,44+k,82,20+k,[4,6,10,8][k])
  for(let k=0;k<22;k++){
    const x=random(w),y=39+random(23)
    bar(x,y,5+random(29),1,8);bar(x+6,y-1,2+random(12),1,9)
  }
  function ridge(xs,base,c,edge){
    for(let a=1;a<xs.length;a++){
      const [u,v]=xs[a-1],[q,r]=xs[a]
      for(let x=u;x<=q;x++){
        const y=Math.round(v+(r-v)*(x-u)/(q-u))+random(3)
        bar(x,y,1,base-y,c);bar(x,y,1,random(3),edge)
      }
    }
  }
  ridge([[0,48],[10,58],[28,63],[47,68],[80,53],[100,64],[128,48],[150,65],[192,47]],77,4,6)
  ridge([[0,60],[38,75],[68,71],[86,65],[103,71],[151,59],[192,55]],77,2,3)
  for(let y=76;y<h;y++)bar(0,y,w,1,y<85?13:y<100?12:19)
  for(let i=0;i<260;i++){
    const y=76+random(36),x=random(192)
    bar(x,y,2+random(10),1,[14,12,5,20,13][random(5)])
  }
  for(let y=76;y<h;y++){
    const l=7+random(18)
    bar(51-Math.floor(l/2)+random(9)-5,y,l,1,y<89?9:7)
    if(y%2===0)bar(42+random(11),y,random(17),1,11)
  }
  ridge([[92,112],[111,92],[132,82],[135,73],[157,73],[172,63],[192,64]],112,0,2)
  for(const [x,y,r] of [[184,70,36],[165,76,29],[174,76,24],[191,65,24],[124,88,14],[115,94,10]]){
    bar(x,y-r,1,r,0)
    for(let j=3;j<r-2;j++){
      const d=Math.floor(j/4)-(j%5===0?2:0)
      bar(x-d,y-r+j,2*d+1,1,0)
    }
  }
  bar(137,55,11,22,1);bar(138,53,8,23,10);bar(142,55,5,22,7);bar(145,55,3,22,3)
  bar(138,61,8,5,17);bar(143,61,4,5,18);bar(140,70,3,7,0)
  bar(134,52,17,3,0);bar(137,44,11,8,1);bar(138,45,8,6,9)
  bar(141,45,1,6,2);bar(135,43,15,2,0);bar(137,41,11,2,2);bar(139,39,7,2,0)
  bar(142,35,1,5,0);dot(142,35,11)
  bar(127,74,29,5,0);line(118,81,135,77,0)
  ridge([[0,76],[13,88],[19,88],[26,99],[45,112]],112,0,1)
  for(let i=0;i<25;i++){
    const f=paint(w,h,data.slice())
    if(i>0&&i<24){
      const d=i-12
      const reach=126-Math.floor(d*d*0.85),height=Math.floor(reach/11)
      const y=48+Math.round(d*reach/45)
      for(let x=1;x<=reach;x++){
        const v=48+Math.round((y-48)*x/reach)
        const spread=Math.floor(height*x/reach)
        for(let j=-spread;j<=spread;j++){
          const pos=(v+j)*w+137-x,c=data[pos]
          if((x+j)%3||Math.abs(j)===spread)f.dot(137-x,v+j,c<10?Math.min(11,c+2):10)
        }
      }
      f.disc(139,48,3,11);f.bar(132,48,15,1,11)
    }
    frames.push(f.data);delays.push(i===0?45:i===24?20:7)
  }
  return {w,h,frames,delays,colors}
}
function radar(){
  const w=112,h=96,frames=[],random=noise(491)
  const base=paint(w,h)
  for(let i=0;i<290;i++)base.dot(random(w),random(h),19)
  for(let r=42;r>1;r-=10){
    base.disc(56,48,r,14);base.disc(56,48,r-1,19)
  }
  base.bar(56,4,1,88,13);base.bar(12,48,88,1,13)
  for(let i=0;i<32;i++){
    const q=paint(w,h,base.data.slice())
    const angle=i*Math.PI/16
    for(let k=6;k>=0;k--){
      const a=angle-k/40
      q.line(56,48,56+Math.round(41*Math.sin(a)),48-Math.round(41*Math.cos(a)),k===0?16:15)
    }
    q.disc(56,48,3,16)
    q.disc(37,60,i%8<3?3:1,8)
    if(i>8&&i<24)q.disc(76,31,2,11)
    frames.push(q.data)
  }
  return {w,h,frames,colors,delays:frames.map(()=>8)}
}
function sparks(){
  const w=128,h=88,frames=[],random=noise(8)
  const base=paint(w,h)
  for(let k=0;k<500;k++)base.bar(random(w),random(h),1+random(5),1,random(5))
  for(let i=0;i<28;i++){
    const q=paint(w,h,base.data.slice()),v=i%7
    if(v){
      const [x,y]=[[39,45],[96,32],[65,58],[54,28]][Math.floor(i/7)]
      for(const [dx,dy] of [[4,0],[3,3],[2,-4],[-4,-1],[-3,3],[-2,-4],[0,4],[0,-4],[4,-2],[-4,1]]){
        q.line(x+dx*v,y+dy*v+Math.floor(v*v/5),x+dx*(v-1),y+dy*(v-1)+Math.floor(v*v/5),v>4?8:11)
      }
      if(v<3)q.disc(x,y,4-v,10)
    }
    frames.push(q.data)
  }
  return {w,h,frames,colors,delays:frames.map((_,i)=>i%7?10:24)}
}
export const scenes={bay,radar,sparks}
