import { generateDueRepeatsV2 } from './repeat-v2.js';
import { addTasksV2 } from './daily-mutations-v2.js';
import { encodeDailyV2 } from './daily-document-v2.js';

export function tokyoMorningDate(now = new Date()) {
  if (!Number.isFinite(now.valueOf())) throw new TypeError('Invalid current time');
  const tokyo = new Date(now.valueOf() + 9 * 60 * 60 * 1000);
  return tokyo.getUTCHours() >= 4 ? tokyo.toISOString().slice(0, 10) : null;
}

async function stableID(value) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  hash[6] = (hash[6] & 15) | 80;
  hash[8] = (hash[8] & 63) | 128;
  const hex = Array.from(hash.slice(0,16), x => x.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}

const key = (title, time) => JSON.stringify([String(title||'').trim().normalize('NFKC'), time || '']);
const marker = 'morningPreparationV1';

export function morningPreparedV2(daily, dateKey) {
  return daily?.extensions?.[marker]?.dateKey === dateKey;
}

export async function prepareMorningV2({ daily, dateKey, masters, repeats, appointments, sections }) {
  if (morningPreparedV2(daily,dateKey)) return { daily, added:0, alreadyPrepared:true };
  if (!Array.isArray(appointments) || !Array.isArray(sections)) throw new Error('手帳・時間帯の読み込みが必要です。');
  const original = daily || {schemaVersion:2,operationalDate:dateKey,tasks:[]};
  if (original.operationalDate !== dateKey) throw new Error('日付が一致しません。');
  const active = sections.filter(x=>x.enabled);
  const sectionFor = item => active.find(s=>s.name===item.section)?.sectionID
    || active.find(s=>s.name==='未分類')?.sectionID
    || active.find(s=>s.startHour<=Number(item.planned_at?.slice(0,2))&&s.endHour>Number(item.planned_at?.slice(0,2)))?.sectionID;
  const existingIDs = new Set(original.tasks.map(t=>t.taskID));
  const existingKeys = new Set(original.tasks.map(t=>key(t.title,t.plannedTime)));
  const repeatIDs = new Set(original.tasks.map(t=>t.repeatID).filter(Boolean));
  const candidates = generateDueRepeatsV2({dateKey,masters,repeats,existingTasks:original.tasks});
  const additions=[];
  for (const item of candidates) {
    item.taskID=await stableID('repeat-instance\0'+dateKey+'\0'+item.repeatID);
    if (existingIDs.has(item.taskID)||existingKeys.has(key(item.title,item.plannedTime))||repeatIDs.has(item.repeatID)) continue;
    additions.push(item); existingIDs.add(item.taskID); existingKeys.add(key(item.title,item.plannedTime)); repeatIDs.add(item.repeatID);
  }
  let repeatCount=additions.length;
  for (const item of appointments) {
    const identity=key(item.title,item.planned_at);
    if (existingKeys.has(identity)||item.completed) continue;
    const sectionID=sectionFor(item);
    if (!sectionID) throw new Error('手帳予定の時間帯を特定できません。');
    const taskID=await stableID('techo-instance\0'+dateKey+'\0'+identity);
    if (existingIDs.has(taskID)) continue;
    additions.push({taskID,title:item.title,sectionID,estimateMinutes:item.estimate||0,...(item.planned_at?{plannedTime:item.planned_at}:{})});
    existingKeys.add(identity);existingIDs.add(taskID);
  }
  // Append new tasks, keeping his existing task order and execution status.
  const next=addTasksV2(original,additions);
  // Freshly prepared days with scheduled tasks follow the planned clock order.
  if(next.tasks.every(t=>t.status==='todo'&&t.plannedTime)){
    next.tasks.sort((a,b)=>a.plannedTime.localeCompare(b.plannedTime)||a.orderKey.localeCompare(b.orderKey));
    next.tasks.forEach((task,index)=>{task.orderKey=String(index).padStart(8,'0')+'~'+task.taskID});
  }
  next.extensions={...next.extensions,[marker]:{dateKey}};
  encodeDailyV2(next);
  return {daily:next,added:additions.length,repeatCount,appointmentCount:additions.length-repeatCount,alreadyPrepared:false};
}
