// Original vector sample prints and garment mockups. Each SVG is self-contained.
const prints=[
`<defs><clipPath id="sun"><circle cx="100" cy="88" r="74"/></clipPath></defs>
<g clip-path="url(#sun)">${['#f1dba4','#edb56a','#e78a52','#df6946','#ac4740','#303f4a','#526a73'].map((c,i)=>`<path fill="${c}" d="M20 ${14+i*21}h160v18H20z"/>`).join('')}
<path fill="#222939" d="M0 151L62 79L75 93L107 50L149 106L158 96L211 151V200H0"/>
<path fill="#fce3b2" d="M45 106L62 79L75 93L107 50L143 100L111 74L119 96L105 83L85 117L96 78L76 100L62 89Z"/></g>
${[24,41,58,135,154,172].map((x,i)=>`<path transform="translate(${x} ${70+i%3*12}) scale(.75 1)" fill="#101822" d="M0 0L-14 34H-8L-20 53H-11L-26 75H26L11 53H20L8 34H14Z"/>`).join('')}
<text x="100" y="179" text-anchor="middle" font-family="Georgia" font-size="20" font-weight="bold" fill="#f2dfba" letter-spacing="2">WILD WEST</text>`,
`<text x="100" y="33" text-anchor="middle" fill="#344f37" font-family="Georgia" font-weight="bold" font-size="26">Botanical</text>
${[[-27,0],[0,-18],[28,4]].map(([r,y],i)=>`<g transform="rotate(${r} 100 162) translate(0 ${y})"><path d="M100 170Q90 113 100 89M98 147Q55 131 69 109Q92 112 98 147M97 133Q133 124 125 105Q99 110 97 133" stroke="#426344" stroke-width="3" fill="#547254"/>${Array.from({length:12},(_,j)=>`<ellipse cx="100" cy="63" rx="6" ry="15" transform="rotate(${30*j} 100 81)" fill="${i===1?'#de783f':'#e9ad35'}" stroke="#b97532"/>`).join('')}<circle cx="100" cy="81" r="11" fill="#563318"/></g>`).join('')}
<text x="100" y="190" font-size="11" letter-spacing="3" text-anchor="middle" fill="#344f37">GARDEN CLUB</text>`,
`<g fill="#cbdaf7"><text x="100" y="41" text-anchor="middle" font-weight="900" font-size="31" font-family="Georgia" letter-spacing="2">COSMIC</text>
<g transform="rotate(-24 100 106)"><circle cx="100" cy="105" r="48" fill="#9baff1"/>
${Array.from({length:12},(_,i)=>`<path stroke="#293450" stroke-width="${i%3+1}" d="M${100-Math.sqrt(2304-(i*7-38)**2)} ${67+i*7}h${2*Math.sqrt(2304-(i*7-38)**2)}"/>`).join('')}
<ellipse cx="100" cy="105" rx="94" ry="13" stroke="#dee7ff" stroke-width="5" fill="none"/></g>
<path d="M36 52l4 17 16 4-16 4-4 17-4-17-16-4 16-4ZM158 120l3 14 14 3-14 3-3 14-3-14-14-3 14-3Z"/>
<text x="100" y="182" font-size="13" text-anchor="middle" letter-spacing="5">EXPLORER</text></g>`,
`<g text-anchor="middle" fill="#fcedc5" font-family="Georgia" font-weight="bold"><text x="100" y="49" font-size="34">PACIFIC</text><circle cx="100" cy="100" r="46" fill="#ed9c55"/><path d="M10 127Q50 135 75 99T146 94Q106 84 110 111T193 122Q121 174 10 127" fill="#204c43" stroke="#fcedc5" stroke-width="5"/><text x="100" y="179" font-size="27">Surf Club</text></g>`
]
function svg(body,box='0 0 200 200'){return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${box}" width="${box.split(' ')[2]}" height="${box.split(' ')[3]}">${body}</svg>`)}
function garment(type,color,art='',back=false){
 const tee=['TEE','WASH'].includes(type),hood=type==='HOOD'
 const half=tee?'M150 42L115 57L70 75Q59 82 19 160L90 197L108 165L101 383Q135 392 200 389':'M150 47L86 75Q67 82 57 133L12 322L22 331L19 353L62 365L71 341L81 332L103 203L94 337L103 355L103 382Q145 389 200 388'
 const mirror=x=>x+'<g transform="translate(400) scale(-1 1)">'+x+'</g>'
 const seam='stroke="#000" stroke-opacity=".21" fill="none" stroke-width="2"'
 return svg(`<defs><linearGradient id="cloth" x2=".95" y2=".35">${[0,14,23,29,35,44,63,69,76,82,89,100].map((v,i)=>`<stop offset="${v}%" stop-color="${[0,1,4,6,9].includes(i)?'white':'black'}" stop-opacity="${[.2,.02,.3,.09,.08,.04,.035,.07,.33,.06,.12,.28][i]}"/>`).join('')}</linearGradient>
 <filter id="blur"><feGaussianBlur stdDeviation="5"/></filter>
 <filter id="fabric"><feTurbulence baseFrequency=".67" numOctaves="3" stitchTiles="stitch"/></filter>
 <clipPath id="cut"><path d="${half}L201 38Z"/><path transform="translate(400) scale(-1 1)" d="${half}L201 38Z"/></clipPath></defs>
 <g clip-path="url(#cut)"><rect width="400" height="400" fill="${color}"/><rect width="400" height="400" fill="url(#cloth)"/>
 ${mirror(`<path ${seam} d="M73 76Q112 113 106 193M0 315L90 339M89 ${tee?375:355}L202 ${tee?380:359}${tee?'M18 149L95 189':''}"/>
 <g filter="url(#blur)" opacity=".34"><path d="M105 156L144 109L113 166L129 286L107 223ZM100 313L164 354L98 333M70 84L74 164L89 109M87 171L38 209L32 223ZM142 81L157 113L99 68Z"/>
 <path fill="white" opacity=".45" d="M130 152L141 303L114 214M158 114L127 222L138 158M128 326L197 356L120 340M87 85L68 153L73 96Z"/></g>`)}
 ${hood&&!back?`<path ${seam} d="M149 245H251Q253 284 279 293V335H121V293Q147 284 149 245Z"/>`:''}
 </g>
 ${!back?`<ellipse cx="200" cy="47" rx="54" ry="36" fill="${color}"/><ellipse cx="200" cy="47" rx="50" ry="32" fill="black" opacity=".54"/><path d="M145 44C148 99 252 99 255 44" stroke="${color}" stroke-width="12" fill="none"/><path d="M145 44C148 99 252 99 255 44" ${seam}/><rect x="185" y="22" width="30" height="15" rx="2" fill="#eee"/><text x="200" y="33" fill="#555" text-anchor="middle" font-size="8">POD</text>`:''}
 ${hood?`<path fill="${color}" stroke="#0004" d="M116 74Q131 -1 200 4Q269 -1 284 74L200 ${back?143:108}Z"/><path fill="url(#cloth)" d="M116 74Q131 -1 200 4Q269 -1 284 74L200 ${back?143:108}Z"/>${back?'':mirror('<path d="M135 56Q159 16 200 16V102Z" fill="#0006"/><path d="M177 87L163 198" stroke="#1119" stroke-width="5"/>')}`:''}
 <rect width="400" height="400" clip-path="url(#cut)" filter="url(#fabric)" opacity=".095"/>
 ${art?`<image xlink:href="${art}" x="120" y="${hood?back?145:111:105}" width="160" height="${hood&&!back?120:164}"/>`:''}`,'0 0 400 400')
}
