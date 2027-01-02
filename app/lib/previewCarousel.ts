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

/** A short quiet period lets the browser finish the user's native swipe
 * momentum, without a visible multi-second pause. A tap also resumes here. */
export function previewCanResume(now:number,lastInteraction:number):boolean{
 return lastInteraction===0||now-lastInteraction>=180;
}

export function previewDirectionAfterScroll(previous:number,current:number,direction:1|-1):1|-1{
 return Math.abs(current-previous)<=.5?direction:current>previous?1:-1;
}
