// Synthetic fragmentation memory audit; no network. The same 1 MB body arrives
// as a million 1-byte chunks. Pending-promise retention must not scale with
// chunk count. Run in a fresh process with --expose-gc for reproducible retained
// heap sampling rather than measuring the garbage collector's scheduling.
'use strict';
const assert=require('node:assert/strict');
const {load}=require('../tests/js/harness');
async function main(){
 assert.equal(typeof global.gc,'function','Run node --expose-gc tools/history_stream_audit.cjs');
 const D=load();let chunks=0,peak=0;const byte=new Uint8Array([65]),total=1000000;
 const body=new ReadableStream({pull(controller){
  if(chunks===total){controller.close();return;}
  chunks++;controller.enqueue(byte);
  if(chunks%16384===0){global.gc();peak=Math.max(peak,process.memoryUsage().heapUsed);}
 }});
 const result=await D.readReportBody(new Response(body),total);
 assert.equal(result.bytes,total);assert.equal(result.text,'A'.repeat(total));
 assert.ok(peak<64*1048576,'Retained heap exceeds 64 MiB for fragmented 1 MB body');
 console.log(JSON.stringify({bytes:result.bytes,chunks,retainedHeapPeakMiB:Math.round(peak/1048576),budgetMiB:64,synthetic:true}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
