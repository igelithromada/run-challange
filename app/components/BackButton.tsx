"use client";
import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

type Props = { children: ReactNode } & ({href: string; onClick?: never; disabled?: never} | {href?: never; onClick: () => void; disabled?: boolean});
export default function BackButton(props: Props) {
  const content = <><ArrowLeft size={18} aria-hidden="true"/>{props.children}</>;
  return props.href !== undefined
    ? <Link className="app-back-control" href={props.href}>{content}</Link>
    : <button className="app-back-control" type="button" onClick={props.onClick} disabled={props.disabled}>{content}</button>;
}
