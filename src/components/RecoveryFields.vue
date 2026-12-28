<script setup>
import {questions} from '../../electron/auth.mjs'
const question = defineModel('question',{type:String,required:true})
const answer = defineModel('answer',{type:String,required:true})
defineProps({reset:Boolean})
</script>
<template>
  <label>密保问题
    <select v-model="question" required>
      <option value="" disabled>{{reset?'请选择注册时设置的问题':'请选择一个问题'}}</option>
      <option v-for="item in questions" :key="item">{{item}}</option>
    </select>
  </label>
  <label>密保答案
    <input v-model="answer" type="password" autocomplete="off" maxlength="128" required :placeholder="reset?'请输入原密保答案':'至少 3 个字符，请使用不易猜到的答案'">
  </label>
</template>
