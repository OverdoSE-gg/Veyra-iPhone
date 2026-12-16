from pathlib import Path
import random,math
dst=Path('public/chalk')
roles={
 'dev':'''<path fill="#77c2ff" d="M9.8 2.2q2.2-2 4.4 0l1.6 1.5 2.1.1q2 .2 2.2 2.6l.2 1.8 1.4 1.5q2 2.2 0 4.4l-1.4 1.7-.2 1.9q-.2 2.3-2.4 2.5l-2 .1-1.5 1.5q-2.2 2-4.4 0l-1.6-1.5-2-.1q-2.1-.2-2.4-2.5l-.1-2-1.5-1.6q-2-2.2 0-4.4l1.5-1.6.1-1.9q.2-2.2 2.4-2.4l2-.1z"/><path d="m7.1 12.6 3.1 3.1 6.8-7.2" fill="none" stroke="#102238" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>''',
 'support':'''<path d="M12 2 15 9l7 .6-5.4 4.8 1.7 7L12 17.6l-6.4 3.8 1.6-7L2 9.6 9 9Z" fill="#ffbd4f" stroke="#ffd987" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 3v10L3 10l6-.6z" fill="#ffe598"/>''',
 'active':'''<path fill="#f07e60" d="M3 1h6l3 6 3-6h6l-5 10H8z"/><circle cx="12" cy="14" r="8" fill="#faaa39" stroke="#ffe296" stroke-width="1.5"/><path d="M12 9.4 13.4 12.7 17 14 13.4 15.4 12 19l-1.4-3.6L7 14l3.6-1.3z" fill="#603820"/>''',
 'user':'''<circle cx="12" cy="7" r="4.6" fill="#bec0cb"/><path d="M3.2 19.9c.2-4.1 3.2-6.5 8.8-6.5s8.6 2.4 8.8 6.5c0 1.2-1 1.7-2.2 1.7H5.4c-1.2 0-2.2-.5-2.2-1.7" fill="#bec0cb"/>'''
}
for name,mark in roles.items():
 (dst/f'{name}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">{mark}</svg>')
# Ink motifs are hand-placed, then overdrawn in thin broken strokes.
glyphs={
 '1': ('#e8b4ff','M63 10 23 55 51 51 36 91 81 39 54 43 Z M16 27l12 6 M32 11l6 12 M70 75l14 5 M80 61l12 -1'),
 '38':('#b6e89a','M26 87Q49 75 52 44M50 64Q64 52 81 59Q69 71 50 66 M41 75Q23 78 19 59Q37 61 41 75 M49 31C20 17 53 2 56 23C66 0 89 29 65 33 C94 44 59 66 56 41 C45 65 22 40 49 31Z M58 34a4 4 0 1 1 -8 -1a4 4 0 1 1 8 1'),
 '3':('#ff9dad','M49 14Q57 40 82 46Q57 53 51 87 Q42 57 14 52Q41 42 49 14Z M77 8 Q80 20 90 21Q80 23 77 33 Q75 24 66 22Q75 19 77 8 M18 69l3 17 M12 79l16-3'),
 '31':('#faca70','M29 52Q15 39 30 23 Q47 7 70 21 Q80 26 81 40L78 54 Q52 45 29 52L11 65 Q32 70 53 61 L78 54 M31 51Q36 22 55 17 M58 45l3-14 M52 38l16-4 M12 77l55-6M33 84l42-6'),
 '4':('#f7b3ca','M62 12C28 27 55 69 84 53 C68 98 9 78 17 42Q24 15 62 12 M76 17L78 38M68 30L89 26M12 81l29 3 M27 89l37-3'),
 '5':('#73e1d6','M13 66C-1 0 87 -10 88 57 M17 47C22 6 76 5 81 49 M26 48Q4 51 19 81L36 79 29 48Z M70 47Q91 42 86 73L69 81 65 51 Z M44 40l2 18M54 37l2 24'),
 '6':('#96c5ff','M44 28a16 16 0 1 1 28 14 M10 69L36 32 58 62 74 44 92 65 M23 54l13-3 7 5 M8 74Q21 69 46 74T90 73 M25 81l49 1M32 88l16-1'),
 '7':('#ff966a','M56 47 77 14 88 18 79 34 72 33 59 55 C74 68 54 65 51 72 Q45 96 24 84 Q1 68 25 56 Q35 54 35 46 C40 30 48 52 56 47 M71 27L41 63 M29 66L42 75 M38 59l8 6 M10 28l13 7 M31 13l4 14')
}
def ink(path,clr,r,scale=1):
 lines=[]
 for j in range(6):
  x,y=(r.uniform(-1.6,1.6)*scale for _ in (1,2))
  dash=f'stroke-dasharray="{r.randint(3,15)} {r.randint(2,7)}"' if j<4 else ''
  lines.append(f'<path d="{path}" transform="translate({x:.1f} {y:.1f})" {dash} stroke-width="{(1.5 if j>=4 else .9)*scale:.2f}" opacity="{.67 if j==5 else .4}"/>')
 return f'<g fill="none" stroke="{clr}" stroke-linecap="round" stroke-linejoin="round">'+''.join(lines)+'</g>'
def svg(w,h,s,rough):
 return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}"><defs><filter id="chalk" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="{rough}" xChannelSelector="R" yChannelSelector="G"/></filter></defs><g filter="url(#chalk)">{s}</g></svg>'
r=random.Random(788)
for name,(color,d) in glyphs.items():
 (dst/(name+'.svg')).write_text(svg(100,100,ink(d,color,r),3.3))
lines=''
for x,y,a in [(115,52,9),(265,33,6),(432,17,8),(700,36,8),(532,55,4),(568,30,7),(50,96,5),(418,70,3),(310,80,4),(174,18,3)]:
 lines+=ink(f'M{x-a} {y}l{a*2} -2M{x} {y-a}l1 {2*a}','#fff',r,.67)
for i in range(110):
 x,y=r.randrange(800),r.randrange(140)
 lines+=f'<circle cx="{x}" cy="{y}" r="{r.uniform(.5,1.9):.2f}" fill="white" opacity=".62"/>'
for j in range(3):
 path='M'
 for x in range(0,820,4):
  y=125+j*27+24*math.sin(.016*x+2*j)+11*math.sin(.037*x+j)+2.5*math.sin(.21*x)+r.random()*3
  path+=f'{x} {y:.1f} '
 lines+=ink(path,'white',r,.85)
lines+=ink('M286 47Q324 18 383 12M288 46L355 14 M280 49l5 -5 M604 44q-58 18 -28 58q12 14 42 4Q574 86 604 44','white',r,1)
(dst/'sky.svg').write_text(svg(800,205,lines,2.8))

