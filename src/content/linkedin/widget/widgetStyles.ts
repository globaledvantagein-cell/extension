/**
 * The on-page widget's look, the same as Fillr's LinkedIn widget (black ink on white, hand-drawn
 * edges, lifted above LinkedIn's Messaging bar), inside its own shadow root so LinkedIn's CSS
 * never touches it.
 */
export const WIDGET_STYLES = `
:host { all: initial; }
:host([hidden]) { display: none !important; }
* { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
[hidden] { display: none !important; }
.wrap { --paper: #ffffff; --ink: #000000; --muted: #333333; --accent: #0a66c2;
  position: fixed; right: 20px; bottom: 64px; z-index: 2147483647; display: flex; flex-direction: column; align-items: flex-end; gap: 12px; }
.r1 { border-radius: 255px 12px 225px 12px / 12px 225px 12px 255px; } .r2 { border-radius: 12px 225px 12px 255px / 255px 12px 225px 12px; }
.fab { touch-action: none; cursor: grab; display: flex; align-items: stretch; height: 42px; color: var(--ink); background: var(--paper); border: 1.5px solid var(--ink); box-shadow: 3px 3px 0 var(--ink); overflow: hidden; transition: transform .14s ease, box-shadow .14s ease; }
.fab:hover { transform: translate(-1px, -1px); box-shadow: 4px 4px 0 var(--ink); }
.fab button { display: flex; align-items: center; gap: 7px; border: 0; background: none; color: var(--ink); cursor: pointer; font-size: 13.5px; font-weight: 650; }
.fab button:hover:not(:disabled) { background: rgba(0,0,0,.06); } .fab button:disabled { cursor: progress; }
.quick { padding: 0 12px 0 7px; } .more { padding: 0 10px; border-left: 1.5px solid var(--ink) !important; }
.chev { width: 11px; height: 8px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
.fab.done { animation: pop .38s cubic-bezier(.3,1.6,.5,1); }
.fab button:disabled .logo { animation: breathe 1.1s ease-in-out infinite; }
.logo { width: 26px; height: 26px; border-radius: 5px; object-fit: cover; flex: none; }
.card { width: min(360px, calc(100vw - 40px)); max-height: calc(100vh - 150px); overflow-y: auto; overscroll-behavior: contain; padding: 12px 14px; color: var(--ink); background: var(--paper);
  border: 1.5px solid var(--ink); box-shadow: 4px 4px 0 var(--ink); font-size: 13px; line-height: 1.5; animation: in .18s ease-out; }
.head { display: flex; align-items: center; gap: 9px; margin-bottom: 6px; }
.head b { font: 700 21px/1 "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive; }
.x { margin-left: auto; width: 28px; height: 28px; border: 0; border-radius: 50%; background: none; color: var(--muted); cursor: pointer; font-size: 18px; }
.x:hover { background: rgba(0,0,0,.07); }
.who { margin: 0 0 8px; color: var(--muted); font-size: 12px; }
.options { margin: 0 0 4px; border: 1.5px dashed var(--ink); padding: 6px 8px; font-size: 12px; }
.options summary { font-weight: 650; list-style: none; display: flex; justify-content: space-between; cursor: pointer; }
.options summary::-webkit-details-marker { display: none; }
.options summary::after { content: "Change"; text-decoration: underline; font-weight: 500; color: var(--muted); }
.options[open] summary::after { content: "Done"; }
.field { width: 100%; margin-top: 6px; padding: 5px 2px; font-size: 12.5px; color: var(--ink); background: transparent; border: 0; border-bottom: 1.5px solid var(--ink); }
.field:focus { outline: none; border-bottom-width: 2px; }
.chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.chip { min-height: 26px; padding: 2px 9px; cursor: pointer; font-size: 12px; font-weight: 600; color: var(--ink); background: var(--paper); border: 1.5px solid var(--ink); transition: background .12s ease, color .12s ease, transform .12s ease; }
.chip:hover:not(:disabled) { background: rgba(0,0,0,.08); } .chip.on { background: var(--ink); color: var(--paper); } .chip:active { transform: scale(.95); }
.chip:disabled { opacity: .45; cursor: default; }
.btn { width: 100%; min-height: 36px; margin-top: 6px; cursor: pointer; font-size: 13.5px; font-weight: 650; color: var(--ink); background: var(--paper);
  border: 1.5px solid var(--ink); box-shadow: 2px 2px 0 var(--ink); transition: transform .12s ease, box-shadow .12s ease; }
.btn:hover:not(:disabled) { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--ink); }
.btn:active:not(:disabled) { transform: translate(2px, 2px); box-shadow: none; }
.btn.primary { background: var(--ink); color: var(--paper); } .btn:disabled { opacity: .55; cursor: progress; }
.steps { list-style: none; margin: 8px 0 0; padding: 0; font-size: 12px; }
.steps li { display: flex; gap: 7px; padding: 1px 0; color: var(--muted); }
.steps li.running { color: var(--ink); font-weight: 650; } .steps li.done { color: var(--ink); } .steps li.failed { text-decoration: line-through; }
.steps .mark { width: 13px; flex: none; text-align: center; }
.steps li.running .mark { animation: spin 1s linear infinite; display: inline-block; }
.steps .detail { display: block; font-weight: 400; color: var(--muted); font-size: 11.5px; }
.state { margin: 6px 0 0; font-size: 12px; white-space: pre-line; } .state.err { padding-left: 8px; border-left: 3px double var(--ink); }
.notice { margin: 6px 0 0; padding: 5px 8px; border: 1.5px dashed var(--ink); font-size: 11.5px; white-space: pre-line; }
.insight { margin: 8px 0 0; padding: 5px 8px; border: 1.5px dashed var(--ink); font-size: 11.5px; cursor: pointer;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.insight.expanded { display: block; } .insight b { margin-right: 4px; }
.insight .found { display: block; margin-top: 4px; white-space: pre-line; }
.tabs { display: flex; margin: 8px 0 0; border-bottom: 1.5px solid var(--ink); }
.tab { flex: 1; min-height: 28px; cursor: pointer; font-size: 12px; font-weight: 600; color: var(--muted); background: none; border: 0; border-bottom: 3px solid transparent; margin-bottom: -1.5px; }
.tab:hover { background: rgba(0,0,0,.05); } .tab.on { color: var(--ink); border-bottom-color: var(--ink); }
.subject { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 12px; }
.subject input { flex: 1; min-width: 0; padding: 3px 2px; font-size: 12px; border: 0; border-bottom: 1.5px solid var(--ink); background: transparent; }
.draft { width: 100%; height: 170px; margin-top: 6px; padding: 7px 8px; resize: vertical; font-size: 12.5px; line-height: 1.5; color: var(--ink); background: var(--paper); border: 1.5px dashed var(--ink); }
.draft.short { height: 80px; } .draft:focus { outline: none; border-style: solid; }
.count { margin: 1px 0 0; color: var(--muted); font-size: 11px; text-align: right; } .count.over { color: var(--ink); font-weight: 700; }
.actions { display: flex; gap: 6px; align-items: stretch; } .actions .btn.primary { flex: 1; }
.icon-btn { width: 38px; min-height: 36px; margin-top: 6px; display: grid; place-items: center; cursor: pointer; color: var(--ink); background: var(--paper); border: 1.5px solid var(--ink); box-shadow: 2px 2px 0 var(--ink); }
.icon-btn svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.label { margin: 10px 0 0; font-size: 11.5px; font-weight: 650; color: var(--muted); }
.angle { display: block; width: 100%; margin-top: 5px; padding: 5px 8px; text-align: left; cursor: pointer; font-size: 11.5px; color: var(--ink); background: var(--paper); border: 1.2px solid var(--ink); }
.angle:hover:not(:disabled) { background: rgba(0,0,0,.05); }
.link { display: block; margin: 8px auto 0; border: 0; background: none; color: var(--muted); cursor: pointer; text-decoration: underline wavy; text-underline-offset: 4px; font-size: 12px; }
.progress-text { margin: 8px 0 6px; font-weight: 650; font-size: 13px; }
.progress-detail { margin: 6px 0 0; color: var(--muted); font-size: 11.5px; min-height: 16px; }
.bar { height: 8px; border: 1.5px solid var(--ink); overflow: hidden; }
.bar span { display: block; height: 100%; width: 0; background: var(--ink); transition: width .4s ease; }
.send-as { display: flex; align-items: center; gap: 5px; margin: 4px 0 0; font-size: 12px; color: var(--muted); }
.send-as span { margin-right: 2px; }
.pill { min-height: 26px; padding: 2px 10px; cursor: pointer; font-size: 12px; font-weight: 600; color: var(--ink); background: var(--paper); border: 1.5px solid var(--ink); }
.pill.on { background: var(--ink); color: var(--paper); }
.actions .btn { flex: 1; } .actions .btn.primary { flex: 1.4; }
.hint { margin: 6px 0 0; color: var(--muted); font-size: 11.5px; }
.fold { margin-top: 8px; border-top: 1.5px dashed var(--ink); padding-top: 6px; font-size: 12px; color: var(--ink); }
.fold summary { cursor: pointer; font-weight: 650; list-style: none; }
.fold summary::-webkit-details-marker { display: none; }
.fold summary::before { content: "▸ "; } .fold[open] summary::before { content: "▾ "; }
.why { margin: 6px 0 0; white-space: pre-line; font-size: 11.5px; line-height: 1.5; }
.hint { margin: 0 0 8px; color: var(--muted); font-size: 11.5px; line-height: 1.45; }
.field.area { min-height: 64px; resize: vertical; border: 1.5px dashed var(--ink); padding: 5px 7px; margin-top: 8px; }
.mini { padding: 2px 8px; font-size: 11px; cursor: pointer; color: var(--ink); background: var(--paper); border: 1.2px solid var(--ink); }
.paste-hint { margin: 6px 0 0; color: var(--muted); font-size: 11.5px; line-height: 1.45; }
.rewrites { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 8px; }
.mini-link { border: 0; background: none; padding: 0; cursor: pointer; font-size: 12px; color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
.mini-link:disabled { opacity: .45; cursor: progress; }
.state .spin { display: inline-block; width: 11px; height: 11px; margin-right: 6px; border: 2px solid var(--ink); border-right-color: transparent; border-radius: 50%; animation: spin .8s linear infinite; vertical-align: -1px; }
#bar { margin-top: 6px; }
button:focus-visible { outline: 2px dashed var(--ink); outline-offset: 3px; }
@keyframes in { from { opacity: 0; transform: translateY(6px); } }
@keyframes pop { 40% { transform: scale(1.06); } }
@keyframes breathe { 50% { opacity: .45; } }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .card, .fab.done, .fab button:disabled .logo, .steps li.running .mark { animation: none; } .fab, .btn, .chip { transition: none; } }`;
