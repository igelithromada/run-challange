// The original crest, animated inline so the browser runs SVG motion on the page.
export default function LandingRouteLogo(){
 return <svg className="app-crest landing-route-logo" viewBox="0 -12 584 446" aria-hidden="true" focusable="false">
<defs><path id="landing-clockwise-course" d="M185 365 L195 333 L200 279 L177 265 L155 273 L149 302 L127 296 L133 268 L107 264 L103 249 L68 232 L72 216 L36 219 L15 213 L62 152 L76 174 L91 164 L222 0 L240 15 L261 26 L283 22 L357 33 L386 49 L407 54 L411 28 L423 27 L569 57 L557 80 L550 111 L528 154 L500 140 L517 169 L506 194 L453 207 L470 207 L465 230 L500 232 L507 250 L530 261 L550 287 L548 311 L535 350 L515 353 L482 342 L461 348 L426 355 L398 368 L385 403 L358 397 L345 379 L349 350 L330 329" pathLength="1000"/><mask id="landing-route-mask"><rect x="-5" y="-12" width="600" height="446" fill="white"/><circle cx="185" cy="365" r="23"/><circle cx="330" cy="329" r="23"/></mask></defs>
<g mask="url(#landing-route-mask)">
 <path d="M185 365 L210 340 232 352 247 338 267 349 287 340 307 347 330 329 349 350 345 379 358 397 385 403 398 368 426 355 461 348 482 342 515 353 535 350 548 311 550 287 530 261 507 250 500 232 465 230 470 207 453 207 506 194 517 169 500 140 528 154 550 111 557 80 569 57 423 27 411 28 407 54 386 49 357 33 283 22 261 26 240 15 222 0 91 164 76 174 62 152 15 213 36 219 72 216 68 232 103 249 107 264 133 268 127 296 149 302 155 273 177 265 200 279 195 333 Z" fill="none" stroke="#fff" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round"/>
 <use className="static-course" href="#landing-clockwise-course" fill="none" stroke="#8be2ed" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round"/>
 <use className="course-animation course-trail" href="#landing-clockwise-course" fill="none" stroke="#8be2ed" strokeWidth="14" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="1000 1000" strokeDashoffset="1000">
  <animate attributeName="stroke-dashoffset" dur="10s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.04;.86;1" values="1000;1000;0;0"/>
  <animate attributeName="opacity" dur="10s" repeatCount="indefinite" keyTimes="0;.94;1" values="1;1;0"/>
 </use>
 <g transform="translate(323 188) scale(.35) translate(-448 -486)" fill="none" stroke="#fff" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round"><path d="M197 205H698L686 531C682 672 574 767 448 767S216 670 210 531Z"/><path d="M209 484H372M572 484H688" strokeWidth="15"/><path d="M333 256Q357 260 380 275C423 249 462 248 501 251Q497 291 482 325Q545 325 602 347C587 505 521 620 361 694C380 574 382 467 348 323L357 327Q350 292 333 256Z"/><path d="M380 275C409 404 410 558 361 694"/></g>
</g>
<g className="course-animation course-runner" opacity="0">
 <circle r="24" fill="#8be2ed" opacity=".22"/>
 <circle r="17" fill="#8be2ed" stroke="white" strokeWidth="6"/>
 <animateMotion dur="10s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.04;.86;1" keyPoints="0;0;1;1"><mpath href="#landing-clockwise-course"/></animateMotion>
 <animate attributeName="opacity" dur="10s" repeatCount="indefinite" keyTimes="0;.04;.06;.84;.86;1" values="0;0;1;1;0;0"/>
</g>
<circle cx="185" cy="365" r="20" fill="#17bb85" stroke="white" strokeWidth="6"/><circle cx="330" cy="329" r="20" fill="#ef6578" stroke="white" strokeWidth="6"/>
<g fontFamily="Arial,sans-serif" fontSize="35" fontWeight="700" textAnchor="middle"><text x="185" y="422" fill="#83e9c2">START</text><text x="301" y="394" fill="#ffa8b2">CÍL</text></g>
</svg>;
}
