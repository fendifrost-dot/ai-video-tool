import { expect,it } from "vitest"
import {assemble,restore,digest,classify,type Entry} from "./brandDelivery"
const bytes=new Uint8Array([1,2,3])
const entry=async ():Promise<Entry>=>({filename:'master.mp4',file_role:'master',sha256:await digest(bytes),bytes:3,file_state:'archived_only'})
it('resumes only the missing items and ignores support, rehearsal and motion references',async()=>{
 const row=await entry()
 const rows=[row,...['support','rehearsal','reference_only'].map(file_role=>({...row,file_role}))]
 let count=0
 const save=async(e:Entry)=>{count++;e.file_state='asset_record_matched'}
 expect(await restore(rows,async()=>bytes,save)).toBe(1)
 expect(await restore(rows,async()=>bytes,save)).toBe(0)
 expect(count).toBe(1)
})
it('refuses corrupt or partial archives',async()=>{
 const a={size_bytes:3,sha256:await digest(bytes)}
 await expect(assemble(a,async()=>bytes.slice(0,2))).rejects.toThrow()
 await expect(assemble(a,async()=>new Uint8Array(3))).rejects.toThrow()
})
it('checks names, content and format before filing',async()=>{
 const e=await entry()
 expect(()=>classify({...e,filename:'../bad.mp4'})).toThrow()
 expect(()=>classify({...e,filename:'bad.exe'})).toThrow()
 await expect(restore([e],async()=>new Uint8Array(3),async()=>{})).rejects.toThrow()
})
