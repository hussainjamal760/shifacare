// A simplified drawing of al-Jazari's elephant clock. Each moving part has a data-part name
// so the hero, the scroll story and the reduced-motion view can all drive the same artwork.
export const BALL_PATH = "M334 190 L334 246 C334 262 392 276 384 352";

export default function Clock({ className = "", title = "Drawing of an elephant-shaped water clock" }: { className?: string; title?: string }) {
  const sockets = Array.from({ length: 7 }, (_, i) => {
    const a = Math.PI * (1 - (i + 0.5) / 7);
    return { x: 300 + Math.cos(a) * 58, y: 168 - Math.sin(a) * 58 };
  });
  return (
    <svg className={`clock ${className}`} viewBox="0 0 640 700" role="img" aria-label={title}>
      <g data-part="scene">
        {/* Far legs, tail, body */}
        <g fill="var(--clock-far)">
          <rect x="226" y="520" width="56" height="150" rx="14" />
          <rect x="330" y="520" width="56" height="150" rx="14" />
        </g>
        <path d="M138 470C104 490 116 540 98 566" fill="none" stroke="var(--clock-body)" strokeWidth="11" strokeLinecap="round" />
        <g fill="var(--clock-body)">
          <rect x="126" y="400" width="340" height="190" rx="92" />
          <rect x="150" y="510" width="70" height="162" rx="16" />
          <rect x="384" y="510" width="70" height="162" rx="16" />
          <circle cx="484" cy="470" r="80" />
        </g>
        <path d="M530 494C574 534 562 592 552 616C542 644 572 660 594 636" fill="none" stroke="var(--clock-body)" strokeWidth="36" strokeLinecap="round" />
        <path d="M506 532C524 560 546 562 566 548" fill="none" stroke="var(--clock-light)" strokeWidth="13" strokeLinecap="round" />
        <path d="M452 408A62 62 0 0 0 452 532C486 532 500 500 500 470S486 408 452 408Z" fill="var(--clock-far)" />
        <circle cx="520" cy="452" r="6" fill="var(--clock-light)" />

        {/* Water tank, cut away so the bowl can be seen */}
        <g data-part="tank">
          <path d="M184 396H416V516A36 36 0 0 1 380 552H220A36 36 0 0 1 184 516Z" fill="var(--clock-cloth)" />
          <rect x="204" y="416" width="192" height="116" rx="20" fill="var(--clock-light)" />
          <path d="M204 450H396V512A20 20 0 0 1 376 532H224A20 20 0 0 1 204 512Z" fill="var(--clock-water)" />
          <g data-part="bowl">
            <path d="M300 396V448" stroke="var(--clock-ink)" strokeWidth="3" />
            <path d="M256 446H344A44 40 0 0 1 256 446Z" fill="var(--clock-brass)" stroke="var(--clock-ink)" strokeWidth="4" strokeLinejoin="round" />
            <circle cx="300" cy="476" r="3.5" fill="var(--clock-ink)" />
          </g>
        </g>

        {/* Tower */}
        <rect x="176" y="380" width="248" height="18" rx="5" fill="var(--clock-ink)" />
        <rect x="212" y="184" width="14" height="198" fill="var(--clock-ink)" />
        <rect x="374" y="184" width="14" height="198" fill="var(--clock-ink)" />
        <path d="M212 168A88 88 0 0 1 388 168Z" fill="var(--clock-body)" />
        <rect x="200" y="168" width="200" height="18" rx="5" fill="var(--clock-ink)" />
        {sockets.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r="8" fill="var(--clock-ground)" data-part="socket" />)}
        <path d="M300 82V58" stroke="var(--clock-ink)" strokeWidth="6" strokeLinecap="round" />
        <g data-part="bird">
          <path d="M268 40C272 16 306 10 318 28L338 34L319 42C314 60 288 64 272 54L246 60Z" fill="var(--clock-light)" stroke="var(--clock-ink)" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="311" cy="31" r="3" fill="var(--clock-ink)" />
        </g>

        {/* Scribe and his minute dial */}
        <g data-part="scribe">
          <path d="M212 330A50 50 0 0 1 304 330" fill="none" stroke="var(--clock-ink)" strokeWidth="3" strokeDasharray="2 9" strokeLinecap="round" />
          <path d="M228 380C230 346 246 334 258 334S286 346 288 380Z" fill="var(--clock-cloth)" />
          <circle cx="258" cy="320" r="12" fill="var(--clock-light)" stroke="var(--clock-ink)" strokeWidth="3" />
          <path d="M244 316C246 300 270 300 272 316Z" fill="var(--clock-ink)" />
          <g data-part="pen"><path d="M258 350V298" stroke="var(--clock-ink)" strokeWidth="5" strokeLinecap="round" /></g>
        </g>

        {/* Serpent and vase */}
        <path d="M368 380C362 366 364 354 372 350H396C404 354 406 366 400 380Z" fill="var(--clock-brass)" stroke="var(--clock-ink)" strokeWidth="4" strokeLinejoin="round" />
        <g data-part="serpent">
          <path d="M322 252C296 262 298 290 318 298C344 308 352 334 332 340C316 344 308 328 320 322" fill="none" stroke="var(--clock-cloth)" strokeWidth="11" strokeLinecap="round" />
          <path d="M312 258C308 240 322 232 340 234L352 228L346 244L354 256C336 266 320 266 312 258Z" fill="var(--clock-cloth)" />
          <circle cx="326" cy="244" r="3" fill="var(--clock-light)" />
        </g>

        {/* Mahout */}
        <path d="M434 416C434 384 448 374 462 374S490 384 490 408Z" fill="var(--clock-cloth)" />
        <circle cx="462" cy="358" r="13" fill="var(--clock-light)" stroke="var(--clock-ink)" strokeWidth="3" />
        <path d="M447 354C449 337 475 337 477 354Z" fill="var(--clock-ink)" />
        <g data-part="mallet">
          <path d="M470 386L508 352" stroke="var(--clock-ink)" strokeWidth="6" strokeLinecap="round" />
          <circle cx="510" cy="350" r="9" fill="var(--clock-ink)" />
        </g>

        <circle data-part="ball" cx="0" cy="0" r="11" transform="translate(334 190)" fill="var(--vermilion)" stroke="var(--clock-ink)" strokeWidth="3" />
      </g>
    </svg>
  );
}
