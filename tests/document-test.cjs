/* A DOM shim limited to test fixtures, so Word extraction can be checked in Node.
   The live site's real implementation uses the browser's native DOMParser. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {xml2js}=require('xml-js');
class Elem{
 constructor(obj){this.localName=(obj.name||'').split(':').at(-1);this.nodeType=obj.type==='text'?3:1;this.nodeValue=obj.text;this.attributes=Object.entries(obj.attributes||{}).map(([k,v])=>({localName:k.split(':').at(-1),value:v}));this.childNodes=(obj.elements||[]).map(x=>new Elem(x));this.children=this.childNodes.filter(x=>x.nodeType===1)}
 getElementsByTagNameNS(_,n){return this.children.flatMap(x=>[...(x.localName===n?[x]:[]),...x.getElementsByTagNameNS(_,n)])}
 getElementsByTagName(n){return this.getElementsByTagNameNS('*',n)}
 get textContent(){return this.nodeType===3?this.nodeValue:this.childNodes.map(x=>x.textContent||'').join('')}
 getAttributeNS(_,n){return this.attributes.find(x=>x.localName===n)?.value||''}
}
global.DOMParser=class{parseFromString(s){return new Elem({name:'document',elements:xml2js(s,{compact:false}).elements})}};
(async()=>{
 const {readDocx,unzipEntry}=await import('../src/document-reader.mjs'),{analyzeNotes,formatRecord}=await import('../src/citation-engine.mjs');
 let b=fs.readFileSync('tests/sample.docx'),buffer=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
 let zip=await unzipEntry(buffer,['word/footnotes.xml','word/endnotes.xml']);assert.ok(zip['word/footnotes.xml']);assert.ok(zip['word/endnotes.xml']);
 let notes=await readDocx(buffer);assert.equal(notes.length,4);assert.equal(notes[3].id,'E1');
 let r=analyzeNotes(notes);assert.equal(r.records.length,2);assert.match(formatRecord(r.records[1]),/<i>The Doctrine of the Real Presence<\/i>/);assert.equal(r.duplicateCount,2);
 console.log('Word archive extraction and deduplication passed.');
})().catch(e=>{console.error(e);process.exit(1)})
