import { createAuth } from '../../electron/auth.mjs'

import { cloudAuth } from '../../electron/cloud.mjs'

import features from '../../electron/features.json' with {type:'json'}
const endpoint = features.cloudAccounts && import.meta.env?.VITE_XY_AUTH_URL
export const cloudEnabled = globalThis.desktopStorage ? globalThis.desktopStorage.cloud() : !!endpoint
export const sessionKey = cloudEnabled ? 'xy.cloud.session' : 'xy.local.session'
const key = phone => 'xy.local.account.' + phone
const webRepo = {
  find: phone => JSON.parse(localStorage.getItem(key(phone)) ?? null),
  insert: account => localStorage.setItem(key(account.phone), JSON.stringify(account)),
  saveRecovery(phone,recovery) {
    this.insert({...this.find(phone),recovery})
  },
  resetPassword(phone,salt,hash,recovery) {
    this.insert({...this.find(phone),salt,hash,recovery,failures:0,until:0})
  },
  attempt(phone, failures, until) {
    this.insert({...this.find(phone), failures, until})
  },
  restore() {
    try { return JSON.parse(sessionStorage.getItem(sessionKey) || localStorage.getItem(sessionKey)) }
    catch { return null }
  },
  remember(session, persist) {
    localStorage.removeItem(sessionKey)
    globalThis.sessionStorage?.removeItem(sessionKey)
    if (session) (persist ? localStorage : sessionStorage).setItem(sessionKey, JSON.stringify(session))
  }
}
const web = globalThis.desktopStorage || endpoint ? null : createAuth(webRepo)
export const auth = globalThis.desktopStorage || (endpoint ? cloudAuth(endpoint,webRepo) : {
  current: () => web.current(),
  logout: () => web.logout(),
  authenticate(mode, input) {
    if (!globalThis.crypto?.subtle) return {error:'请使用 HTTPS 或 localhost 访问登录页面'}
    const run = () => web.authenticate(mode,input)
    return globalThis.navigator?.locks ? navigator.locks.request('xy.account',run) : run()
  }
})
