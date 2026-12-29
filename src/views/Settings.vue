<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute,useRouter } from 'vue-router'
import { UserRound,ShieldCheck,Bell,Lock,FileText,Info,Trash2,ChevronRight,Camera,CheckCheck,BrainCircuit,PenLine,MessageCircle,ArrowUpRight } from 'lucide-vue-next'
import { auth } from '../stores/auth.js'
import { useAppStore } from '../stores/app'
import { toast } from '../utils/toast'
import RecoveryFields from '../components/RecoveryFields.vue'
import AccountDocument from '../components/AccountDocument.vue'
import {version} from '../../package.json'

const store=useAppStore(), route=useRoute(), router=useRouter()
const tabs=[
  ['profile','个人资料',UserRound,'设置头像、昵称和常住地区。'],
  ['security','账号安全',ShieldCheck,'使用当前密码验证身份，设置或更换本机密保。'],
  ['messages','消息通知',Bell,'选择想收到的消息，并查看最近的账号动态。'],
  ['privacy','隐私设置',Lock,'控制个人信息的展示方式和模型访问权限。'],
  ['policy','隐私政策',FileText,'了解本机数据的保存方式和使用范围。'],
  ['terms','用户协议',FileText,'使用乡韵智创前，请阅读以下内容。'],
  ['feedback','意见反馈',MessageCircle,'整理使用中遇到的问题或想法。'],
  ['about','关于我们',Info,'关于乡韵智创和当前版本。'],
  ['clear','数据管理',Trash2,'管理当前账号在这台设备上的记录。']
]
const tab=computed(()=>tabs.find(t=>t[0]===route.query.section)||tabs[0])
const page=computed(()=>tab.value[0])
const go=section=>router.push({path:'/settings',query:{section}})
const channels=[
  ['work','创作完成','分析报告和视频作品保存后通知你。',PenLine],
  ['security','账号安全','记录本机登录与密保变更。',ShieldCheck],
  ['model','模型服务','记录自定义 API 配置的保存和修改。',BrainCircuit]
]
const privacy=[
  ['maskPhone','隐藏手机号中间四位','在个人中心和资料页使用脱敏号码。'],
  ['showDetails','显示消息详情','关闭后仅展示消息类型和时间。'],
  ['allowModels','允许调用外部模型','关闭后使用本地模板，并停用获取模型和连接测试。']
]
const prefs=computed(()=>store.preferences)
const draft=ref({}), password=ref(''), question=ref(''), answer=ref(''), error=ref(''), busy=ref(false)
const confirmAction=ref(''), file=ref(), feedback=ref('')
const mark=()=>store.setNotices(store.notices.map(n=>({...n,read:true})))
const stamp=time=>new Date(time).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})
function reset(){
  draft.value={nickname:store.displayName,region:prefs.value.region,avatar:prefs.value.avatar}
  password.value=question.value=answer.value=error.value=confirmAction.value=''
}
watch(page,reset,{immediate:true})
function toggle(key){
  store.updatePreferences({[key]:!prefs.value[key]})
}
async function avatarChange(event){
  const selected=event.target.files[0]
  event.target.value=''
  if(!selected)return
  const target=draft.value
  error.value=''
  if(!['image/png','image/jpeg','image/webp'].includes(selected.type)||selected.size>5*1024*1024){
    error.value='请选择 5 MB 以内的 JPG、PNG 或 WebP 图片。'
    return
  }
  busy.value=true
  try{
    const img=await createImageBitmap(selected)
    try {
      const size=Math.min(img.width,img.height)
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=256
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,(img.width-size)/2,(img.height-size)/2,size,size,0,0,256,256)
      target.avatar=canvas.toDataURL('image/webp',0.88)
    } finally {img.close()}
  }catch{error.value='图片无法读取，请更换文件。'}
  finally{busy.value=false}
}
function saveProfile(){
  if(!draft.value.nickname.trim()){error.value='请填写昵称';return}
  try{
    store.updatePreferences({...draft.value,nickname:draft.value.nickname.trim(),region:draft.value.region.trim()})
    reset()
    toast('个人资料已保存')
  }catch{error.value='保存失败，请检查本地存储空间。'}
}
async function saveSecurity(){
  if(busy.value)return
  busy.value=true
  error.value=''
  const id=store.user.id
  try{
    const result=await auth.authenticate('security',{phone:store.user.phone,password:password.value,question:question.value,answer:answer.value})
    if(store.user?.id!==id)return
    if(!result.updated){error.value=result.error||'保存失败';return}
    store.user.hasRecovery=true
    store.notify('security','本机密保已更新','下次找回密码时请使用新的密保答案。')
    reset()
    toast('本机密保已更新')
  }catch{error.value='密保保存失败，请重试。'}
  finally{busy.value=false}
}
function clear(){
  if(confirmAction.value==='messages')store.setNotices([])
  else if(confirmAction.value==='clear')store.clearLocalData()
  confirmAction.value=''
  toast('已清理')
}
async function copyFeedback(){
  try{await navigator.clipboard.writeText('乡韵智创 v'+version+'\n'+feedback.value.trim());toast('反馈内容已复制')}
  catch{error.value='复制失败，请手动选择文字复制。'}
}
</script>
<template>
  <div class="settings">
    <div class="page-heading"><div><span class="kicker">PREFERENCES</span><h1>设置</h1></div>
      <button class="btn btn-secondary" @click="router.push('/models')"><BrainCircuit :size="16"/>模型服务中心<ArrowUpRight :size="15"/></button>
    </div>
    <div class="settings-layout">
      <nav aria-label="设置分类" class="panel side">
        <button v-for="[key,name,icon] in tabs" :key="key" :data-page="key" :aria-current="page===key?'page':undefined" @click="go(key)">
          <component :is="icon" :size="17"/>{{name}}
          <b v-if="key==='messages' && store.unread">{{store.unread}}</b>
        </button>
      </nav>
      <section class="panel content">
        <header><span class="symbol"><component :is="tab[2]" :size="22"/></span><div><h2>{{page==='security'?'设置本机密保':tab[1]}}</h2><p>{{tab[3]}}</p></div></header>
        <form v-if="page==='profile'" @submit.prevent="saveProfile">
          <div class="picture">
            <div class="portrait"><img v-if="draft.avatar" :src="draft.avatar" alt="头像预览"><span v-else>{{draft.nickname.slice(0,1)}}</span></div>
            <div><input hidden ref="file" type="file" accept="image/jpeg,image/png,image/webp" @change="avatarChange">
              <button class="btn btn-secondary" type="button" @click="file.click()" :disabled="busy"><Camera :size="16"/>更换头像</button>
              <button type="button" v-if="draft.avatar" class="text-btn" @click="draft.avatar=''">移除</button>
              <p>JPG、PNG 或 WebP，最大 5 MB，自动居中裁切</p>
            </div>
          </div>
          <label>昵称<input v-model="draft.nickname" maxlength="24" required autocomplete="nickname"></label>
          <label>所在地区<input v-model="draft.region" maxlength="60" placeholder="例如：山东省 青岛市 崂山区" autocomplete="address-level2"></label>
          <p>登录手机号　{{store.phoneLabel}}</p>
          <footer><button class="btn btn-primary" :disabled="busy">保存资料</button><button type="button" class="btn btn-secondary" @click="reset">取消</button></footer>
        </form>
        <form v-else-if="page==='security'" @submit.prevent="saveSecurity">

          <label>当前密码<input type="password" v-model="password" placeholder="请输入登录密码" autocomplete="current-password" required></label>
          <RecoveryFields v-model:question="question" v-model:answer="answer"/>
          <p class="hint">请记住所选问题和答案。忘记密码时，可在登录页验证密保并重设密码。</p>
          <footer><button class="btn btn-primary" :disabled="busy">{{busy?'验证中…':'保存密保'}}</button><button type="button" class="btn btn-secondary" @click="reset">取消</button></footer>
        </form>
        <template v-else-if="page==='messages'||page==='privacy'">
          <button v-for="[key,name,desc] in page==='messages'?channels:privacy" :key="key" class="option" role="switch" :aria-checked="prefs[key]" :data-switch="key" @click="toggle(key)">
            <span><strong>{{name}}</strong><small>{{desc}}</small></span><i></i>
          </button>
          <template v-if="page==='messages'">
            <div class="inbox"><h3>最近消息 <small>{{store.unread}} 条未读</small></h3>
              <button class="text-btn" :disabled="!store.unread" @click="mark"><CheckCheck :size="15"/>全部已读</button>
              <button v-if="store.notices.length" class="text-btn" @click="confirmAction='messages'">清空</button>
            </div>
            <p v-if="!store.notices.length" class="hint">暂无新消息。登录、创作和配置变更后，会在这里留下记录。</p>
            <button class="message" v-for="(item,i) in store.notices" :key="i" :class="{unread:!item.read}" @click="store.setNotices(store.notices.map((n,j)=>j===i?{...n,read:true}:n))">
              <component :is="channels.find(c=>c[0]===item.category)?.[3]" :size="17"/>
              <span><strong>{{item.title}}</strong><small v-if="prefs.showDetails">{{item.detail}}</small></span>
              <time>{{stamp(item.time)}}</time>
            </button>
          </template>
          <button v-else class="option policy" @click="go('policy')">查看隐私政策<ChevronRight :size="16"/></button>
        </template>
        <AccountDocument v-else-if="page==='terms'||page==='policy'" :privacy="page==='policy'"/>
        <div v-else-if="page==='about'" class="about">
          <img src="/xiangyun.png" alt="乡韵智创"><h2>乡韵智创</h2><p>面向乡旅营销传播的AI分析创作一体化平台</p>
          <span class="pill">版本 {{version}}</span>
          <p class="hint">为农产品经营者、乡村旅游团队和内容创作者提供产业分析、文旅策划与短视频制作工具。从梳理本地特色到撰写分镜，帮助你把家乡的故事讲给更多人听。</p>
          <button class="text-btn" @click="go('terms')">用户协议</button><button class="text-btn" @click="go('policy')">隐私政策</button>
        </div>
        <div v-else-if="page==='feedback'">
          <label>反馈内容<textarea v-model="feedback" rows="6" maxlength="1000" placeholder="请描述操作步骤、遇到的问题或改进建议，避免填写密码和 API Key。"></textarea></label>
          <p>仅复制文字和版本号，不会自动上传。</p>
          <footer><button class="btn btn-primary" :disabled="!feedback.trim()" @click="copyFeedback">复制反馈</button></footer>
        </div>
        <div v-else-if="page==='clear'">
          <p class="hint">当前账号有 {{store.reports.length}} 份报告、{{store.videos.length}} 条视频记录、{{store.favorites.length}} 项收藏和 {{store.apiConfigs.length + store.videoApiConfigs.length + store.ttsApiConfigs.length}} 条模型配置。清理时也会移除消息记录，保留个人资料和偏好设置。</p>
          <button class="btn danger" @click="confirmAction='clear'">清理本机创作数据</button>
        </div>
        <div v-if="confirmAction===page" class="hint" role="alert">
          <p>确认清空{{page==='messages'?'消息记录':'本机创作数据与模型配置'}}？此操作无法撤销。</p>
          <button class="btn danger" @click="clear">确认清空</button><button class="text-btn" @click="confirmAction=''">取消</button>
        </div>
        <p v-if="error" class="error" role="alert">{{error}}</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.settings{max-width:1000px;margin:auto}
.settings-layout{display:grid;grid-template-columns:212px minmax(0,1fr);align-items:start;gap:24px}
.side{padding:10px;display:grid;gap:3px}
.side button,.option,.message{display:flex;align-items:center;gap:12px;background:none;color:#516458;border:0;text-align:left;font-size:14px}
.side button{padding:14px;border-radius:10px;white-space:nowrap}
.side button:hover,.option:hover,.message:hover{background:#f6f9f6}
.side button[aria-current]{background:#e7f3e9;color:#216643;font-weight:700}
.side b{margin-left:auto;font-size:11px;background:#246b4a;color:white;min-width:19px;padding:3px 6px;border-radius:12px;text-align:center}
.content{min-width:0;padding:28px 34px}
header,.picture,footer,.inbox{display:flex;align-items:center;gap:14px}
header{padding-bottom:22px;border-bottom:1px solid var(--line);margin-bottom:22px}
.symbol,.portrait{display:grid;place-items:center;flex:none;color:var(--green);background:#eaf4eb}
.symbol{width:45px;height:45px;border-radius:14px}
.portrait,.portrait img{width:76px;height:76px;border-radius:50%;font-size:27px;font-weight:700}
h2,h3{margin:0;color:#213e2e}
h2{font-size:20px}
h3{font-size:15px}
p,small,time{font-size:12px;line-height:1.7;color:#708176;margin:4px 0 0}
form{max-width:560px}
.content :deep(label){display:flex;flex-direction:column;gap:9px;font-size:13px;font-weight:600;color:#375342;margin:18px 0}
.content :deep(input:not([type=file])),.content :deep(select),textarea{box-sizing:border-box;width:100%;min-width:0;min-height:45px;margin:0;padding:11px 14px;border:1px solid #dce5dd;border-radius:10px;background:#fafcfb;font:inherit;font-weight:400;font-size:14px;color:#253e2c;outline:none}
.content :deep(input:focus),.content :deep(select:focus),textarea:focus{border-color:#62977b;box-shadow:0 0 0 3px #e5f2ea;background:white}
footer{margin-top:24px;padding-top:20px;border-top:1px solid var(--line);gap:10px}
.btn{min-height:40px;font-size:13px}
.hint{margin:16px 0;padding:14px 16px;border-radius:10px;background:#f1f6f1;color:#526c59;line-height:1.8}
.option,.message{width:100%;padding:16px 6px;border-bottom:1px solid var(--line)}
.option span,.message span{flex:1;min-width:0;overflow-wrap:anywhere}
strong{color:#314b39;font-size:14px}
small{display:block;font-weight:400}
.option i{background:#c8d2ca;border-radius:20px;padding:3px;width:41px;height:24px;flex:none;transition:background .15s}
.option i:before{content:'';display:block;width:18px;height:18px;border-radius:50%;background:white;transition:transform .15s}
.option[aria-checked=true] i{background:var(--green)}
.option[aria-checked=true] i:before{transform:translateX(17px)}
.policy{color:var(--green);justify-content:space-between}
.inbox{margin-top:28px;gap:6px;flex-wrap:wrap}
.inbox h3{margin-right:auto}
.inbox small{display:inline;margin-left:6px}
.message time{font-size:11px}
.message.unread:before{content:'';background:#298455;border-radius:50%;width:7px;height:7px}
.message:not(.unread) strong{font-weight:400}
.about{text-align:center;padding:8px 0}
.about img{width:82px;margin-bottom:12px}
.about .pill{margin-top:14px}
.about .hint{text-align:left;font-size:14px}
.error{color:#a0372b;margin-top:14px}
.danger{background:#fceeea;color:#a63727;margin:12px 0 0}
button:disabled{opacity:.5;cursor:default}
@media(min-width:761px) and (max-height:900px){
  .settings{margin-top:-14px}
  .settings .page-heading{margin:0 0 14px}
  .settings .page-heading h1{font-size:25px;margin:0}
  .kicker{display:none}
  .content{padding:20px 28px}
  header{margin-bottom:14px;padding-bottom:14px}
  .content :deep(label){margin:12px 0;gap:6px}
  .hint{padding:10px 12px;margin:10px 0}
  footer{margin-top:14px;padding-top:14px}
  .side button{padding:12px}
}
@media(max-width:760px){
.settings-layout{display:block}
.side{display:flex;overflow-x:auto;gap:4px;margin-bottom:14px;padding:6px}
.side button{padding:10px;font-size:13px;gap:6px}
.content{padding:20px 16px}
.picture{gap:10px}
.settings .page-heading .btn{font-size:11px;padding:9px}
}
</style>
