import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { dirname, resolve } from 'node:path';
import { demoRegister } from '../src/sales.js';

const derive=promisify(scrypt);
const cookieName='ala_owner_preview';
const sessionLifetime=8*60*60*1000;
const attemptWindow=15*60*1000;
const prefix='/_owner/';

function json(res,status,value,headers={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
  res.end(JSON.stringify(value));
}

async function body(req){
  if(!String(req.headers['content-type']).startsWith('application/json'))throw Error('Solicitud inválida.');
  let length=0;const parts=[];
  for await(const chunk of req){length+=chunk.length;if(length>32768)throw Error('Solicitud demasiado grande.');parts.push(chunk)}
  const value=JSON.parse(Buffer.concat(parts).toString('utf8'));
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Solicitud inválida.');
  return value;
}

function cookie(req,value,maxAge){
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${req.socket.encrypted?'; Secure':''}`;
}

export async function createOwnerPreview({credentialsFile=resolve('.tmp/owner-credentials.json'),ledgerFile=resolve('.tmp/owner-cash-ledger.json'),catalogFile=resolve('dist/src/menu.json'),billing=null}={}){
  let credentials;
  try{credentials=JSON.parse(await readFile(credentialsFile,'utf8'))}catch(err){if(err.code==='ENOENT')return null;throw err}
  if(typeof credentials.email!=='string'||!/^[0-9a-f]{32}$/.test(credentials.salt)||!/^[0-9a-f]{128}$/.test(credentials.hash))throw Error('Credenciales de prueba inválidas.');
  const {products}=JSON.parse(await readFile(catalogFile,'utf8'));
  await mkdir(dirname(ledgerFile),{recursive:true});
  let ledger=null;
  if(existsSync(ledgerFile)){
    ledger=readFileSync(ledgerFile,'utf8');
    const parsed=JSON.parse(ledger);
    if(!parsed.days||!parsed.requests)throw Error('El registro de caja no es válido.');
  }
  const register=demoRegister({getItem:()=>ledger,setItem:(_,value)=>{
    const temporary=ledgerFile+'.'+randomBytes(8).toString('hex')+'.tmp';
    writeFileSync(temporary,value,{mode:0o600,flag:'wx'});
    renameSync(temporary,ledgerFile);ledger=value;
  }},products);
  const sessions=new Map(),attempts=new Map();
  function activeSession(req){
    const token=String(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
    return token&&sessions.get(token)>Date.now()?token:null;
  }
  return async function handle(req,res,path){
    if(!path.startsWith(prefix))return false;
    const action=path.slice(prefix.length);
    const now=Date.now();
    for(const [token,expires] of sessions)if(expires<=now)sessions.delete(token);
    for(const [ip,attempt] of attempts)if(attempt.until<=now)attempts.delete(ip);
    if(action==='session'&&req.method==='GET'){json(res,200,{enabled:true,authorized:!!activeSession(req)});return true}
    if(req.method!=='POST'){json(res,405,{message:'Método no permitido.'});return true}
    const origin=`${req.socket.encrypted?'https':'http'}://${req.headers.host}`;
    if(req.headers.origin!==origin){json(res,403,{message:'Origen no autorizado.'});return true}
    try{
      if(action==='login'){
        const ip=req.socket.remoteAddress||'unknown';
        const attempt=attempts.get(ip)||{count:0,until:now+attemptWindow};
        if(attempt.count>=8){json(res,429,{message:'Demasiados intentos. Intenta más tarde.'});return true}
        attempt.count++;attempts.set(ip,attempt);
        const {email,password}=await body(req);
        if(typeof email!=='string'||typeof password!=='string'||email.length>254||password.length>256){json(res,401,{message:'Correo o contraseña incorrectos.'});return true}
        const hash=await derive(password,credentials.salt,64);
        const passwordMatches=timingSafeEqual(hash,Buffer.from(credentials.hash,'hex'));
        if(email.trim().toLowerCase()!==credentials.email||!passwordMatches){json(res,401,{message:'Correo o contraseña incorrectos.'});return true}
        attempts.delete(ip);
        const previous=activeSession(req);if(previous)sessions.delete(previous);
        const token=randomBytes(32).toString('hex');sessions.set(token,now+sessionLifetime);
        json(res,200,{authorized:true},{'Set-Cookie':cookie(req,token,sessionLifetime/1000)});return true;
      }
      const session=activeSession(req);
      if(action==='logout'){
        if(session)sessions.delete(session);
        json(res,200,{authorized:false},{'Set-Cookie':cookie(req,'',0)});return true;
      }
      if(!session){json(res,401,{message:'Inicia sesión para continuar.'});return true}
      const input=await body(req);
      if(action==='billing-report'&&billing){
        if(input.day!==undefined&&typeof input.day!=='string')throw Error('Fecha de corte inválida.');
        if(input.sessionId!=null&&typeof input.sessionId!=='string')throw Error('Caja inválida.');
        json(res,200,{...billing.report(input.day||new Date().toLocaleDateString('en-CA',{timeZone:'America/Santo_Domingo'}),undefined,input.sessionId),testMode:billing.setting('test_mode')==='true',itbis:billing.setting('itbis_enabled')==='true'});return true;
      }
      if(action==='billing-operate'&&billing){
        if(!['open','sale','movement','close','void','settings'].includes(input.operation)||!input.payload||typeof input.payload!=='object')throw Error('Solicitud inválida.');
        if(input.operation==='settings'){
          billing.setSetting('test_mode',input.payload.testMode?'true':'false');
          billing.setSetting('itbis_enabled',input.payload.itbis?'true':'false');
          json(res,200,{testMode:input.payload.testMode===true,itbis:input.payload.itbis===true});return true;
        }
        json(res,200,billing.operate(input.operation,input.payload,credentials.email));return true;
      }
      if(action==='report'){
        if(typeof input.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input.day))throw Error('Fecha de caja inválida.');
        json(res,200,register.report(input.day));return true;
      }
      if(action==='operate'){
        if(typeof input.id!=='string'||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(input.id)||!['open','sale','movement','close'].includes(input.operation)||!input.payload||typeof input.payload!=='object'||Array.isArray(input.payload))throw Error('Solicitud inválida.');
        json(res,200,register.operate(input.operation,input.payload,input.id));return true;
      }
      json(res,404,{message:'Ruta no encontrada.'});
    }catch(err){json(res,400,{message:err.message||'No se pudo completar la operación.'})}
    return true;
  };
}
