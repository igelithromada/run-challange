/** A full phase cycle covers both directions, with no dwell at either end.
 * The cosine gives a gentle, instantaneous reversal instead of a hard jump.
 */
export function advancePreviewPhase(phase:number,delta:number):number{
 return ((phase+delta)%2+2)%2;
}

export function previewPosition(phase:number):number{
 return (1-Math.cos(phase*Math.PI))/2;
}

/** Resume from the actual scroll offset, in the previous direction. */
export function phaseForPreviewPosition(position:number,direction:1|-1):number{
 const clamped=Math.max(0,Math.min(1,position));
 const phase=Math.acos(1-2*clamped)/Math.PI;
 return direction===1?phase:2-phase;
}
