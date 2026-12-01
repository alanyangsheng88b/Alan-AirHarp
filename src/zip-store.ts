// ZIP32 STORE: lossless PCM, no dependency or base64 expansion.
const table=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let b=0;b<8;b++)n=n&1?(n>>>1)^0xedb88320:n>>>1;return n>>>0;});
export function crc32(data:Uint8Array){let n=0xffffffff;for(const x of data)n=(n>>>8)^table[(n^x)&255];return (n^0xffffffff)>>>0;}
export async function zipStore(entries:{name:string;blob:Blob}[]){
 if(entries.length>64||entries.reduce((n,e)=>n+e.blob.size,0)>160*1024*1024)throw Error('ZIP 超过 160 MiB，请分别导出');
 const parts:BlobPart[]=[],central:BlobPart[]=[];let offset=0,centralSize=0;
 for(const {name,blob} of entries){if(!/^[a-zA-Z0-9_.-]+$/.test(name))throw Error('无效 ZIP 文件名');const key=new TextEncoder().encode(name),data=new Uint8Array(await blob.arrayBuffer()),crc=crc32(data),header=new Uint8Array(30+key.length),h=new DataView(header.buffer);h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,key.length,true);header.set(key,30);parts.push(header,blob);
 const c=new Uint8Array(46+key.length),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint32(16,crc,true);v.setUint32(20,data.length,true);v.setUint32(24,data.length,true);v.setUint16(28,key.length,true);v.setUint32(42,offset,true);c.set(key,46);central.push(c);centralSize+=c.length;offset+=header.length+data.length;}
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:'application/zip'});
}
