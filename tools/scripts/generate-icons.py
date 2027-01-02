"""Generate application icons from the original TIL identity; requires Pillow."""
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2]
target=root/'src/assets/icons'
target.mkdir(parents=True,exist_ok=True)
master=Image.open(root/'docs/assets/icon-master.png').convert('RGBA')
for size in (32,72,96,128,144,152,192,384,512):
    master.resize((size,size),Image.Resampling.LANCZOS).save(target/f'icon-{size}.png',optimize=True)
# Android maskable icon: all non-background content within the safe central circle.
mask=Image.new('RGBA',(512,512),'#025b56')
inner=master.resize((286,286),Image.Resampling.LANCZOS)
mask.alpha_composite(inner,(113,113))
mask.convert('RGB').save(target/'icon-maskable-512.png',optimize=True)
master.save(root/'src/favicon.ico',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
print('Original identity icons regenerated locally.')
