"use client";
import {Suspense} from "react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import BackButton from "./BackButton";
import {legalHref,legalReturn} from "../lib/legalNavigation";

function OriginBack(){const from=useSearchParams().get("from");const target=legalReturn(from);return <BackButton href={target.href}>{target.label}</BackButton>;}
export function LegalBackButton(){return <Suspense fallback={<BackButton href="/">Zpět do aplikace</BackButton>}><OriginBack/></Suspense>;}
function OriginPrivacyLink(){const from=useSearchParams().get("from");return <Link href={legalHref("privacy",from)}>Ochrana osobních údajů</Link>;}
export function LegalPrivacyReference(){return <Suspense fallback={<Link href="/privacy">Ochrana osobních údajů</Link>}><OriginPrivacyLink/></Suspense>;}
