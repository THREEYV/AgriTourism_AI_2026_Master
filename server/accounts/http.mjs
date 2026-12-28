import {createServer} from 'node:http'

export function accountServer(service, origins, trustProxy=false) {
  return createServer({requestTimeout:15000}, async (req,res)=>{
    const origin = req.headers.origin
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json; charset=utf-8')
    function finish(status,body) {
      res.writeHead(status)
      res.end(JSON.stringify(body))
    }
    if (origin && !origins.includes(origin)) return finish(403,{error:'站点未授权'})
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin',origin)
      res.setHeader('Vary','Origin')
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization')
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
    }
    if (req.method==='OPTIONS') return finish(204,{})
    if (req.method==='GET' && req.url==='/health') return finish(200,{ok:true})
    if (req.method!=='POST'||!/^\/(sms|login|register|reset|profile|session|logout)$/.test(req.url)) return finish(404,{error:'无效请求'})
    if (!/^application\/json\b/i.test(req.headers['content-type']||'')) return finish(415,{error:'仅接受 JSON'})
    try {
      const chunks=[]
      let size=0
      for await (const chunk of req) {
        if ((size+=chunk.length)>8192) return finish(413,{error:'请求过大'})
        chunks.push(chunk)
      }
      const input=JSON.parse(Buffer.concat(chunks).toString())
      if (!input || typeof input!=='object') return finish(400,{error:'参数错误'})
      const ip=(trustProxy && req.headers['x-real-ip']) || req.socket.remoteAddress
      const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
      const result=await service.handle(req.url.slice(1),input,ip,token)
      finish(result.expired?401:result.error?400:200,result)
    } catch (e) {
      finish(500,{error:'账号服务暂不可用'})
    }
  })
}
