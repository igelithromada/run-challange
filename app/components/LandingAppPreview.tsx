"use client";

import {useState} from "react";
import {Bell, ChevronRight, Heart, Home, ListChecks, Menu, MessageCircle, Plus, PlusCircle, Trophy} from "lucide-react";
import {ActivityTypeIcon} from "./ActivityTypeSelector";
import {ActivityCardStats, RecordCardHeading} from "./ActivityCardContent";
import RecordCard, {RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
import ProgressChart from "./ProgressChart";
import ChallengeSummaryCard from "./ChallengeSummaryCard";
import WeatherVisual from "./WeatherVisual";
import UserAvatar from "./UserAvatar";
import {ACTIVITY_TYPES, activityLabel} from "../lib/activity";
import type {ChallengeData} from "../types";
import type {ChartRun} from "../lib/progressChart";
import typeStyles from "./EventType.module.css";

// A read-only presentation of the actual display components. These fixtures
// never come from Firestore, a real user, GPS, or the authenticated feed.
const exampleRuns: ChartRun[] = [
  {id:"demo-1",type:"běh",km:3.2,minuty:22,timestamp:"2026-12-21T12:00:00Z"},
  {id:"demo-2",type:"běh",km:4.7,minuty:30,timestamp:"2026-12-23T12:00:00Z"},
  {id:"demo-3",type:"běh",km:5.4,minuty:33,timestamp:"2026-12-26T12:00:00Z"},
];
const exampleChallenge:ChallengeData = {id:"demo-challenge",name:"Společně 100 km",description:"Společný cíl pro všechny, kteří se chtějí hýbat.",kind:"sharedDistance",activityType:"běh",goal:100,sharedProgress:100,startDate:"2026-12-01",endDate:"2026-12-27",state:"completed",participantCount:12};
const screens = [{id:"records",label:"Záznamy"},{id:"progress",label:"Můj pokrok"},{id:"challenges",label:"Výzvy"}] as const;
type Screen = typeof screens[number]["id"];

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
        <RecordCardHeading avatar={<UserAvatar name="Ukázkový člen"/>} title={<span>Ukázkový člen</span>} meta={<time className="activity-date">26. 12. 2026 14:30</time>}>
          <div className="activity-kind-row"><small className={`activity-kind-label ${typeStyles.sportLabel}`} data-sport="běh"><ActivityTypeIcon type="běh" size={16}/>Běh</small></div>
        </RecordCardHeading>
        <ActivityCardStats activityType="běh" run={{description:"Odpolední běh kolem obce.",km:5.4,minuty:33}}/>
        <footer className="activity-card-actions activity-social-actions"><button type="button" className="activity-social-button has-likes"><Heart size={20}/><span>4</span></button><button type="button" className="activity-social-button has-comments"><MessageCircle size={20}/><span>2</span></button><span className="activity-actions-spacer"/></footer>
      </RecordCard></div>
    </section>
  </div>;
}

function ProgressPreview(){
  return <div className="container progress-page">
    <PreviewSportPicker/>
    <ProgressChart runs={exampleRuns} activityType="běh" referenceDate="2026-12-27"/>
    <section className="tile progress-records"><div className="progress-section-title"><Trophy/><div><h2>Osobní rekordy</h2><p>Nejlepší vlastní výkony.</p></div></div>
      <RecordMetrics layout="summary"><Metric tone="distance" label="Nejdelší aktivita" value="5,4" unit="km"/><Metric tone="pace" label="Nejrychlejší tempo" value="6′06″" unit="/km"/></RecordMetrics>
    </section>
  </div>;
}

function ChallengesPreview(){
  // The actual challenge card, rendered in detail mode to omit navigation to
  // any fictional or production challenge, including automatic Link prefetch.
  return <div className="container challenges-page"><ChallengeSummaryCard challenge={exampleChallenge} joined detail/></div>;
}

export default function LandingAppPreview(){
  const [screen,setScreen]=useState<Screen>("records");
  const label=screens.find(item=>item.id===screen)!.label;
  return <figure className="landing-preview">
    <div className="landing-preview-tabs" role="group" aria-label="Ukázky obrazovek aplikace">
      {screens.map(item=><button key={item.id} type="button" aria-pressed={screen===item.id} onClick={()=>setScreen(item.id)}>{item.label}</button>)}
    </div>
    <div className="landing-preview-stage" role="img" aria-label={`Ukázka skutečného rozhraní: ${label}. Fiktivní údaje.`}>
      <div className="landing-phone" inert aria-hidden="true">
        <div className="landing-demo-app">
          <PreviewNavbar title={screen==="records"?"Dolní Lhota v pohybu":label}/>
          {screen==="records"?<RecordPreview/>:screen==="progress"?<ProgressPreview/>:<ChallengesPreview/>}
        </div>
      </div>
    </div>
    <figcaption>Skutečné rozhraní aplikace s ukázkovými údaji</figcaption>
  </figure>;
}
