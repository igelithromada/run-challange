import type {Metadata} from "next";
import PasswordResetForm from "../components/PasswordResetForm";

export const metadata:Metadata={title:"Obnovení hesla",robots:{index:false,follow:false},referrer:"no-referrer"};

export default function PasswordResetPage(){return <PasswordResetForm/>;}
