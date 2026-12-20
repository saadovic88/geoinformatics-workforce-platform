// Read-only application backup: public API tables, Auth metadata and Storage.
// This is not a PostgreSQL dump: passwords, SQL roles and WAL are not exported.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
dotenv.config({path:path.join(root,'.env.local'),quiet:true});
dotenv.config({path:path.join(root,'.env'),quiet:true});
const destination=process.env.COMPANY_BACKUP_DIR||path.join(os.homedir(),'Documents','Geoinformatics Backups');
const privateDir=path.join(process.env.LOCALAPPDATA||os.homedir(),'Geoinformatics','backup-keys');
const keyFile=path.join(privateDir,'company-backup.key');
const run=path.join(destination,new Date().toISOString().replaceAll(':','-'));
const url=process.env.VITE_SUPABASE_URL;
const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!serviceKey)throw new Error('Backup credentials unavailable.');
await fs.mkdir(privateDir,{recursive:true});
await fs.mkdir(run,{recursive:true});
try{await fs.writeFile(keyFile,randomBytes(32),{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST')throw e;}
const key=await fs.readFile(keyFile);
if(key.length!==32)throw new Error('Invalid backup key.');
const client=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
const manifest={format:1,startedAt:new Date().toISOString(),kind:'application-api-backup',transactional:false,entries:[],limitations:['Not a PostgreSQL dump; no Auth password hashes, database roles or WAL.','Keep the encryption key separately to recover the backup.']};
let sequence=0;
async function save(name,bytes){
 const data=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 const encrypted=Buffer.concat([cipher.update(data),cipher.final()]);
 const tag=cipher.getAuthTag();
 const filename=String(sequence++).padStart(6,'0')+'.enc';
 await fs.writeFile(path.join(run,filename),Buffer.concat([Buffer.from('GPBK1'),iv,tag,encrypted]),{flag:'wx'});
 // Verify authenticated decryption before declaring the entry recoverable.
 const disk=await fs.readFile(path.join(run,filename));
 const decipher=createDecipheriv('aes-256-gcm',key,disk.subarray(5,17));
 decipher.setAuthTag(disk.subarray(17,33));
 const restored=Buffer.concat([decipher.update(disk.subarray(33)),decipher.final()]);
 const hash=b=>createHash('sha256').update(b).digest('hex');
 if(hash(restored)!==hash(data))throw new Error('Backup verification failed.');
 manifest.entries.push({name,filename,bytes:data.length,sha256:hash(data)});
}
try{
 const response=await fetch(url+'/rest/v1/',{headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey},signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw new Error('Cannot enumerate public database tables.');
 const schema=await response.json();
 await save('public-api-schema.json',Buffer.from(JSON.stringify(schema)));
 const tables=Object.keys(schema.paths||{}).filter(p=>/^\/[a-zA-Z_][\w]*$/.test(p)).map(p=>p.slice(1));
 if(!tables.includes('company_data_documents')||!tables.includes('profiles'))throw new Error('Critical backup tables are missing.');
 for(const table of tables){
   const properties=schema.definitions?.[table]?.properties||{};
   const keys=Object.entries(properties).filter(([,p])=>String(p.description||'').includes('<pk/>')).map(([k])=>k);
   const order=keys.length?keys:[properties.id?'id':Object.keys(properties)[0]].filter(Boolean);
   const records=[];
   for(let offset=0;;offset+=500){
     let query=client.from(table).select('*').range(offset,offset+499);
     for(const column of order)query=query.order(column,{ascending:true});
     const {data,error}=await query;
     if(error||!data)throw new Error('Table backup failed: '+table);
     records.push(...data);
     if(data.length<500)break;
   }
   await save('table/'+table+'.json',Buffer.from(JSON.stringify(records)));
 }
 const users=[];
 for(let page=1;;page++){
   const {data,error}=await client.auth.admin.listUsers({page,perPage:500});
   if(error)throw new Error('Auth metadata backup failed.');
   users.push(...data.users);
   if(data.users.length<500)break;
 }
 await save('auth/user-metadata.json',Buffer.from(JSON.stringify(users)));
 const {data:buckets,error:bucketError}=await client.storage.listBuckets();
 if(bucketError)throw new Error('Storage bucket listing failed.');
 await save('storage/buckets.json',Buffer.from(JSON.stringify(buckets)));
 async function folder(bucket,prefix=''){
   for(let offset=0;;offset+=1000){
     const {data,error}=await client.storage.from(bucket).list(prefix,{limit:1000,offset,sortBy:{column:'name',order:'asc'}});
     if(error||!data)throw new Error('Storage listing failed.');
     for(const item of data){
       const name=prefix?prefix+'/'+item.name:item.name;
       if(!item.id){await folder(bucket,name);continue;}
       const {data:file,error:downloadError}=await client.storage.from(bucket).download(name);
       if(downloadError||!file)throw new Error('Storage download failed.');
       await save('storage/'+bucket+'/'+name,Buffer.from(await file.arrayBuffer()));
     }
     if(data.length<1000)break;
   }
 }
 for(const bucket of buckets)await folder(bucket.id);
 for(const file of await fs.readdir(path.join(root,'supabase','migrations')))if(file.endsWith('.sql'))await save('migrations/'+file,await fs.readFile(path.join(root,'supabase','migrations',file)));
 manifest.completedAt=new Date().toISOString();
 const contents=Buffer.from(JSON.stringify(manifest,null,2));
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 const body=Buffer.concat([cipher.update(contents),cipher.final()]);
 await fs.writeFile(path.join(run,'manifest.enc'),Buffer.concat([Buffer.from('GPBK1'),iv,cipher.getAuthTag(),body]));
 await fs.writeFile(path.join(run,'COMPLETE.json'),JSON.stringify({completedAt:manifest.completedAt,entries:manifest.entries.length,tables:tables.length}));
 await fs.writeFile(path.join(destination,'latest-run.json'),JSON.stringify({ok:true,path:run,completedAt:manifest.completedAt,entries:manifest.entries.length},null,2));
 console.log(JSON.stringify({ok:true,path:run,tables:tables.length,entries:manifest.entries.length}));
}catch(error){
 await fs.writeFile(path.join(destination,'latest-run.json'),JSON.stringify({ok:false,path:run,message:error.message,failedAt:new Date().toISOString()},null,2));
 console.error('Backup incomplete; retained previous backups. '+error.message);
 process.exitCode=1;
}
