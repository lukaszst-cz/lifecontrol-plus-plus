import {readFile,writeFile} from 'node:fs/promises';
import {restoreBackup} from './services.mjs';
const [input,output]=process.argv.slice(2);
if(!input||!output||!process.env.BACKUP_KEY){console.error('Usage: set BACKUP_KEY as an environment variable, then node decrypt-backup.mjs input.encrypted.json output.json');process.exitCode=1;}
else{
  try{const data=await restoreBackup(await readFile(input,'utf8'),process.env.BACKUP_KEY);await writeFile(output,JSON.stringify(data,null,2),{flag:'wx',mode:0o600});console.log('Decrypted backup saved. Protect the plaintext file.');}
  catch{console.error('Could not decrypt or write the backup. Check key, input and output path.');process.exitCode=1;}
}
