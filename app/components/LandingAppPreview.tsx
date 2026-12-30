"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {Bell, ChevronRight, Heart, Home, ListChecks, Menu, MessageCircle, MapPinned, Pause, Play, Plus, PlusCircle, Square} from "lucide-react";
import {ActivityTypeIcon} from "./ActivityTypeSelector";
import {ActivityCardStats, RecordCardHeading} from "./ActivityCardContent";
import RecordCard from "./RecordCard";
import ProgressChart from "./ProgressChart";
import ChallengeSummaryCard from "./ChallengeSummaryCard";
import WeatherVisual from "./WeatherVisual";
import {renderWeatherCard} from "./WeatherCardDisplay";
import ActivityGpsStatus from "./ActivityGpsStatus";
import ActivityMeasurementMetrics from "./ActivityMeasurementMetrics";
import TrackOverviewPreview from "./TrackOverviewPreview";
import {LANDING_ROUTE_DISTANCE_METERS,LANDING_ROUTE_EXAMPLE_SECONDS,LANDING_ROUTE_OVERVIEW} from "../lib/landingRouteExample";
import {advancePreviewPhase,phaseForPreviewPosition,previewPosition,previewDirectionAfterScroll,previewCanResume} from "../lib/previewCarousel";
import {activityPoints} from "../lib/activityPoints";
import ActivityLevelButton from "./ActivityLevelButton";
import {LevelShield} from "./ActivityPointSummary";
import EntryFormPanel from "./EntryFormPanel";
import type {WeatherResponse} from "../lib/weather";
import UserAvatar from "./UserAvatar";
import {ACTIVITY_TYPES, activityLabel} from "../lib/activity";
import type {ChallengeData} from "../types";
import type {ChartRun} from "../lib/progressChart";
import typeStyles from "./EventType.module.css";

// A read-only presentation of the actual display components. These fixtures
// never read member data, weather or GPS. Only a simplified, public
// recommended-route snapshot supplies the map and elevation.
const exampleRuns: ChartRun[] = [
  {id:"demo-1",type:"běh",km:3.2,minuty:22,timestamp:"2026-12-21T12:00:00Z"},
  {id:"demo-2",type:"běh",km:4.7,minuty:30,timestamp:"2026-12-23T12:00:00Z"},
  {id:"demo-3",type:"běh",km:5.4,minuty:33,timestamp:"2026-12-26T12:00:00Z"},
];
const exampleScore=activityPoints(exampleRuns,Date.parse("2026-12-27T12:00:00Z"));
const exampleRecord=exampleRuns[2];
const exampleChallenge:ChallengeData = {id:"demo-challenge",name:"Společně 100 km",description:"Společný cíl pro všechny.",kind:"sharedDistance",activityType:"běh",goal:100,sharedProgress:100,startDate:"2026-12-01",endDate:"2026-12-27",state:"completed",participantCount:12};
const exampleTeamChallenge:ChallengeData = {id:"demo-team-challenge",name:"Týmový týden",scope:"teams",kind:"distance",activityType:"chůze",goal:50,startDate:"2026-12-14",endDate:"2026-12-20",state:"completed",participantCount:5};
const weatherNow=Date.parse("2026-12-26T13:30:00+01:00");
const exampleWeather:WeatherResponse = {
  configured:true,timeZone:{id:"Europe/Prague"},current:{isDay:true,temperature:{degrees:12},feelsLikeTemperature:{degrees:10},weatherCondition:{type:"PARTLY_CLOUDY",description:{text:"Polojasno"}},wind:{speed:{value:8,unit:"KILOMETERS_PER_HOUR"}},relativeHumidity:72,precipitation:{amount:0,probability:{percent:10}}},
  hourly:Array.from({length:24},(_,i)=>{
    const start=Date.parse("2026-12-26T14:00:00+01:00")+i*3600000, isDay=i<3||i>=18;
    return {interval:{startTime:new Date(start).toISOString(),endTime:new Date(start+3600000).toISOString()},isDay,temperature:{degrees:i<13?Math.max(3,12-Math.round(i*.75)):3+Math.round((i-13)*.75)},weatherCondition:{type:i<3?"PARTLY_CLOUDY":i<10?"CLOUDY":"CLEAR"},precipitation:{amount:0,probability:{percent:i<5?10:5}}};
  }),
};
const screens = [
  {id:"records",label:"Záznamy",description:"Zapisuj běh, chůzi i cvičení."},
  {id:"gps",label:"Měření trasy",description:"Doporučená trasa · ukázkový čas a tempo."},
  {id:"progress",label:"Můj pokrok",description:"Sleduj statistiky, rekordy a osobní cíle."},
  {id:"challenges",label:"Výzvy",description:"Zapoj se do společných i týmových výzev."},
  {id:"weather",label:"Počasí",description:"Aktuální podmínky a předpověď na 24 hodin."},
] as const;
// Time for one full traversal. No dwell between slides or at either end.
const PREVIEW_TRAVERSAL_MS=24000;


function PreviewNavbar({title}:{title:string}) {
  // Use the member navbar's exact visual classes without its notification
  // listener, router, or authenticated account logic.
  return <header className="site-navbar is-visible"><div className="site-navbar-inner">
    <span className="site-navbar-button"><Home size={21} strokeWidth={2.2}/></span>
    <div className="site-navbar-title">{title}</div>
    <div className="notification-wrap"><span className="site-navbar-button notification-button"><Bell size={21} strokeWidth={2.2}/><span className="notification-badge">2</span></span></div>
    <span className="site-navbar-button"><Menu size={25} strokeWidth={2.1}/></span>
  </div></header>;
}

function PreviewSportPicker(){
  return <div className="activity-picker"><div className="activity-type-selector">
    {ACTIVITY_TYPES.map(type=><button type="button" key={type} className={type==="běh"?"active":""} aria-pressed={type==="běh"}><ActivityTypeIcon type={type}/><span>{activityLabel(type)}</span></button>)}
  </div><div className="activity-scroll-track" style={{"--thumb-width":"73%","--thumb-left":"0%"} as React.CSSProperties}><span/></div></div>;
}

function RecordPreview(){
  return <div className="container">
    <section className="run-weather-recommendation run-weather-compact run-weather-good run-weather-home">
      <WeatherVisual type="PARTLY_CLOUDY" size={48} className="run-weather-symbol"/>
      <div className="run-weather-copy"><div className="run-weather-heading"><strong>Dobré podmínky pro běh</strong><ChevronRight size={17}/></div><p>Příjemné počasí pro venkovní aktivitu.</p></div>
      <strong className="run-weather-temperature">12 °C</strong><div className="run-weather-meta"><span>Polojasno</span><span>Vítr 8 km/h</span></div>
    </section>
    <section className="home-quick-add"><div className="home-section-heading"><div><h2 className="app-list-heading"><PlusCircle size={21}/> Nová aktivita</h2></div></div>
      <PreviewSportPicker/>
      <div className="run-form-wrap"><div className="run-form-shell"><div className="run-form-start"><button className="run-primary-button" type="button"><Plus size={19}/> Přidat záznam</button></div></div></div>
    </section>
    <section className="home-activity-feed"><div className="home-section-heading home-feed-heading"><div><h2 className="app-list-heading"><ListChecks size={21}/> Poslední záznamy</h2></div></div>
      <div className="list-container"><RecordCard>
        <RecordCardHeading avatar={<UserAvatar name="Ukázkový člen"/>} title={<span>Ukázkový člen</span>} badge={<span className="activity-level-indicator"><LevelShield level={exampleScore.level} tone={exampleScore.rank.tone}/></span>} meta={<time className="activity-date">26. 12. 2026 14:30</time>}>
          <div className="activity-kind-row"><small className={`activity-kind-label ${typeStyles.sportLabel}`} data-sport="běh"><ActivityTypeIcon type="běh" size={16}/>Běh</small><ActivityLevelButton score={exampleScore} nickname="Ukázkový člen" recordId={exampleRecord.id} activityType="běh"/></div>
        </RecordCardHeading>
        <ActivityCardStats activityType="běh" run={{description:"Odpolední běh kolem obce.",km:exampleRecord.km,minuty:exampleRecord.minuty}}/>
        <footer className="activity-card-actions activity-social-actions"><button type="button" className="activity-social-button has-likes"><Heart size={20}/><span>4</span></button><button type="button" className="activity-social-button has-comments"><MessageCircle size={20}/><span>2</span></button><span className="activity-actions-spacer"/></footer>
      </RecordCard></div>
    </section>
  </div>;
}

function GpsPreview({mapReady}:{mapReady:boolean}){
  return <div className="container landing-gps-preview">
    <EntryFormPanel inline title="Měření běhu" onClose={()=>{}}>
      <div className="run-form-gps-recorder">
        <section className="activity-recorder">
          <ActivityGpsStatus status="Měření probíhá" accuracy={4} tone="ready"/>
          <ActivityMeasurementMetrics distanceKm={LANDING_ROUTE_DISTANCE_METERS/1000} seconds={LANDING_ROUTE_EXAMPLE_SECONDS}/>
          <div className="activity-live-map-toggle">
            <button type="button" className="run-secondary-button gps-action"><MapPinned size={18}/> Skrýt mapu</button>
            <div className="landing-gps-map">
              <TrackOverviewPreview overview={LANDING_ROUTE_OVERVIEW} preview="" visible={mapReady} live showProfile/>
              <small className="activity-track-attribution">© OpenStreetMap contributors</small>
            </div>
          </div>
          <div className="activity-recorder-actions">
            <button type="button" className="run-secondary-button gps-action"><Pause size={18}/> Pozastavit</button>
            <button type="button" className="run-primary-button gps-action"><Square size={17}/> Ukončit</button>
          </div>
        </section>
      </div>
    </EntryFormPanel>
  </div>;
}

function WeatherPreview(){
  return <div className="container weather-page">{renderWeatherCard({weather:exampleWeather,now:weatherNow,sample:true})}</div>;
}

function ProgressPreview(){
  return <div className="container progress-page">
    <PreviewSportPicker/>
    <ProgressChart runs={exampleRuns} activityType="běh" referenceDate="2026-12-27"/>
  </div>;
}

function ChallengesPreview(){
  // The actual challenge card, rendered in detail mode to omit navigation to
  // any fictional or production challenge, including automatic Link prefetch.
  return <div className="container challenges-page"><ChallengeSummaryCard challenge={exampleChallenge} joined detail/><ChallengeSummaryCard challenge={exampleTeamChallenge} joined displayOnly/></div>;
}

export default function LandingAppPreview(){
  const track=useRef<HTMLDivElement>(null);
  const slides=useRef<(HTMLDivElement|null)[]>([]);
  const activeRef=useRef(0);
  const direction=useRef<1|-1>(1);
  const phase=useRef<number|null>(null);
  const [visible,setVisible]=useState(false);
  const [pageVisible,setPageVisible]=useState(true);
  const hovering=useRef(false);
  const interacting=useRef(false);
  const touching=useRef(false);
  const lastScrollLeft=useRef(0);
  const keyboardFocus=useRef(false);
  const lastInteraction=useRef(0);
  const reducedMotion=useRef(false);
  const [active,setActive]=useState(0);
  const [playing,setPlaying]=useState(true);
  const [mapReady,setMapReady]=useState(false);

  const stopAnimation=useCallback(()=>{
    phase.current=null;
    const row=track.current;
    if(row){
      lastScrollLeft.current=row.scrollLeft;
      row.classList.remove("is-auto-animating");
    }
  },[]);

  const beginInteraction=()=>{keyboardFocus.current=false;lastInteraction.current=performance.now();stopAnimation();};
  const finishInteraction=()=>{lastInteraction.current=performance.now();};

  const moveTo=useCallback((index:number,smooth=true)=>{
    const row=track.current, slide=slides.current[index];
    if(!row||!slide)return;
    stopAnimation();
    const viewport=row.getBoundingClientRect(), card=slide.getBoundingClientRect();
    const left=Math.max(0,Math.min(row.scrollWidth-row.clientWidth,row.scrollLeft+card.left+card.width/2-viewport.left-viewport.width/2));
    row.scrollTo({left,behavior:smooth&&!reducedMotion.current?"smooth":"auto"});
  },[stopAnimation]);

  const syncActive=useCallback(()=>{
    const row=track.current;if(!row)return;
    const offset=row.scrollLeft;
    // Inertia after a swipe is native scrolling too: wait until it settles,
    // and continue in the direction the visitor actually moved.
    if(phase.current===null&&Math.abs(offset-lastScrollLeft.current)>.5){
      direction.current=previewDirectionAfterScroll(lastScrollLeft.current,offset,direction.current);
      lastInteraction.current=performance.now();
    }
    lastScrollLeft.current=offset;
    const bounds=row.getBoundingClientRect(), center=bounds.left+bounds.width/2;
    let next=0, distance=Infinity;
    slides.current.forEach((slide,index)=>{if(!slide)return;const rect=slide.getBoundingClientRect();const delta=Math.abs(rect.left+rect.width/2-center);if(delta<distance){distance=delta;next=index;}});
    if(activeRef.current!==next){activeRef.current=next;setActive(next);}
  },[]);

  useEffect(()=>{
    const row=track.current;if(!row)return;
    const motion=window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion=()=>{reducedMotion.current=motion.matches;if(motion.matches){stopAnimation();setPlaying(false);}};
    syncMotion();motion.addEventListener("change",syncMotion);
    const observer=new IntersectionObserver(entries=>{const inView=entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=.2);setVisible(inView);if(inView)setMapReady(true);},{threshold:[0,.2]});
    observer.observe(row);
    const onVisibility=()=>{setPageVisible(!document.hidden);if(document.hidden)stopAnimation();};document.addEventListener("visibilitychange",onVisibility);onVisibility();
    // Keep the genuine mobile UI at its normal layout width and shrink it
    // proportionally in narrow previews, rather than cramping its text.
    const phone=slides.current[0]?.querySelector<HTMLElement>(".landing-phone");
    let previousWidth=0;
    const resize=()=>{if(!phone)return;const width=phone.clientWidth;if(!width||width===previousWidth)return;previousWidth=width;
      row.style.setProperty("--preview-layout-width","350px");row.style.setProperty("--preview-scale",String(width/350));
      // Resizing or showing the browser toolbar must never recenter a slide.
      stopAnimation();
    };
    const sizeObserver=new ResizeObserver(resize);if(phone)sizeObserver.observe(phone);resize();
    return()=>{stopAnimation();observer.disconnect();sizeObserver.disconnect();motion.removeEventListener("change",syncMotion);document.removeEventListener("visibilitychange",onVisibility);};
  },[stopAnimation]);

  useEffect(()=>{
    if(!playing||!visible||!pageVisible){stopAnimation();return;}
    let frame=0,lastTime=0;
    const step=(now:number)=>{
      const row=track.current;
      const blocked=!row||reducedMotion.current||document.hidden||hovering.current||interacting.current||touching.current||keyboardFocus.current||!previewCanResume(now,lastInteraction.current);
      if(blocked){
        if(phase.current!==null)stopAnimation();
      }else if(row){
        const distance=row.scrollWidth-row.clientWidth;
        if(distance>0){
          if(phase.current===null){
            row.classList.add("is-auto-animating");
            phase.current=phaseForPreviewPosition(row.scrollLeft/distance,direction.current);
          }else{
            // The phase is continuous across the entire track and both
            // directions. Clamp long frames to avoid jumping after throttling.
            phase.current=advancePreviewPhase(phase.current,Math.min(now-lastTime,50)/PREVIEW_TRAVERSAL_MS);
            direction.current=phase.current<1?1:-1;
            row.scrollLeft=previewPosition(phase.current)*distance;
          }
        }
      }
      lastTime=now;
      frame=requestAnimationFrame(step);
    };
    frame=requestAnimationFrame(step);
    return()=>{cancelAnimationFrame(frame);stopAnimation();};
  },[playing,visible,pageVisible,stopAnimation]);

  const select=(index:number)=>{lastInteraction.current=performance.now();moveTo(index);};
  return <figure className="landing-preview" onFocusCapture={event=>{if(event.target.matches(":focus-visible")&&!touching.current&&!interacting.current&&previewCanResume(performance.now(),lastInteraction.current)){keyboardFocus.current=true;stopAnimation();}}} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))keyboardFocus.current=false;}}>
    <div className="landing-preview-track" ref={track} role="region" aria-label="Posouvatelné ukázky aplikace" tabIndex={0}
      onScroll={syncActive} onPointerEnter={event=>{if(event.pointerType==="mouse"){hovering.current=true;stopAnimation();}}}
      onPointerLeave={event=>{if(event.pointerType!=="touch"){hovering.current=false;if(interacting.current){interacting.current=false;finishInteraction();}}}}
      onPointerDown={event=>{if(event.pointerType!=="touch"){interacting.current=true;beginInteraction();}}}
      onPointerUp={event=>{if(event.pointerType!=="touch"){interacting.current=false;finishInteraction();}}}
      onPointerCancel={event=>{if(event.pointerType!=="touch"){interacting.current=false;finishInteraction();}}}
      onTouchStart={()=>{touching.current=true;beginInteraction();}}
      onTouchEnd={event=>{touching.current=event.touches.length>0;if(!touching.current)finishInteraction();}}
      onTouchCancel={event=>{touching.current=event.touches.length>0;if(!touching.current)finishInteraction();}}
      onWheel={()=>{beginInteraction();}}
      onKeyDown={event=>{if(event.key!=="ArrowLeft"&&event.key!=="ArrowRight")return;event.preventDefault();keyboardFocus.current=true;select((activeRef.current+(event.key==="ArrowRight"?1:screens.length-1))%screens.length);}}>
      {screens.map((screen,index)=><div className="landing-preview-slide" key={screen.id} ref={element=>{slides.current[index]=element;}}>
        <div className="landing-phone" role="img" aria-label={`Ukázka skutečného rozhraní: ${screen.label}. ${screen.id==="gps"?"Doporučená trasa, ukázkový čas a tempo.":"Fiktivní údaje."}`}>
          <div className="landing-demo-app" data-preview-weather="rain" inert aria-hidden="true">
            <PreviewNavbar title={screen.id==="records"?"Dolní Lhota v pohybu":screen.label}/>
            {screen.id==="records"?<RecordPreview/>:screen.id==="gps"?<GpsPreview mapReady={mapReady}/>:screen.id==="progress"?<ProgressPreview/>:screen.id==="challenges"?<ChallengesPreview/>:<WeatherPreview/>}
          </div>
        </div>
      </div>)}
    </div>
    <div className="landing-preview-controls">
      <div className="landing-preview-dots" role="group" aria-label="Vyber ukázku">
        {screens.map((screen,index)=><button key={screen.id} type="button" aria-label={`Zobrazit ${screen.label}`} aria-pressed={active===index} onClick={()=>select(index)}><span/></button>)}
      </div>
      <button type="button" className="landing-preview-play" aria-label={playing?"Pozastavit automatické posouvání":"Spustit automatické posouvání"} title={playing?"Pozastavit":"Přehrát"} onClick={()=>{stopAnimation();keyboardFocus.current=false;lastInteraction.current=0;setPlaying(value=>!value);}}>{playing?<Pause size={17}/>:<Play size={17}/>}</button>
    </div>
    <figcaption><strong>{screens[active].label}</strong><span> · ukázka</span><p>{screens[active].description}</p></figcaption>
  </figure>;
}
