"use client";
import {useMemo} from "react";
import {Footprints} from "lucide-react";
import {limit,query} from "firebase/firestore";
import {userRunsQuery} from "../lib/services/runs";
import {useSharedFirestoreQuery} from "../lib/useSharedFirestoreQuery";
import {useScoringDay} from "../lib/useScoringDay";
import {returnMotivation} from "../lib/returnMotivation";
import type {ActivityType,RunData} from "../types";
import RecordCard from "./RecordCard";
import styles from "./Motivation.module.css";

export default function ReturnMotivation({uid,registeredAt,available,badWeather=false}:{uid:string;registeredAt?:string;available:readonly ActivityType[];badWeather?:boolean}){
  const source=useMemo(()=>query(userRunsQuery(uid),limit(5)),[uid]);
  const state=useSharedFirestoreQuery<RunData>("return-motivation:"+uid,source,!!uid);
  const day=useScoringDay();
  if(!day||state.loading||state.error||state.fromCache)return null;
  const message=returnMotivation(state.data,registeredAt,new Date(),available,badWeather);
  if(!message)return null;
  return <RecordCard className={styles.pulse}>
    <div className="progress-section-title"><Footprints/><div><h2>{message.title}</h2><p>{message.detail}</p></div></div>
    <p className={styles.note}>{message.advice}</p>
  </RecordCard>;
}
