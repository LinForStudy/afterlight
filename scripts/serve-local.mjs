import { createServer } from 'node:http'
import { createReadStream, existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('../dist/',import.meta.url))
const port=Number(process.argv[2]??4180)
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.png':'image/png','.ico':'image/x-icon'}
if (!existsSync(resolve(root,'index.html'))) {
  console.error('缺少 dist/index.html，请先运行 npm run build。')
  process.exit(1)
}
if (!Number.isInteger(port) || port<1024 || port>65535) {
  console.error('端口应为 1024 至 65535。')
  process.exit(1)
}
createServer(async(request,response)=>{
  if (request.method!=='GET' && request.method!=='HEAD') {
    response.writeHead(405,{Allow:'GET, HEAD'}).end()
    return
  }
  try {
    const pathname=decodeURIComponent(new URL(request.url,'http://127.0.0.1').pathname)
    const target=resolve(root,pathname==='/'?'index.html':'.'+pathname)
    const child=relative(root,target)
    if (isAbsolute(child) || child==='..' || /^\.\.[\\/]/.test(child)) {
      response.writeHead(404).end()
      return
    }
    const file=await stat(target)
    if (!file.isFile()) { response.writeHead(404).end(); return }
    response.writeHead(200,{'Content-Type':types[extname(target)]??'application/octet-stream',
      'Content-Length':file.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})
    if (request.method==='HEAD') { response.end(); return }
    const body=createReadStream(target)
    body.on('error',error=>response.destroy(error))
    body.pipe(response)
  } catch {
    response.writeHead(404).end()
  }
}).on('error',error=>{console.error(error.message); process.exitCode=1})
  .listen(port,'127.0.0.1',()=>console.log('余烬边境 · http://127.0.0.1:'+port+'/'))
