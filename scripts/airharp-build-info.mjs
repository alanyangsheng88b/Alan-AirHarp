import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const {name,version}=JSON.parse(await readFile('package.json','utf8'));
let commit=process.env.GITHUB_SHA;
if(!commit){try{commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}}
if(commit&&!/^[0-9a-f]{40}$/.test(commit))throw Error('Invalid build revision');
await writeFile('dist/build-info.json',JSON.stringify({name,version,commit:commit??null})+'\n');
