import { random, SIZE, TILE, type Tile } from './game/world'

function canvas(width: number, height: number) {
  const image = document.createElement('canvas')
  image.width = width
  image.height = height
  return { image, ctx: image.getContext('2d')! }
}
const land = { grass:'#65714b', forest:'#4e6548', stone:'#72736a', water:'#436576',
  dirt:'#8c8061', ruin:'#90765a', road:'#a19270', farm:'#775740' }

export function paintWorld(tiles: Tile[], seed: number) {
  const { image, ctx } = canvas(SIZE*TILE,SIZE*TILE)
  const mini = canvas(SIZE,SIZE)
  const rng = random(seed)
  for (const tile of tiles) {
    const x = tile.x*TILE, y = tile.y*TILE
    ctx.fillStyle = mini.ctx.fillStyle = land[tile.terrain]
    ctx.fillRect(x,y,TILE,TILE)
    mini.ctx.fillRect(tile.x,tile.y,1,1)
    for (let i=0;i<14;i++) {
      ctx.fillStyle = i%2 ? '#dfcf9a21' : '#18281726'
      ctx.fillRect(x+Math.floor(rng()*28),y+Math.floor(rng()*28),tile.terrain === 'water' ? 7 : 3, i%3+1)
    }
    function rect(color: string, dx: number, dy: number, w: number, h: number) {
      ctx.fillStyle=color
      ctx.fillRect(x+dx,y+dy,w,h)
    }
    const drift = Math.floor(rng()*8)-4
    if (tile.resource === 'wood' && tile.remaining !== 0) {
      rect('#26372e65',5,23,25,7)
      rect('#5e4937',14+drift,17,4,12)
      for (let i=0;i<3;i++) {
        rect('#2d4638',11-3*i+drift,2+6*i,10+6*i,9)
        rect('#607e4e',12-3*i+drift,2+6*i,6+3*i,4)
        rect('#405c43',13-3*i+drift,6+6*i,10+4*i,4)
      }
    }
    if ((tile.resource === 'stone' || tile.resource === 'scrap') && tile.remaining !== 0) {
      rect('#343a36',7,18,20,8)
      rect(tile.resource === 'stone' ? '#a9a594' : '#ad7354',11,10,12,10)
      rect('#d2c7a6',13,10,7,3)
      rect('#636a61',8,16,7,7)
    }
    if (tile.resource === 'food' && tile.remaining !== 0) {
      rect('#3b5138',8,16,15,9)
      rect('#87955d',10,13,9,7)
      rect('#ce846c',12,15,3,3)
      rect('#be6d59',18,20,3,3)
    }
    if (tile.building === '营地物资点') {
      for (const [dx,dy] of [[5,14],[15,12],[12,21]]) {
        rect('#473c2e',dx,dy,10,7)
        rect('#ad8959',dx+1,dy,8,4)
        rect('#735a40',dx+4,dy+1,2,6)
      }
    } else if (tile.terrain === 'farm') {
      for (let offset=5;offset<32;offset+=7) {
        rect('#493726',3,offset,26,3)
        rect('#81894e',5,offset-1,5,2)
        rect('#6c7844',18,offset-1,6,2)
      }
    } else if (tile.building==='篝火') {
      rect('#57524a',7,19,18,8)
      rect('#a15b3d',10,12,12,11)
      rect('#e6ae60',14,9,5,11)
      rect('#edd28f',14,17,5,4)
    } else if (tile.building) {
      rect('#342f2b',0,10,32,21)
      rect('#c3a378',3,13,25,15)
      rect('#343e3c',12,18,7,10)
      const roof = ({'气象观测站':'#74534a','避难所':'#795b4b','仓库':'#79714f','水井':'#627987','医疗站':'#a58b75','工作坊':'#805049','发电机':'#62736c','瞭望塔':'#6c6256','通讯塔':'#8b7867'} as Record<string,string>)[tile.building] ?? '#7b6851'
      rect(roof,0,5,32,12)
      rect('#b38267',3,4,25,4)
      rect('#383e3b',22,1,5,11)
      rect('#c6ac7f',22,1,5,2)
    }
  }
  return { image, mini: mini.image }
}
export function paintResident(color: string, id: number) {
  const { image, ctx } = canvas(32,32)
  drawResident(ctx,color,id,0,0,0,0)
  return image
}

export function residentSheet(color:string,id:number) {
  const {image,ctx}=canvas(128,128)
  for(let direction=0;direction<4;direction++) for(let frame=0;frame<4;frame++) {
    drawResident(ctx,color,id,direction,frame,frame*32,direction*32)
  }
  return image
}

function drawResident(ctx:CanvasRenderingContext2D,color:string,id:number,direction:number,frame:number,ox:number,oy:number) {
  function rect(fill: string, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = fill
    ctx.fillRect(ox+x,oy+y,w,h)
  }
  const hair = ['#b1aca1','#333332','#43382f','#855f4e'][id%4]
  rect('#22282575',6,25,20,4)
  rect('#292d2b',9,13,14,11)
  rect(color,11,13,10,9)
  rect('#d5ab86',11,6,10,8)
  rect(hair,10,4,12,4)
  rect(hair,10,7,3,id%2 ? 8 : 5)
  rect('#796455',13,13,6,2)
  const stride=frame===1?2:frame===3?-2:0
  rect('#3a3b37',11,22+stride,4,5)
  rect('#3a3b37',18,22-stride,4,5)
  if(direction===2) rect(hair,11,7,10,7)
  else if(direction===1) rect('#393230',19,9,2,2)
  else if(direction===3) rect('#393230',11,9,2,2)
  else {rect('#393230',13,9,2,2);rect('#393230',18,9,2,2)}
}
