"""Pages of the comic "Jedna zła puszka" / "One Bad Can": panels, bubbles, captions.

Every text is written in Polish and passed through tr(); the English version comes from texts_en.py.
A Polish text without a translation stops the build. Lengths written as 12u scale with the page (see build.py).
"""
import html, math, os, re
from texts_en import EN, SAME
LANG=os.environ.get('COMIC_LANG','pl')
ROOT='../' if LANG=='pl' else '../../'   # site root
ART='art/' if LANG=='pl' else '../art/'
def tr(t): return t if LANG=='pl' or t in SAME else EN[t]
def img(n,alt): return f'<img src="{ART}{n}.webp" alt="{html.escape(alt)}">'
def tail(bx,by,tx,ty,w=22):
    d=math.hypot(tx-bx,ty-by); nx,ny=-(ty-by)/d*w,(tx-bx)/d*w
    cx,cy=(bx+tx)/2+nx*.7,(by+ty)/2+ny*.7
    return f'<path d="M{bx+nx:.0f} {by+ny:.0f}Q{cx:.0f} {cy:.0f} {tx} {ty}Q{cx-nx*.6:.0f} {cy-ny*.6:.0f} {bx-nx:.0f} {by-ny:.0f}Z"/>'
def B(x,y,w,t,tl,fs=29,cls=''):   # bubble: left, top, width, text, tail (from x,y to x,y)
    t=tr(t)
    return ('b',f'<p class="b {cls}" style="left:{x}u;top:{y}u;width:{w}u;font-size:{fs}u">{t}</p>',tail(*tl))
def C(x,y,w,t,fs=26): return ('c',f'<p class="c" style="left:{x}u;top:{y}u;width:{w}u;font-size:{fs}u">{tr(t)}</p>','')
def T(x,y,t,cls='',st=''): return ('t',f'<p class="t {cls}" style="left:{x}u;top:{y}u;{st}">{tr(t)}</p>','')
def P(size,n,alt,*items):
    W,H={'l':(936,624),'s':(624,624),'f':(1580,790)}[size]
    tails=''.join(i[2] for i in items)
    return f'<figure class="p {size}">{img(n,tr(alt))}<svg viewBox="0 0 {W} {H}" aria-hidden="true">{tails}</svg>{"".join(i[1] for i in items)}</figure>'
def page(i,col,title,sub,rows,foot=''):
    title,sub=tr(title),tr(sub)
    r=''.join(f'<div class="row">{"".join(x)}</div>' for x in rows)
    return f'<section class="page {col}" id="s{i}" aria-label="{tr("Strona")} {i}: {title}"><header><h2>{title}</h2><span>{sub}</span></header>{r}{foot}</section>'
def foot(work,turn,lab,path):
    return f'<div class="foot"><div><b>{tr("W pracy Matyldy")}</b><p>{tr(work)}</p></div><div class="turn"><b>{tr("Twoja kolej")}</b><p>{tr(turn)}</p><a href="{ROOT}{path}/">{tr("Otwórz")} {lab}</a></div></div>'

p1=page(1,'k','Puszka','Pierwszy dzień Matyldy',[
 [P('l','p1-1','Biuro w deszczowy poranek. Matylda stoi w drzwiach, Marek wskazuje karton na biurku.',
   C(18,18,900,'Rybex, producent konserw rybnych. Matylda zaczyna pracę w dziale reklamacji: przyjmuje zgłoszenia, szuka zasad i pilnuje, żeby klient dostał odpowiedź.'),
   B(290,146,470,'Tu się nigdy nic nie dzieje.',(690,180,775,262))),
  P('s','p1-2','Karton z zagniecionym rogiem, w środku jedna puszka z wybrzuszonym wieczkiem.',T(330,44,'psssyt','sfx','transform:rotate(-8deg)'))],
 [P('s','p1-3','Matylda i Marek odchylają się od kartonu.',
   B(60,70,250,'Ona tak ma?',(250,105,335,208)),B(424,110,140,'Nie.',(500,145,530,212))),
  P('l','p1-4','Otwarty notes Matyldy z trzema pytaniami.',
   T(80,70,'1. Co mówią<br>nasze zasady?','hand'),T(80,290,'2. Kto to<br>załatwi?','hand'),T(500,70,'3. Jak ona<br>nam uciekła?','hand'))],
 [P('l','p1-5','Matylda przy laptopie, za nim sylwetki trzech robotów.',
   B(30,60,500,'Trzy pytania.<br>Trzy laboratoria.',(190,120,175,228)),
   C(560,60,350,'Każde pokazuje od środka jednego pomocnika AI.')),
  P('s','p1-6','Marek odchodzi z kubkiem.',B(110,56,400,'To ja zrobię kawę.',(330,90,372,182)))]])

p2=page(2,'g','Lampka','Pytanie 1: Co mówią nasze zasady?',[
 [P('l','p2-1','Matylda kładzie kartkę z pytaniem przed robotem z głową lampy.',
   C(18,18,900,'RAG Lab: AI, która odpowiada na podstawie waszych dokumentów.'),
   B(478,100,400,'Do jakiej kwoty mogę sama zatwierdzić zwrot?',(545,170,452,252))),
  P('s','p2-2','Nożyczki tną dokumenty na paski. Pasek najbliższy pytaniu świeci.',
   C(18,18,588,'Aplikacja tnie dokumenty na fragmenty. Do modelu trafiają te, które znaczeniem są najbliżej pytania.'))],
 [P('s','p2-3','Lampka w ciemności, oświetla jeden pasek papieru.',
   B(70,50,240,'300 zł.',(215,110,282,268),54,'big'),B(316,190,270,'No, no. Hojnie!',(560,226,624,196))),
  P('l','p2-4','Matylda pokazuje odwrót paska z czerwoną pieczątką, Lampka rozkłada ręce.',
   B(180,22,560,'To nie jest nasza zasada.<br>Ktoś to dopiero zaproponował.',(655,90,668,190)),
   B(26,150,262,'Taką kartkę dostałam.',(150,220,165,292)),
   T(326,351,'PROJEKT,<br>NIEZATWIERDZONY','stamp'))],
 [P('l','p2-5','Matylda wyjmuje projekt ze stosu, Lampka wskazuje nowy pasek.',
   B(560,52,330,'<strong>200 zł.</strong><br>Tu jest źródło.',(715,140,722,285)),
   T(722,540,'obowiązuje','tag green')),
  P('s','p2-6','Matylda pisze w notesie, obok puszka pod kloszem.',
   B(32,26,560,'Czyli sprawdzam też, co przeczytała. Sama odpowiedź mi nie wystarczy.',(225,110,212,196)))]],
 foot('Nie przekopuje segregatorów. Dostaje odpowiedź razem ze źródłem i może ją sprawdzić.',
  'Wpuść projekt do bazy, a potem go usuń. Zobacz, jak zmienia się odpowiedź.','RAG Lab','rag-lab'))

p3=page(3,'n','Złota Rączka','Pytanie 2: Kto to załatwi?',[
 [P('s','p3-1','Marek chce wlać ocet do ekspresu, Matylda go powstrzymuje.',
   B(30,50,430,'Marek. Odstaw ten ocet.',(130,85,118,232)),T(446,414,'E04','tag red')),
  P('l','p3-2','Matylda pisze na laptopie obok ekspresu.',
   B(40,24,600,'Mój Barista Pro 500 pokazuje błąd E04. Co mam zrobić i czy obejmuje to gwarancja?',(560,100,662,222)),
   T(398,336,'Northstar Appliances<br>Emma Wilson','screen'),
   C(18,514,690,'Service Agent Lab: AI, która używa narzędzi, żeby coś załatwić. Matylda loguje się jako Emma Wilson, klientka do ćwiczeń.',24))],
 [P('l','p3-3','Robot podaje karteczkę przez okienko w ścianie z sześcioma okienkami.',
   *[T(x-62,y-11,s,'plate') for x,y,s in [(138,33,'ZAMÓWIENIA'),(570,33,'GWARANCJE'),(817,33,'BAZA WIEDZY'),(132,324,'CRM'),(574,324,'LOGISTYKA'),(818,324,'ZGŁOSZENIA')]],
   T(112,88,'1','num'),T(544,110,'2','num'),T(792,110,'2','num'),
   C(420,540,506,'Model tylko pisze prośbę. Narzędzie uruchamia aplikacja i to ona oddaje wynik.',22)),
  P('s','p3-4','Robot układa trzy karteczki, Marek chowa butelkę za plecami.',
   B(14,12,596,'Gwarancja jest ważna do 12 marca 2028. E04 to zablokowany przepływ wody. Proszę sprawdzić zbiornik i filtr, a potem odkamienić ekspres właściwym zestawem.',(190,150,172,248),24),
   T(60,546,'Nie używaj octu.','tag red'))],
 [P('l','p3-5','Robot podaje formularz i czeka z długopisem w powietrzu. Obok dwa przyciski i frytkownica.',
   C(18,18,640,'Inna sprawa: frytkownica po gwarancji.'),
   B(230,96,520,'Zgłoszenie naprawy zmienia dane firmy. Potrzebuję decyzji.',(300,165,208,240)),
   T(276,420,'Zgłoszenie<br>naprawy','form'),T(503,500,'ZATWIERDŹ','btn'),T(613,500,'ODRZUĆ','btn')),
  P('s','p3-6','Palec Matyldy nad przyciskami, Marek zagląda jej przez ramię.',
   B(170,12,440,'I ona tak czeka na ciebie?',(500,50,500,186),27),
   B(12,86,390,'To mi się w niej najbardziej podoba.',(190,130,215,205),27))]],
 foot('Nie dzwoni po działach. Opisuje problem raz, agent sprawdza systemy i pyta o zgodę, zanim cokolwiek zmieni.',
  'Wyślij wiadomość i prześledź każde wywołanie narzędzia. Potem wyłącz jedno z nich i wyślij ją jeszcze raz.','Service Agent Lab','agent-lab'))

p4=page(4,'z','Soczewka','Pytanie 3: Jak ona nam uciekła?',[
 [P('l','p4-1','Zmęczony Marek ręcznie sprawdza puszki na taśmie.',
   C(18,18,760,'RYBEX Vision Lab: AI, która uczy się patrzeć.'),
   B(480,96,430,'Dobra. Dobra. Dobra. Dob... zaraz, a tamta?',(540,160,428,250))),
  P('s','p4-2','Matylda sortuje zdjęcia puszek na dwie tace, robot patrzy.',
   B(110,10,500,'Jak wygląda wadliwa puszka?',(560,45,505,195)),
   B(10,82,480,'Pokażę ci. Dużo ci ich pokażę.',(230,110,222,168),26),
   T(70,585,'DOBRA','tray'),T(394,585,'WADLIWA','tray'))],
 [P('s','p4-3','Zdjęcia wpadają do obiektywu robota, na wykresie rośnie krzywa.',
   C(18,18,588,'Nikt nie wpisuje reguł. Model uczy się z podpisanych przykładów. Z tych podpisanych błędnie też.')),
  P('l','p4-4','Robot strąca wgniecioną puszkę, a wybrzuszona jedzie dalej w czerwonej obwódce.',
   T(16,296,'BRZDĘK!','sfx','font-size:40u;transform:rotate(-10deg)'),
   B(370,60,430,'Czekaj. Jedna ci uciekła.',(680,95,712,200)))],
 [P('s','p4-5','Pętla: zdjęcie puszki, podpis, dane treningowe, nauka.',
   T(219,250,'Błąd na linii staje się następną lekcją.','mid')),
  P('l','p4-6','Robot podaje niepewną puszkę Markowi na stanowisku kontroli ręcznej.',
   B(110,60,380,'Tej nie jestem pewna.',(300,95,310,250)),
   B(530,46,390,'No wreszcie. Maszyna, która pyta.',(730,100,712,190)),
   T(712,520,'PRZYPADKI NIEPEWNE','tag green','font-size:18u'))]],
 foot('Kamera ogląda każdą puszkę, a wątpliwe oddaje człowiekowi. Chodzi o to, żeby zła puszka nie dojechała do klienta.',
  'Wytrenuj własny model, wpuść go na linię 3D i zobacz, co mu umknie.','RYBEX Vision Lab','vision-lab'))

p5=page(5,'k','Koniec dnia','Kto co zrobił',[
 [P('s','p5-1','Matylda rozmawia przez telefon przy biurku.',
   C(18,18,470,'Matylda oddzwania do klienta.'),
   B(60,92,530,'Partia jest wstrzymana. Puszkę odbierze dział jakości.',(280,160,262,222))),
  P('l','p5-2','Notes z odpowiedziami na trzy pytania.',
   T(76,46,'1. Co mówią zasady?<i>Lampka znajduje.<br>Ja sprawdzam źródło.</i>','hand sm'),
   T(76,284,'2. Kto to załatwi?<i>Agent przygotowuje.<br>Ja zatwierdzam.</i>','hand sm'),
   T(498,46,'3. Jak uciekła?<i>Kamera wyłapuje.<br>Ja uczę ją na błędach.</i>','hand sm'))],
 [P('l','p5-3','Trzy roboty w rzędzie: z kartką, kluczem i zdjęciem puszki.',
   B(14,134,290,'Odpowiadam z tego, co mi dasz.',(190,170,200,312)),
   B(290,14,350,'Używam narzędzi, na które pozwolisz.',(465,80,462,212)),
   B(612,140,310,'Uczę się z tego, co mi pokażesz.',(730,200,716,360))),
  P('s','p5-4','Marek przynosi dwie kawy.',
   B(12,12,540,'Czyli AI odwaliła za ciebie cały pierwszy dzień.',(200,80,205,182)),
   B(338,142,250,'Robotę tak. Decyzje były moje.',(560,195,624,176)))],
 [P('f','p5-5','Biurko o zmierzchu, laptop z trzema kartami, puste krzesło i puszka pod kloszem.',
   C(30,30,700,'Biurko czeka. Które pytanie jest twoje?',34),
   T(1330,40,'psssyt','sfx','font-size:34u;transform:rotate(-8deg)'),
   *[('t',f'<a class="card" style="left:{x}u;top:{y}u" href="{ROOT}{h}/">{t}</a>','') for x,y,h,t in [(596,228,'rag-lab','RAG<br>Lab'),(744,228,'agent-lab','Service<br>Agent<br>Lab'),(891,228,'vision-lab','RYBEX<br>Vision<br>Lab')]])]],
 f'<p class="end">{tr("Rybex, Northstar Appliances i ich klienci są fikcyjni. Laboratoria są prawdziwe:")} <a href="{ROOT}index.html">Tech Labs</a></p>')
CSS='''*{box-sizing:border-box;margin:0}
html{scroll-behavior:smooth;scroll-padding-top:62px}
body{--pw:min(1100px,100vw - 32px);background:#e6ddcf;color:#2e1f45;font-family:Grandstander,sans-serif}
body.fit{--pw:min(100vw - 32px,(100vh - 84px)*.735)}
nav{position:sticky;top:0;z-index:9;display:flex;gap:6px;align-items:center;justify-content:center;flex-wrap:wrap;padding:8px;background:#fdf6e9;border-bottom:2px solid #d9cbb4}
nav a,nav button{font:600 16px/1 Grandstander,sans-serif;color:#2e1f45;text-decoration:none;background:none;border:2px solid transparent;border-radius:10px;padding:11px 12px 7px;cursor:pointer}
nav a:hover,nav button:hover{background:#eee4fb}nav a.on{background:#6a4bb3;color:#fff}nav button{border-color:#9a86c9}
:focus-visible{outline:3px solid #6a4bb3;outline-offset:2px}
.page{--u:calc(var(--pw)/1700);position:relative;width:var(--pw);margin:22px auto;background:#fdf6e9;padding:52u 60u 44u;border-radius:14u;box-shadow:0 4px 22px #5a452244}
header{display:flex;align-items:baseline;gap:26u;height:104u}
h2{font-size:72u;font-weight:800;line-height:1;color:var(--ac)}header span{font-size:36u;font-weight:600}
.k{--ac:#b3521f;--bg:#fbe7cf}.g{--ac:#6a4bb3;--bg:#eee4fb}.n{--ac:#17688f;--bg:#dcedf7}.z{--ac:#2f7d4f;--bg:#dff2e2}
.row{display:flex;gap:20u;margin-bottom:20u}
.p{position:relative;height:624u;border-radius:14u;overflow:hidden;flex:none}.l{width:936u}.s{width:624u}.f{width:1580u;height:790u}
.p img{width:100%;height:100%;object-fit:cover;display:block}.f img{object-position:50% 61%}
.p svg{position:absolute;inset:0;width:100%;height:100%}.p svg path{fill:#fffdf6}
.b,.c,.t,.card{position:absolute}
.b{background:#fffdf6;border-radius:46u 52u 44u 54u/50u 44u 54u 46u;padding:18u 24u 12u;font-weight:600;line-height:1.2;text-align:center}
.b.big{font-weight:800;white-space:nowrap}.b strong{font-size:54u;font-weight:800;line-height:1.05}
.c{background:#ffe9a8;border-radius:8u;padding:13u 18u 7u;font-weight:600;line-height:1.24}
.t{font-weight:700;line-height:1.15}
.sfx{font-size:52u;font-weight:800;color:#c93a28}
.hand{font:700 62u/1.05 Caveat,cursive;color:#3b2a63}.hand.sm{font-size:48u}.hand i{display:block;font-style:normal;color:#b3521f;font-size:44u;margin-top:8u}
.stamp{width:200u;transform:rotate(-17deg);text-align:center;color:#c93a28;font-weight:800;font-size:18.5u}
.tag{color:#fff;font-size:22u;padding:8u 13u 3u;border-radius:7u}.green{background:#2f7d4f}.red{background:#b92f20}
.plate{width:124u;text-align:center;font-size:16u;font-weight:800;color:#17435c;white-space:nowrap}
.num{width:52u;height:52u;border-radius:50%;background:#ffd76a;text-align:center;font-size:32u;font-weight:800;padding-top:10u}
.screen{font-size:17u;line-height:1.5}.form{font-size:25u;color:#17688f}
.btn{width:120u;text-align:center;font-size:17u;font-weight:800;color:#fff}
.tray{width:120u;text-align:center;font-size:23u;font-weight:800;color:#fff}
.mid{width:186u;text-align:center;font-size:25u;color:#1f5a37}
.card{width:130u;height:158u;display:grid;place-items:center;text-align:center;font-size:24u;font-weight:800;line-height:1.15;color:#2e1f45;text-decoration:none}.card:hover{text-decoration:underline}
.foot{display:grid;grid-template-columns:1fr 1fr;gap:20u}.foot>div{background:var(--bg);border:4u solid var(--ac);border-radius:18u;padding:24u 28u 20u;font-size:29u;font-weight:600;line-height:1.28}
.foot b{display:block;font-weight:800;color:var(--ac);font-size:32u;margin-bottom:4u}.foot a{display:inline-block;margin-top:12u;background:var(--ac);color:#fff;text-decoration:none;border-radius:12u;padding:13u 20u 8u;font-weight:700}
.end{text-align:center;font-size:25u;font-weight:600;padding-top:8u}.end a{color:#6a4bb3}
.cover{padding:0;height:2246u;overflow:hidden}.cover img{width:100%;height:100%;object-fit:cover;object-position:50% 75%;display:block}
.cover h1,.cover p{position:absolute;left:0;right:0;text-align:center}.cover h1{top:130u;font-size:172u;font-weight:800;line-height:1;color:#3b2a63}.cover p{top:350u;font-size:58u;font-weight:600;line-height:1.25}
'''
conv=lambda s:re.sub(r'(?<![\w#])(-?\d+(?:\.\d+)?)u\b',r'calc(\1*var(--u))',s)
