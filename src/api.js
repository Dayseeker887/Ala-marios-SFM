import {config} from './config.js';
import {demoRegister} from './sales.js';
export const configured=Boolean(config.url && config.key);
export const clientDemo=config.clientDemo===true&&!configured;
let token='';
export function forgetSession(){token=''}
export function hasAdminSession(){return !!token}
async function call(path, options={}, admin=false) {
  if(!configured) throw Error('La conexión con el restaurante está pendiente de configuración.');
  if(admin && !token) throw Error('Inicia sesión para continuar.');
  const headers={apikey:config.key,...options.headers};
  if(admin)headers.Authorization='Bearer '+token;
  if(options.body && typeof options.body==='string')headers['Content-Type']='application/json';
  const res=await fetch(config.url+path,{...options,headers,cache:'no-store',signal:AbortSignal.timeout(20000)});
  const raw=await res.text();let data;
  try{data=raw?JSON.parse(raw):null}catch{data=null}
  if(!res.ok){
    if(admin && res.status===401){forgetSession();window.dispatchEvent(new Event('sessionexpired'))}
    throw Object.assign(Error(data?.message || data?.msg || data?.error_description || 'El servidor rechazó la solicitud ('+res.status+').'),{status:res.status});
  }
  return data;
}
export async function login(email,password){
  const session=await call('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});
  token=session.access_token;
  try {if(await call('/rest/v1/rpc/is_admin',{method:'POST',body:'{}'},true)!==true) throw Error('La cuenta no tiene acceso administrativo.')}
  catch(e){await logout();throw e}
}
export async function logout(){try{if(token)await call('/auth/v1/logout',{method:'POST'},true)}finally{forgetSession()}}
async function previewCall(action,body,requiresSession=false){
 const res=await fetch('./_owner/'+action,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(20000)});
 const result=await res.json().catch(()=>null);
 if(!res.ok){if(requiresSession&&res.status===401)window.dispatchEvent(new Event('sessionexpired'));throw Object.assign(Error(result?.message||'Acceso de prueba no disponible.'),{status:res.status})}
 return result;
}
const demoAuthorized=()=>sessionStorage.getItem('ala.client.demo.login')==='true';
let clientRegister;
async function browserRegister(){
 if(!demoAuthorized())throw Object.assign(Error('Inicia sesión de demostración.'),{status:401});
 if(!clientRegister){const catalog=await (await fetch('./src/menu.json')).json();clientRegister=demoRegister(localStorage,catalog.products)}
 return clientRegister;
}
export const previewSession=async()=>clientDemo?{enabled:true,authorized:demoAuthorized()}:previewCall('session');
export const previewLogin=async(email,password)=>{
 if(!clientDemo)return previewCall('login',{email,password});
 if(email.trim().toLowerCase()!=='admin'||password!=='admin')throw Object.assign(Error('Usuario o contraseña incorrectos.'),{status:401});
 sessionStorage.setItem('ala.client.demo.login','true');return {authorized:true};
};
export const previewLogout=async()=>{
 if(!clientDemo)return previewCall('logout',{});
 sessionStorage.removeItem('ala.client.demo.login');return {authorized:false};
};
export const previewCashReport=day=>previewCall('report',{day},true);
export const previewCashOperation=(id,operation,payload)=>previewCall('operate',{id,operation,payload},true);
export const billingReport=async(day,sessionId=null)=>clientDemo?(await browserRegister()).report(day,sessionId):previewCall('billing-report',{day,sessionId},true);
export const billingOperate=async(operation,payload,id)=>{
 if(!clientDemo)return previewCall('billing-operate',{operation,payload},true);
 const register=await browserRegister();
 try{return register.operate(operation,payload,id)}catch(error){throw Object.assign(error,{status:400})}
};
const rest='/rest/v1/';
export async function catalog(){
  const [categories,products,settings,zones]=await Promise.all([
    call(rest+'categories?select=*&order=position,name'),call(rest+'products?select=*&order=position,name'),
    call(rest+'restaurant_settings?id=eq.1&select=*'),call(rest+'delivery_zones?select=*&order=name')]);
  if(!settings?.[0]) throw Error('Falta la configuración del restaurante');
  return {categories,products,settings:settings[0],zones};
}
export const place=(request_key,payload)=>call(rest+'rpc/place_order',{method:'POST',body:JSON.stringify({request_key,payload})});
export const cashReport=report_day=>call(rest+'rpc/cash_report',{method:'POST',body:JSON.stringify({report_day})},true);
export const cashOperation=(request_key,operation,payload)=>call(rest+'rpc/cash_operation',{method:'POST',body:JSON.stringify({request_key,operation,payload})},true);
export async function mutate(table,id,body,method=id?'PATCH':'POST'){
  const path=rest+table+(id!=null?'?id=eq.'+encodeURIComponent(id):'');
  const rows=await call(path,{method,headers:{Prefer:'return=representation'},body:method==='DELETE'?undefined:JSON.stringify(body)},true);
  if(!Array.isArray(rows)||rows.length!==1)throw Error('No se pudo guardar el registro. Actualiza la vista.');
  return rows[0];
}
export async function modifyStatus(id,before,status){
  const rows=await call(rest+'orders?id=eq.'+encodeURIComponent(id)+'&status=eq.'+encodeURIComponent(before)+'&select=id,status',{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status})},true);
  if(rows.length!==1)throw Error('El pedido cambió. Actualiza la lista.');
}
export function orders(day,page=0){
  const offset=page*30;
  let query='orders?select=id,created_at,customer,phone,address,zone_name,method,notes,fee,total,subtotal,status,order_items(name,quantity,price,subtotal),order_history(status,changed_at)&order=created_at.desc,id.desc&limit=30&offset='+offset;
  if(day){const start=new Date(day+'T00:00:00-04:00');const end=new Date(start.getTime()+86400000);
    query+='&created_at=gte.'+start.toISOString()+'&created_at=lt.'+end.toISOString()}
  return call(rest+query,{},true);
}
export async function upload(file){
  if(!file || !file.size || file.size>3145728 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Elige una imagen JPG, PNG o WebP de hasta 3 MB.');
  const path='/restaurant-media/'+crypto.randomUUID()+'.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[file.type];
  await call('/storage/v1/object'+path,{method:'POST',headers:{'Content-Type':file.type},body:file},true);
  return config.url+'/storage/v1/object/public'+path;
}
