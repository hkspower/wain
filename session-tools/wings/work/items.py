import json
W=[ # id, name, ar, price, downforce, grip, slide%, top, airbrake, look
("wing-ducktail","Carbon Ducktail","سبويلر ذيل البطة",180,.3,0,3,0,0,"A small carbon lip that rides up off the tail."),
("wing-street","Low Street Wing","جناح شارع نازل",260,.5,0,5,0,0,"One low blade on two short posts."),
("spoiler","GT Wing","جناح جي تي",300,.8,.1,8,2,0,"The classic: a carbon blade on two uprights."),
("wing-swan","Swan-Neck GT Wing","جناح رقبة البجعة",720,1.1,0,10,3,0,"Hung from above, so the air under it stays clean."),
("wing-double","Double-Plane Race Wing","جناح سباق طابقين",1150,1.5,0,12,6,0,"Two blades, one over the other."),
("wing-attack","Time-Attack Wing","جناح تايم أتاك",1600,1.9,0,15,10,0,"The tall one, with end plates like doors."),
("wing-active","Active Air-Brake Wing","جناح متحرك",2400,1.2,0,10,3,2.0,"Stands up when you brake."),
("wing-demon","Demon Wing","جناح الشيطان",1900,1.4,0,12,5,0,"Horned end plates and a red light line."),
]
items=[]
for i,(id,n,ar,p,df,g,sl,top,ab,look) in enumerate(W,1):
    d=f"+{df:g} m/s² downforce at 250 km/h, growing with speed"
    if g: d+=f". +{g:g} grip, {sl}% less slide"
    else: d+=f", and {sl}% less slide"
    if ab: d+=f". Under braking it stands up: +{ab:g} m/s² of braking at 250 km/h"
    d+= f". Costs {top} km/h of top speed." if top else ". Costs no top speed."
    items.append(dict(n=i,id=id,cat="wing",name=n,ar=ar,price=p,desc=d,look=look,effect=dict(downforce=df,grip=g,slidePct=-sl,topSpeedKmh=-top,airbrake=ab)))
out=dict(
 note="Category 'wing' is an exclusive slot (one wing at a time). 'wing-stock' is the free part every car has: the car's own tail as delivered. 'spoiler' is the OLD id, kept for saves: it is now wing 3 and moves from cat 'extras' to cat 'wing'. 'wingskin' is a second exclusive slot, looks only: which carbon the fitted wing is made of.",
 categories=[dict(cat="wing",label="WINGS",ar="الأجنحة",looksOnly=False),dict(cat="wingskin",label="WING CARBON",ar="كاربون الجناح",looksOnly=True)],
 stock=[dict(id="wing-stock",cat="wing",name="Factory Tail",ar="ذيل الوكالة",price=0,desc="The tail this car left the factory with, wing or no wing. Free, and always there to go back to.",effect={}),
        dict(id="wingskin-twill",cat="wingskin",name="Twill Carbon",ar="كاربون منسوج",price=0,desc="Woven 2x2 carbon under clear lacquer. Comes with every wing, free. Cosmetic.",effect={})],
 items=items,
 finishes=[dict(id="wingskin-forged",cat="wingskin",name="Forged Carbon",ar="كاربون فورج",price=240,desc="Marbled forged carbon in place of the weave, on any wing you fit. Cosmetic.",effect={})],
 rule="On a car that comes with a wing of its own (Demon Hunter, Zeta 300 GTR, Kaiju R and the two attack-kit cars with the old body) the shop wing takes its place, so the factory wing's 0.6 comes off first. The before/after preview (previewEffects) already shows this.")
json.dump(out,open(__file__.replace('work/items.py','ITEMS.json'),'w'),ensure_ascii=False,indent=1)
for i in items: print(len(i['desc']),i['desc'])
