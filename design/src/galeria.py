"""Cria galeria.html com todas as telas, na ordem e nos grupos do arquivo do FigCraft."""
import glob,html,os,urllib.parse
G=[(1,'Início'),(4,'Baralhos'),(7,'Cartões'),(16,'Estudo: frente azul, verso branco'),(26,'Áudio e fim da sessão'),(31,'Estatísticas, vozes e ajustes'),(40,'Confirmações e avisos'),(42,'Tema escuro')]
d=dict(G); o=['<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Lingo Cards, telas</title><style>body{font:17px/1.5 system-ui;margin:0;padding:40px 5vw;background:#e9ecf5;color:#0c1b4d}h2{margin:56px 0 16px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(520px,1fr));gap:28px}img{width:100%;display:block;border:1px solid #c9d3ee}a{color:inherit;text-decoration:none}p{margin:8px 0 0;font-weight:600}</style><h1>Lingo Cards, 44 telas</h1><p>Clique em uma tela para ver no tamanho real.</p>']
op=False
for f in sorted(glob.glob('telas/*.png')):
    n=os.path.basename(f)[:-4]; k=int(n[:2])
    if k in d:
        o.append(('</div>' if op else '')+f'<h2>{d[k]}</h2><div class="g">'); op=True
    u='telas/'+urllib.parse.quote(os.path.basename(f)); o.append(f'<a href="{u}"><img loading="lazy" src="{u}" alt=""><p>{html.escape(n.replace("-"," "))}</p></a>')
open('galeria.html','w',encoding='utf8').write('\n'.join(o)+'</div></html>')
