import {row,col,free,text as t,rect,icon,press,spacer,setFont,build} from './lib.mjs';
const W=1200,H=760; const out=[];
const add=(name,i,j,fill,...c)=>out.push(free({name,x:i*(W+80),y:j*(H+80),w:W,h:H,fill,clip:true},...c));
/* ---------- A. Blocos ---------- */
{ setFont('Lexend');
 const ink='#17203A',mut='#66708A',line='#DCE2EE',blue='#2456E6',deep='#1839A3',sun='#FFC530',coral='#F2603E',mint='#12966A';
 const nav=(ic,l,on)=>row({w:'fill',gap:12,padding:[11,14,11,14],cornerRadius:12,fill:on?'#E6EDFF':'none'},icon(ic,22,on?blue:mut),t(l,15,on?600:500,on?blue:mut));
 const side=col({w:220,h:H,x:0,y:0,padding:[28,16,24,16],gap:6,stroke:line,strokeWeight:2,strokeSides:[false,true,false,false]},
   row({padding:[0,0,22,12]},t('Lingo Cards',21,800,ink)),nav('layers','Baralhos',true),nav('chart-column','Estatísticas'),nav('audio-lines','Vozes'),nav('settings','Ajustes'));
 const deck=(word,color,name,meta,due,main)=>row({w:'fill',gap:20,padding:[14,18,14,14],cornerRadius:18,stroke:line,strokeWeight:2,fill:'#FFFFFF'},
   row({w:148,h:84,mainAlign:'center',fill:color,cornerRadius:10},t(word,25,700,color===sun?ink:'#FFFFFF')),
   col({gap:4},t(name,19,600,ink),t(meta,14,400,mut)),spacer(),
   due?t(due,15,500,ink):t('Em dia',15,500,mint),
   main?press(deep,{},row({padding:[12,26,12,26],fill:blue,cornerRadius:14},t('Estudar',16,700,'#FFFFFF'))):press(line,{},row({padding:[10,22,10,22],fill:'#FFFFFF',stroke:line,strokeWeight:2,cornerRadius:14},t(due?'Estudar':'Abrir',16,600,blue))));
 add('A Início',0,0,'#FFFFFF',side,
  col({x:220,y:0,w:W-220,h:H,padding:[36,48,36,48],gap:18},
   row({w:'fill',gap:16},t('Hoje faltam 12 cartões',30,700,ink),spacer(),row({gap:8},icon('flame',24,coral),t('5 dias',17,700,coral))),
   row({w:'fill',gap:14},free({w:760,h:18,fill:'#E7ECF5',cornerRadius:9},rect({x:0,y:0,w:304,h:18,fill:blue,cornerRadius:9})),t('8 de 20',15,600,mut)),
   row({w:'fill',padding:[16,0,0,0]},t('Seus baralhos',19,600,ink),spacer(),row({gap:8},icon('plus',20,blue),t('Novo baralho',15,600,blue))),
   deck('hello',blue,'Inglês do dia a dia','Inglês · 84 cartões','12 para hoje',true),
   deck('¡hola!',sun,'Viagem ao México','Espanhol · 36 cartões','6 para hoje'),
   deck('bonjour',coral,'Francês básico','Francês · 20 cartões','3 para hoje'),
   deck('1808',ink,'História do Brasil','Geral · 51 cartões',null)));
 add('A Estudo',1,0,'#FFFFFF',
  row({x:48,y:32,w:W-96,gap:20},icon('x',26,mut),free({w:920,h:18,fill:'#E7ECF5',cornerRadius:9},rect({x:0,y:0,w:368,h:18,fill:blue,cornerRadius:9})),t('8 de 20',15,600,mut)),
  t('Leia, ouça e repita em voz alta',17,500,mut,{x:200,y:112,w:800,textAlign:'center'}),
  press(line,{depth:6,r:26,w:800},col({w:800,h:400,mainAlign:'center',crossAlign:'center',gap:44,fill:'#FFFFFF',stroke:line,strokeWeight:2,cornerRadius:26,padding:48},
    t('Could you say that again, please?',42,600,ink,{w:680,textAlign:'center'}),
    row({gap:14},press(deep,{r:20,depth:5},row({w:148,h:84,mainAlign:'center',fill:blue,cornerRadius:20},icon('volume-2',42,'#FFFFFF'))),
      press(line,{r:20,depth:5},row({h:84,padding:[0,24,0,24],gap:10,fill:'#FFFFFF',stroke:line,strokeWeight:2,cornerRadius:20},icon('snail',30,blue),t('Lento',16,600,blue)))))),
  press(deep,{w:360,depth:5,r:16},row({w:360,h:60,mainAlign:'center',gap:12,fill:blue,cornerRadius:16},t('Mostrar resposta',18,700,'#FFFFFF'))),
 ); const s=out.at(-1).children; Object.assign(s[2],{x:200,y:158}); Object.assign(s[3],{x:420,y:622});
 s.push(t('Espaço',14,500,mut,{x:420,y:698,w:360,textAlign:'center'}));
}
/* ---------- B. Ficha pautada ---------- */
{ setFont('Andika');
 const ink='#1C2A44',mut='#5B6B85',desk='#CFE0F5',blue='#1D5FC2',deep='#134488',red='#E2574C',rule='#C9DCF3',paper='#FFFFFF';
 const btn=(l,w,main=true)=>press(main?deep:'#A9C3E4',{w,r:10},row({w:w||undefined,h:52,padding:[0,26,0,26],mainAlign:'center',fill:main?blue:paper,cornerRadius:10},t(l,18,700,main?'#FFFFFF':blue)));
 const lines=(w,h,top,gap)=>[rect({x:0,y:top,w,h:2,fill:red}),...Array.from({length:Math.floor((h-top-gap*.6)/gap)},(_,i)=>rect({x:0,y:top+gap*(i+1),w,h:1.5,fill:rule}))];
 const stack=(x,y,w,h,n,word,name,meta,due)=>[...Array.from({length:n},(_,i)=>rect({x:x+(n-i)*6,y:y+(n-i)*7,w,h,fill:i%2?'#F3F7FC':'#E6EEF8',stroke:'#9DB8DA',strokeWeight:1.5,cornerRadius:6})),
   free({x,y,w,h,fill:paper,stroke:'#9DB8DA',strokeWeight:1.5,cornerRadius:6,clip:true},...lines(w,h,58,34),t(name,19,700,ink,{x:22,y:16}),t(word,h>240?58:34,700,blue,{x:22,y:h>240?98:80}),t(meta,15,400,mut,{x:22,y:h-44}),due?t(due,16,700,red,{x:w-150,y:h-45,w:130,textAlign:'right'}):null)];
 const top=row({x:0,y:0,w:W,h:72,padding:[0,48,0,48],gap:32},t('Lingo Cards',23,700,ink),spacer(),...['Baralhos','Estatísticas','Vozes','Ajustes'].map((l,i)=>t(l,17,i?400:700,i?mut:ink)));
 add('B Início',0,1,desk,top,
  t('Boa noite, faltam 12 cartões para a meta',30,700,ink,{x:48,y:98}),t('Sequência de 5 dias',18,400,mut,{x:48,y:144}),
  ...stack(48,204,520,330,4,'Good morning','Inglês do dia a dia','84 cartões','12 hoje'),
  ...stack(636,204,236,190,3,'¿Qué tal?','Viagem ao México','36 cartões','6 hoje'),...stack(914,204,236,190,2,'Bonjour','Francês básico','20 cartões','3 hoje'),
  ...stack(636,446,236,190,3,'1808','História do Brasil','51 cartões',null),
  free({x:914,y:446,w:236,h:190,stroke:'#7F9FC8',strokeWeight:2,dashes:[8,7],cornerRadius:6},t('+ Novo baralho',18,700,blue,{x:0,y:80,w:236,textAlign:'center'})),
  Object.assign(btn('Estudar inglês',300),{x:48,y:600}));
 add('B Estudo',1,1,desk,
  row({x:48,y:28,w:W-96,gap:20},icon('arrow-left',26,ink),t('Inglês do dia a dia',18,700,ink),spacer(),t('8 de 20',18,400,mut)),
  rect({x:176,y:120,w:860,h:440,fill:'#E6EEF8',stroke:'#9DB8DA',strokeWeight:1.5,cornerRadius:8}),rect({x:168,y:111,w:860,h:440,fill:'#F3F7FC',stroke:'#9DB8DA',strokeWeight:1.5,cornerRadius:8}),
  free({x:160,y:102,w:880,h:440,fill:paper,stroke:'#9DB8DA',strokeWeight:1.5,cornerRadius:8,clip:true},...lines(880,440,84,52),
   t('Leia, ouça e repita em voz alta',18,400,mut,{x:36,y:28}),t('Could you say that again, please?',48,700,ink,{x:36,y:146,w:800,lineHeight:104})),
  Object.assign(press(deep,{r:12,depth:5},row({w:196,h:68,mainAlign:'center',gap:12,fill:blue,cornerRadius:12},icon('volume-2',34,'#FFFFFF'),t('Ouvir',21,700,'#FFFFFF'))),{x:160,y:600}),
  Object.assign(press('#A9C3E4',{r:12,depth:5},row({w:130,h:68,mainAlign:'center',fill:paper,cornerRadius:12},t('Devagar',18,700,blue))),{x:372,y:600}),
  Object.assign(press(deep,{r:12,depth:5},row({w:260,h:68,mainAlign:'center',fill:ink,cornerRadius:12},t('Virar a ficha',20,700,'#FFFFFF'))),{x:780,y:600}));
}
/* ---------- C. Palco azul ---------- */
{ setFont('Bricolage Grotesque');
 const ink='#0C1B4D',blue='#1F49E0',deep='#1534A8',sun='#FFD02E',sunD='#D9A400',pale='#DDE6FF',mut='#56628A';
 const top=(c,m)=>row({x:0,y:0,w:W,h:80,padding:[0,56,0,56],gap:34},t('Lingo Cards',25,800,c),spacer(),...['Baralhos','Estatísticas','Vozes','Ajustes'].map((l,i)=>t(l,17,i?500:800,i?m:c)));
 const line=(name,meta,due,last)=>row({w:'fill',h:78,stroke:'#C9D3EE',strokeWeight:last?0:2,strokeSides:[false,false,true,false],gap:18},t(name,24,700,ink),t(meta,16,500,mut),spacer(),t(due,18,700,due==='Em dia'?mut:blue),icon('chevron-right',24,blue));
 add('C Início',0,2,'#FFFFFF',
  free({x:0,y:0,w:W,h:392,fill:blue},top('#FFFFFF','#C6D3FF'),t('Faltam 12 frases',68,800,'#FFFFFF',{x:56,y:118}),t('Sequência de 5 dias. Meta de hoje: 20 cartões.',20,500,'#DCE5FF',{x:56,y:208}),
   Object.assign(press(sunD,{depth:6,r:16},row({w:270,h:68,mainAlign:'center',fill:sun,cornerRadius:16},t('Estudar agora',23,800,ink))),{x:56,y:274}),
   ...Array.from({length:20},(_,i)=>rect({x:760+(i%5)*78,y:122+Math.floor(i/5)*58,w:66,h:46,cornerRadius:8,fill:i<8?sun:'#3A62EE'}))),
  col({x:56,y:420,w:W-112},line('Inglês do dia a dia','84 cartões','12 para hoje'),line('Viagem ao México','espanhol, 36 cartões','6 para hoje'),line('Francês básico','20 cartões','3 para hoje'),line('História do Brasil','geral, 51 cartões','Em dia',true)));
 add('C Estudo',1,2,blue,
  row({x:56,y:32,w:W-112,gap:10},icon('x',28,'#FFFFFF'),spacer(),...Array.from({length:20},(_,i)=>rect({w:36,h:10,cornerRadius:3,fill:i<8?sun:'#4A6FF2'})),spacer(),t('8/20',18,700,'#FFFFFF')),
  t('Could you say that again, please?',84,800,'#FFFFFF',{x:56,y:148,w:1000,lineHeight:92}),
  t('Leia, ouça e repita em voz alta',21,500,'#DCE5FF',{x:56,y:360}),
  Object.assign(press(sunD,{depth:7,r:22},row({w:250,h:104,mainAlign:'center',gap:16,fill:sun,cornerRadius:22},icon('volume-2',46,ink),t('Ouvir',28,800,ink))),{x:56,y:430}),
  Object.assign(press(deep,{depth:7,r:22},row({w:150,h:104,mainAlign:'center',fill:'#4A6FF2',cornerRadius:22},t('Devagar',21,700,'#FFFFFF'))),{x:324,y:430}),
  row({x:0,y:H-100,w:W,h:100,padding:[0,56,0,56],fill:deep},t('Tentou entender?',19,500,'#DCE5FF'),spacer(),t('Espaço',16,500,'#AFC0FA'),row({w:18,h:1}),row({h:56,padding:[0,30,0,30],fill:'#FFFFFF',cornerRadius:14},t('Mostrar resposta',20,800,blue))));
}
build({out:'direcoes.figcraft',screens:out});
