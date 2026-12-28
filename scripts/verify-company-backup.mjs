import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createDecipheriv,createHash} from 'node:crypto';
const directory=process.argv[2];
if(!directory)throw new Error('Pass the completed backup directory.');
const key=await fs.readFile(path.join(process.env.LOCALAPPDATA||os.homedir(),'Geoinformatics','backup-keys','company-backup.key'));
function decrypt(bytes){
 if(bytes.subarray(0,5).toString()!=='GPBK1')throw new Error('Unknown backup format.');
 const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(5,17));
 cipher.setAuthTag(bytes.subarray(17,33));
 return Buffer.concat([cipher.update(bytes.subarray(33)),cipher.final()]);
}
const marker=JSON.parse(await fs.readFile(path.join(directory,'COMPLETE.json'),'utf8'));
const manifest=JSON.parse(decrypt(await fs.readFile(path.join(directory,'manifest.enc'))).toString());
const names=new Set(manifest.entries.map(entry=>entry.name));
if(manifest.format!==1 || marker.completedAt!==manifest.completedAt || marker.entries!==manifest.entries.length ||
   names.size!==marker.entries || new Set(manifest.entries.map(entry=>entry.filename)).size!==marker.entries ||
   manifest.entries.filter(entry=>entry.name.startsWith('table/')).length!==marker.tables ||
   !['table/company_data_documents.json','table/profiles.json','storage/buckets.json','auth/user-metadata.json']
    .every(name=>names.has(name)))throw new Error('Incomplete backup manifest.');
for(const entry of manifest.entries){
 if(path.basename(entry.filename)!==entry.filename)throw new Error('Invalid entry path.');
 const bytes=decrypt(await fs.readFile(path.join(directory,entry.filename)));
 if(bytes.length!==entry.bytes||createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('Backup verification failed.');
}
console.log(JSON.stringify({verified:true,entries:manifest.entries.length,completedAt:manifest.completedAt}));
