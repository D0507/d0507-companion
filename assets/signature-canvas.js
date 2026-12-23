/* Isolated staging: crop export copies only; keep stored signatures unchanged. */
(function (root) {
  function trim(image) {
    const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
    if(!w||!h||w>4096||h>2048||w*h>4000000)throw Error('Signature image exceeds the staging export limit');
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d'),pad=6;ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,w,h);let l=w,t=h,r=-1,b=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels.data[(y*w+x)*4+3]){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
    if(r<l)throw Error('ลายเซ็นว่าง — โปรดลงนามใหม่ก่อนสร้าง PDF');
    l=Math.max(0,l-pad);t=Math.max(0,t-pad);r=Math.min(w-1,r+pad);b=Math.min(h-1,b+pad);
    const out=document.createElement('canvas');out.width=r-l+1;out.height=b-t+1;
    out.getContext('2d').putImageData(ctx.getImageData(l,t,out.width,out.height),0,0);return out;
  }
  function fit(w,h,maxW,maxH){const s=Math.min(1,maxW/w,maxH/h);return {w:w*s,h:h*s};}
  root.D0507SignatureCanvas={trim,fit};
})(window);
