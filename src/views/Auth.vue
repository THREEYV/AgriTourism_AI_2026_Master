<script setup>
import AccountDocument from '../components/AccountDocument.vue'
import RecoveryFields from '../components/RecoveryFields.vue'
const question=ref(''), answer=ref('')
import { auth, cloudEnabled } from '../stores/auth.js'
import { ref, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { Sprout, Eye, EyeOff } from 'lucide-vue-next'
import { useAppStore } from '../stores/app'
const router=useRouter(),store=useAppStore()
const mode = ref('login'), nickname = ref(''), phone = ref(''), password = ref(''), confirm = ref('')
const show = ref(false), agree = ref(false), remember = ref(false), busy = ref(false), error = ref('')
const code = ref(''), countdown = ref(0), notice = ref('')
let timer
onUnmounted(()=>clearInterval(timer))
async function sendCode() {
  if (busy.value || countdown.value) return
  error.value = notice.value = ''
  if (!/^1[3-9][0-9]{9}$/.test(phone.value.trim())) {
    error.value = '请输入正确的 11 位中国大陆手机号'
    return
  }
  busy.value = true
  try {
    const result = await auth.authenticate('sms',{phone:phone.value.trim(),purpose:mode.value})
    if (!result.sent) { error.value = result.error || '短信发送失败'; return }
    notice.value = mode.value==='reset' ? '若该手机号已注册，请查收验证码，5 分钟内有效。' : '若该手机号尚未注册，请查收验证码，5 分钟内有效。'
    countdown.value = 60
    timer = setInterval(()=>{ if (--countdown.value<=0) clearInterval(timer) },1000)
  } catch { error.value = '短信服务暂不可用' }
  finally { busy.value=false }
}
function switchMode(next) {
  question.value = answer.value = ''
  code.value = notice.value = ''
  mode.value = next
  password.value = confirm.value = error.value = ''
  show.value = agree.value = false
}
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (mode.value === 'reset') {
      const reply = await auth.authenticate('reset', {
        phone:phone.value.trim(), password:password.value, confirm:confirm.value, ...(cloudEnabled ? {code:code.value} : {question:question.value,answer:answer.value})
      })
      if (!reply.reset) { error.value=reply.error || '重置失败'; return }
      switchMode('login')
      notice.value='密码已重置，请使用新密码登录。'
      return
    }
    const message = await store.authenticate(mode.value, {
      ...(cloudEnabled ? {code:code.value} : {question:question.value,answer:answer.value}),
      nickname:nickname.value, phone:phone.value.trim(), password:password.value,
      confirm:confirm.value, agree:agree.value, remember:remember.value
    })
    if (message) { error.value = message; return }
    password.value = confirm.value = ''
    const next = router.currentRoute.value.query.next
    await router.replace(typeof next === 'string' && /^\/(profile|settings|models)([/?#]|$)/.test(next) ? next : '/')
  } catch {
    error.value = '无法完成操作，请检查本地存储权限后重试'
  } finally { busy.value = false }
}
</script>
<template><div class="auth-page"><div class="auth-side"><div class="brand brand-white"><div class="brand-mark"><Sprout/></div><div><b>乡韵智创</b><small>XiangYun AI</small></div></div><div class="auth-message"><span class="kicker">SMART RURAL FUTURE</span><h1>AI赋能乡村产业<br>智创农文旅新未来</h1><p>用人工智能连接产业、文化与创意。</p></div><div class="auth-decoration">GROW · CONNECT · CREATE</div></div><div class="auth-main">
  <form class="auth-box" @submit.prevent="submit">
    <span class="kicker">XIANGYUN AI</span>
    <h2>{{ mode === 'login' ? '欢迎回来' : mode === 'reset' ? '找回密码' : cloudEnabled ? '创建云账号' : '创建本机账号' }}</h2>
    <p class="muted">{{ cloudEnabled ? '云账号同步昵称和登录信息，作品仅保存在当前设备。' : '账号和作品保存在本机。忘记密码时，请使用注册时设置的密保问题。' }}</p>
    <div class="auth-switch">
      <button v-for="m in ['login','register']" :key="m" type="button" :disabled="busy"
        :class="{active:mode===m}" @click="switchMode(m)">{{ m==='login'?'登录':'注册' }}</button>
    </div>
    <label v-if="mode==='register'">昵称<input v-model="nickname" maxlength="24" autocomplete="nickname" required></label>
    <label>手机号<input v-model="phone" type="tel" autocomplete="username" maxlength="11" placeholder="中国大陆 11 位手机号" required></label>
    <label v-if="cloudEnabled && mode!=='login'">短信验证码
      <div class="sms"><input v-model="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
        <button class="text-btn" type="button" :disabled="busy || countdown>0" @click="sendCode">{{ countdown ? countdown+' 秒后重发' : '获取验证码' }}</button>
      </div>
    </label>
    <RecoveryFields v-if="!cloudEnabled && mode!=='login'" v-model:question="question" v-model:answer="answer" :reset="mode==='reset'"/>
    <label>{{mode==='reset'?'新密码':'密码'}}
      <div class="password-wrap">
        <input v-model="password" :type="show?'text':'password'" :autocomplete="mode==='login'?'current-password':'new-password'"
          maxlength="128" placeholder="至少 10 位，包含字母和数字" required>
        <button type="button" :aria-label="show?'隐藏密码':'显示密码'" @click="show=!show"><component :is="show?EyeOff:Eye" :size="18"/></button>
      </div>
    </label>
    <template v-if="mode!=='login'">
      <label>确认密码<input v-model="confirm" :type="show?'text':'password'" autocomplete="new-password" maxlength="128" required></label>
    </template>
    <template v-if="mode==='register'">
      <details><summary>用户协议</summary><AccountDocument/></details>
      <details><summary>隐私政策</summary><AccountDocument privacy/></details>
      <label class="agree"><input v-model="agree" type="checkbox" required>我已阅读并同意用户协议与隐私政策</label>
    </template>
    <button v-if="mode==='login'" type="button" :disabled="busy" class="text-btn" @click="switchMode('reset')">忘记密码？</button>
    <p v-if="notice" role="status">{{notice}}</p>
    <label v-if="mode!=='reset'" class="agree"><input v-model="remember" type="checkbox">在此设备保持登录 7 天</label>
    <p v-if="error" role="alert">{{ error }}</p>
    <button class="btn btn-primary wide" :disabled="busy">{{ busy?'正在验证…':mode==='login'?'登录':mode==='reset'?'重置密码':'注册并登录' }}</button>
    <button type="button" class="text-btn back" :disabled="busy" @click="router.replace('/')">返回首页</button>
  </form>
</div></div></template>
<style scoped>
.sms {display:flex;gap:12px;align-items:center}
.sms input {flex:1;min-width:0}
.sms button {white-space:nowrap}
[role=status] {color:#22623d}
.agree input { width: auto; height: auto; }
details { color: #42614e; font-size: 13px; line-height: 1.7; }
summary { cursor: pointer; }
.auth-box [role=alert] { color: #a63020; font-size: 14px; margin: 0 0 12px; }
.back { display: block; margin: 16px auto 0; }
</style>
