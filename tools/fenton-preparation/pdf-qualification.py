# Bounds and raster evidence; not a substitute for human visual review of Arabic.
import pathlib, sys, xml.etree.ElementTree as ET
p=pathlib.Path(sys.argv[1])
for f in sorted(p.glob("*.html")):
    root=ET.parse(f).getroot()
    pages=root.findall(".//{*}page")
    assert len(pages)>=3, f
    count=0
    for page in pages:
        w,h=float(page.get("width")),float(page.get("height"))
        words=page.findall(".//{*}word")
        assert len(words)>5,(f,"empty page")
        for word in words:
            x0,y0,x1,y1=(float(word.get(k)) for k in ("xMin","yMin","xMax","yMax"))
            assert -1<=x0<=x1<=w+1 and -1<=y0<=y1<=h+1,(f,word.text,x0,y0,x1,y1,w,h)
            count+=1
    text=" ".join("".join(word.itertext()) for word in root.findall(".//{*}word"))
    assert "-0.4150" in text and "-0.190" in text,(f,"missing sign or precision")
    if not f.name.startswith("ar"):
        assert "SIMULATION" in text,(f,"missing simulation marker")
    images=list(p.glob(f.stem+"-*.png"))
    assert len(images)==2 and all(im.stat().st_size>3000 for im in images),f
    print("PASS PDF bounds/render:",f.stem,len(pages),"pages",count,"words")
assert len(list(p.glob("*.html")))==6
