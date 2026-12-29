#!/usr/bin/env python3
"""Builds comic/index.html (Polish) and comic/en/index.html (English) from pages.py. Run: python3 comic/src/build.py

One row of panels per 16:9 screen on a laptop, a scrolling column on a phone. The interface (bar, titles, cards, buttons)
follows the edulab look of the labs index; the hand-lettered fonts are only for what is drawn: bubbles, signs, the notebook.
"""
import importlib, json, os, re, sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).parent))
import pages as B
OUT=Path(__file__).parent.parent
EXTRA='''
:root{--ink:#1C1917;--ink-2:#44403C;--stone:#F5F3F0;--line:#C9C2B7;--yellow:#FFD500}
body{background:var(--stone);color:var(--ink);font-family:Grandstander,sans-serif}
.k{--ac:#1C1917}.g{--ac:#7A5AC2}.n{--ac:#177AA8}.z{--ac:#078342}
.page{background:#fff}h2{font-family:Outfit,sans-serif;letter-spacing:-.02em}header span{font-family:'IBM Plex Sans',sans-serif;color:var(--ink-2)}
.c{background:#ffe98f}.hand{color:#3b2a63}.cover h1{color:var(--ink)}
.foot{font-family:'IBM Plex Sans',sans-serif}.foot>div{background:var(--stone);border:1px solid var(--line);color:var(--ink-2);font-weight:400}.foot b{font-family:Outfit,sans-serif;font-weight:700}
.foot a{background:var(--yellow);color:var(--ink);border-radius:999px;font-family:Outfit,sans-serif;font-weight:600;padding:13u 26u}.foot a:hover{background:#F0C800}
.end{font-family:'IBM Plex Sans',sans-serif;font-weight:400;color:var(--ink-2)}.end a{color:#177AA8}
nav{background:#fff;border:0;font-family:'IBM Plex Sans',sans-serif;gap:4px}
nav a,nav button{font:600 15px/1 'IBM Plex Sans',sans-serif;color:var(--ink-2);border:1px solid transparent;border-radius:999px;padding:11px 13px}
nav a:hover,nav button:hover{background:#EAE6E0;color:var(--ink)}nav a.on{background:var(--yellow);color:var(--ink)}nav button{border-color:#857C69}nav button:disabled{opacity:.45;cursor:default}
nav #next{background:var(--yellow);border-color:var(--yellow);color:var(--ink)}
nav .home{display:flex;align-items:center;gap:4px;padding:0 12px 0 2px;font:700 19px/1 Outfit,sans-serif;letter-spacing:-.02em;color:var(--ink)}nav .home img{width:42px;height:42px}
.langs{display:flex;gap:2px;padding:3px;background:var(--stone);border-radius:999px}.langs a{padding:8px 12px;font-size:13px}
:focus-visible{outline:3px solid transparent;box-shadow:0 0 0 2px #fff,0 0 0 5px var(--ink)}
@media screen and (min-width:701px),print{
html,body{height:100%}body{--s:calc(min(100vw/1600,(100vh - 58px)/900));overflow:hidden}
main{height:calc(100vh - 58px);display:grid;place-items:center}
.slide{--u:var(--s);display:none;width:1600u;height:900u;margin:0;padding:0 20u;border-radius:0;box-shadow:none;overflow:hidden}
.slide.on{display:flex;flex-direction:column;justify-content:center;gap:16u}
.slide header{height:auto;padding:0 4u}.slide h2{font-size:54u}.slide header span{font-size:30u;font-weight:500}
.slide .row{margin:0;justify-content:center;gap:20u}.slide .p{--u:calc(var(--s)*.987)}.slide.full .p{--u:calc(var(--s)*.93)}.slide.full{gap:8u}
.slide .foot{--u:calc(var(--s)*.84);grid-template-columns:4fr 6fr}.foot>div{padding:14u 24u}.foot b{margin-bottom:2u}.foot .turn{display:grid;grid-template-columns:1fr auto;column-gap:20u;align-items:center}.foot .turn a{grid-column:2;grid-row:1/3;margin:0;text-align:center}
.slide.on.cover{display:block;padding:0}.cover img{object-position:50% 60%}.cover h1,.cover p{left:80u;right:auto;text-align:left}.cover h1{top:200u;font-size:112u;line-height:1.02}.cover p{top:470u;font-size:46u}
nav{position:fixed;top:auto;bottom:0;left:0;right:0;height:58px;flex-wrap:nowrap;border-top:1px solid var(--line);padding:6px 14px}nav .home{margin-right:auto}.langs{margin-left:auto}#cnt{min-width:66px;text-align:center;font:500 14px 'IBM Plex Sans',sans-serif}
}
@media screen and (min-width:701px) and (max-width:960px){#fs,nav .home span{display:none}}
@media screen and (max-width:700px){nav button,#cnt,nav .home span{display:none}nav{flex-wrap:nowrap;gap:0;padding:4px 6px;border-bottom:1px solid var(--line)}nav a{padding:12px 10px}nav .home{padding:0 2px;margin-right:auto}.langs{margin-left:auto}.langs a{padding:9px 9px}
body{--pw:calc(100vw - 16px)}.page{margin:0 auto}.page.cover,.page:not(.cont){margin-top:10px}.page:not(.cover){padding:10px 8px 0;border-radius:0;box-shadow:none;--w:calc(100vw - 32px)}.cont header{display:none}
.page:not(.cover) header{height:auto;display:block;margin-bottom:12px}h2{font-size:32px}header span{font-size:17px}
.row{flex-direction:column;gap:10px;margin-bottom:0}.l{--u:calc(var(--w)/936)}.s{--u:calc(var(--w)/624)}.f{--u:calc(var(--w)/1580)}
.foot{grid-template-columns:1fr;gap:10px;padding:10px 0}.foot>div{font-size:16px;padding:14px;border-radius:14px}.foot b{font-size:19px}.foot a{padding:12px 20px;margin-top:12px}.end{font-size:15px;padding:10px 0}
.cover{height:auto;aspect-ratio:3/2}.cover h1,.cover p{left:5%;right:auto;text-align:left}.cover h1{top:16%;font-size:7vw;line-height:1.02}.cover p{top:50%;font-size:3.3vw}}
@media print{@page{size:320mm 180mm;margin:0}nav{display:none}body{--s:calc(320mm/1600);overflow:visible;background:#fff}html,body,main{height:auto}main{display:block}
.slide,.slide.on{display:flex;flex-direction:column;justify-content:center;gap:16u;break-after:page;break-inside:avoid;height:179.5mm}.slide:last-child{break-after:auto}.slide.cover,.slide.on.cover{display:block}*{print-color-adjust:exact}}'''
JS='''const S=[...document.querySelectorAll('.slide')],A=[...document.querySelectorAll('nav a[data-p]')],L=[...document.querySelectorAll('.langs a')],F=@F@,q=i=>document.getElementById(i),big=matchMedia('(min-width:701px)');
let cur=Math.max(0,Math.min(S.length-1,(parseInt(location.hash.slice(2))||1)-1));
function show(i){cur=Math.max(0,Math.min(S.length-1,i));S.forEach((s,k)=>s.classList.toggle('on',k===cur));const c=F.filter(f=>f<=cur).length-1;A.forEach((a,k)=>{a.classList.toggle('on',k===c);k===c?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});q('cnt').textContent=(cur+1)+' / '+S.length;q('prev').disabled=cur===0;q('next').disabled=cur===S.length-1;history.replaceState(null,'','#e'+(cur+1));L.forEach(a=>a.hash='#e'+(cur+1))}
q('prev').onclick=()=>show(cur-1);q('next').onclick=()=>show(cur+1);
A.forEach((a,k)=>a.onclick=e=>{e.preventDefault();show(F[k]);if(!big.matches)S[F[k]].scrollIntoView()});
// The language choice is shared with the labs index and the labs.
L.forEach(a=>a.addEventListener('click',()=>{try{localStorage.setItem('tech-labs-lang',a.lang)}catch(e){}}));
addEventListener('keydown',e=>{if(!big.matches||e.ctrlKey||e.metaKey||e.altKey)return;const k=e.key,onBtn=e.target.closest&&e.target.closest('a,button');
if(k==='ArrowRight'||k==='PageDown'||k==='ArrowDown'||(k===' '&&!onBtn)){e.preventDefault();show(cur+1)}else if(k==='ArrowLeft'||k==='PageUp'||k==='ArrowUp'){e.preventDefault();show(cur-1)}else if(k==='Home')show(0);else if(k==='End')show(S.length-1)});
let x0=null;addEventListener('touchstart',e=>x0=e.touches.length===1?e.touches[0].clientX:null,{passive:true});addEventListener('touchend',e=>{if(x0===null||!big.matches)return;const d=e.changedTouches[0].clientX-x0;if(Math.abs(d)>60)show(cur+(d<0?1:-1));x0=null},{passive:true});
const fs=q('fs');fs.onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();document.addEventListener('fullscreenchange',()=>fs.textContent=document.fullscreenElement?@X@:@O@);show(cur);'''
def build(lang):
    os.environ['COMIC_LANG']=lang; importlib.reload(B); tr=B.tr
    secs=[f'<section class="page slide cover" aria-label="{tr("Okładka")}">{B.img("cover",tr("Matylda, Marek i trzy roboty wokół wybrzuszonej puszki pod szklanym kloszem."))}<h1>{tr("Jedna<br>zła puszka")}</h1><p>{tr("Pierwszy dzień Matyldy<br>w Rybeksie i trzy<br>pomocnice AI")}</p></section>']; first=[0]
    for pg in (B.p1,B.p2,B.p3,B.p4,B.p5):
        col,label=re.search(r'class="page (\w)" id="s\d" aria-label="([^"]+)"',pg).groups(); head=re.search(r'<header>.*?</header>',pg)[0]
        parts=pg.split('</header>',1)[1].rsplit('</section>',1)[0].split('<div class="row">')[1:]; first.append(len(secs))
        for i,x in enumerate(parts):
            r,_,foot=x.rpartition('</figure></div>'); cls=' cont' if i else ''
            if 'class="p f"' in r: cls+=' full'
            secs.append(f'<section class="page slide {col}{cls}" aria-label="{label}, {tr("ekran")} {i+1} {tr("z")} {len(parts)}">{head}<div class="row">{r}</figure></div>{foot}</section>')
    hrefs={'pl':'index.html','en':'en/index.html'} if lang=='pl' else {'pl':'../index.html','en':'index.html'}
    nav=(f'<nav aria-label="{tr("Nawigacja komiksu")}"><a class="home" href="{B.ROOT}index.html" aria-label="Tech Labs"><img src="{B.ART}edulab-mark-ink.png" alt=""><span>Tech Labs</span></a><button id="prev" type="button">{tr("Wstecz")}</button>'
      +''.join(f'<a data-p href="#e{f+1}">{t}</a>' for f,t in zip(first,[tr('Okładka'),'1','2','3','4','5']))
      +f'<span id="cnt" aria-live="polite"></span><button id="next" type="button">{tr("Dalej")}</button><button id="fs" type="button">{tr("Pełny ekran")}</button><span class="langs" role="group" aria-label="{tr("Język")}">'
      +''.join(f'<a href="{h}" lang="{l}" hreflang="{l}"{" class=on aria-current=true" if l==lang else ""}>{l.upper()}</a>' for l,h in hrefs.items())+'</span></nav>')
    js=JS.replace('@F@',str(first)).replace('@X@',json.dumps(tr('Zamknij pełny ekran'),ensure_ascii=False)).replace('@O@',json.dumps(tr('Pełny ekran'),ensure_ascii=False))
    title=tr('Jedna zła puszka – komiks Tech Labs'); desc=tr('Komiks o pierwszym dniu Matyldy w fabryce konserw i o trzech pomocnicach AI z laboratoriów Tech Labs.')
    doc=f'''<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><meta name="description" content="{desc}"><meta name="theme-color" content="#FFD500">
<!-- Generated by comic/src/build.py: edit comic/src, not this file. -->
<link rel="icon" type="image/png" href="{B.ART}edulab-mark-ink.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Grandstander:wght@500..800&family=IBM+Plex+Sans:wght@400;500;600&family=Outfit:wght@600;700;800&display=swap">
<style>{B.conv(B.CSS+EXTRA)}</style></head><body>
{B.conv(nav+"<main>"+chr(10).join(secs)+"</main>")}
<script>{js}</script></body></html>
'''
    assert '—' not in doc
    p=OUT/('index.html' if lang=='pl' else 'en/index.html'); p.write_text(doc); print(p,len(secs),'screens')
for l in ('pl','en'): build(l)
