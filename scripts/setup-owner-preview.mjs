import { mkdir, writeFile, access } from 'node:fs/promises';
import { randomBytes, scryptSync } from 'node:crypto';
import { resolve } from 'node:path';

const email=process.argv[2]?.trim().toLowerCase();
if(!email||!/^\S+@\S+\.\S+$/.test(email))throw Error('Indica el correo del dueño.');
const directory=resolve('.tmp');
await mkdir(directory,{recursive:true});
const credentialPath=resolve(directory,'owner-credentials.json');
const accessPath=resolve(directory,'owner-access.txt');
const exists=async path=>access(path).then(()=>true,()=>false);
if(await exists(credentialPath)||await exists(accessPath))throw Error('Ya existe un acceso de prueba. Conserva sus credenciales.');
const password=randomBytes(18).toString('base64url');
const salt=randomBytes(16).toString('hex');
const hash=scryptSync(password,salt,64).toString('hex');
await writeFile(credentialPath,JSON.stringify({email,salt,hash}),{flag:'wx',mode:0o600});
await writeFile(accessPath,`Acceso privado de prueba de A La Mario\nCorreo: ${email}\nContraseña temporal: ${password}\nUtilizar solo para la prueba local.\n`,{flag:'wx',mode:0o600});
console.log('Credenciales privadas generadas en '+accessPath);
