"""Recorta cada tela da imagem geral e monta folhas de conferência."""
import json,sys,os
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
im=Image.open('telas.png').convert('RGB'); pos=json.load(open('.pos.json',encoding='utf8'))
os.makedirs('telas',exist_ok=True)
W,H=1200,760; s=im.width/pos['w']; shots=[]
for n,x,y in pos['t']:
    c=im.crop((round(x*s),round(y*s),round((x+W)*s),round((y+H)*s))); c.save(f"telas/{n.replace(',','').replace(' ','-')}.png"); shots.append(c)
