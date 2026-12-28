import sdk from 'tencentcloud-sdk-nodejs-sms'
import {mkdirSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {createService} from './service.mjs'
import {accountServer} from './http.mjs'

const env=process.env
for(const key of ['TENCENT_SECRET_ID','TENCENT_SECRET_KEY','SMS_APP_ID','SMS_SIGN','SMS_REGISTER_TEMPLATE','SMS_RESET_TEMPLATE','OTP_SECRET']) {
  if(!env[key]?.trim()) throw Error('缺少服务端配置 '+key)
}
const client=new sdk.sms.v20210111.Client({
  credential:{secretId:env.TENCENT_SECRET_ID,secretKey:env.TENCENT_SECRET_KEY},
  region:env.SMS_REGION || 'ap-guangzhou',
  profile:{httpProfile:{reqTimeout:10}}
})
async function send(phone,purpose,code) {
  const result=await client.SendSms({
    PhoneNumberSet:['+86'+phone],SmsSdkAppId:env.SMS_APP_ID,SignName:env.SMS_SIGN,
    TemplateId:purpose==='reset'?env.SMS_RESET_TEMPLATE:env.SMS_REGISTER_TEMPLATE,
    TemplateParamSet:[code]
  })
  if(result.SendStatusSet?.[0]?.Code!=='Ok') throw Error('SMS rejected')
}
const file=resolve(env.ACCOUNTS_DB || 'server/accounts/data/accounts.db')
mkdirSync(dirname(file),{recursive:true,mode:0o700})
const service=createService({file,send,secret:env.OTP_SECRET})
const server=accountServer(service,(env.WEB_ORIGINS||'').split(',').map(x=>x.trim()),env.TRUST_PROXY==='1')
server.listen(Number(env.PORT||8790),'127.0.0.1',()=>console.log('账号服务已启动',server.address().port))
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(()=>{service.close();process.exit(0)}))
