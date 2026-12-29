/** Reverse at the ends instead of making a long, abrupt jump to slide one. */
export function nextPreviewSlide(index:number,direction:1|-1,count:number):{index:number;direction:1|-1}{
 if(count<=1)return {index:0,direction:1};
 const nextDirection:1|-1=index<=0?1:index>=count-1?-1:direction;
 return {index:Math.min(count-1,Math.max(0,index+nextDirection)),direction:nextDirection};
}

/** Zero velocity at the beginning/end of the auto-scroll. */
export function previewEase(progress:number):number{
 const t=Math.max(0,Math.min(1,progress));
 return (1-Math.cos(t*Math.PI))/2;
}
