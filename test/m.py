import sys
from PIL import Image
n=int(sys.argv[1]); w,h=720,405; im=Image.new('RGB',(1440,h*((n+1)//2)))
for i in range(n): im.paste(Image.open(f'/tmp/d{i}.png').convert('RGB').resize((w,h)),((i%2)*w,(i//2)*h))
im.save('/tmp/m.png')
