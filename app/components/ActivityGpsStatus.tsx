"use client";

export type GpsStatusTone="ready"|"waiting"|"error"|"background";

export default function ActivityGpsStatus({status,accuracy,tone="waiting",hint}:{status:string;accuracy?:number|null;tone?:GpsStatusTone;hint?:string}){
 const precise=accuracy!=null&&Number.isFinite(accuracy)&&accuracy>0;
 return <div className="activity-gps-status">
   <div className="activity-gps-status-row">
     <span className={`activity-recorder-status ${tone==="error"?"is-error":tone==="waiting"?"is-paused":tone==="background"?"is-background":""}`} role="status">{status}</span>
     {precise&&<span className="activity-gps-accuracy" aria-label={`Přesnost GPS přibližně ${Math.round(accuracy!)} metrů`}>Přesnost {Math.round(accuracy!)} m</span>}
   </div>
   {hint&&<p className="activity-recorder-help activity-gps-status-hint">{hint}</p>}
 </div>;
}
