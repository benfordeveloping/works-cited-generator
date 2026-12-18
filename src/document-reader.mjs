import {OPEN,CLOSE} from './citation-engine.mjs';
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const WStrict='http://purl.oclc.org/ooxml/wordprocessingml/main';
const ODF_TEXT='urn:oasis:names:tc:opendocument:xmlns:text:1.0';
const ODF_STYLE='urn:oasis:names:tc:opendocument:xmlns:style:1.0';
const ODF_FO='urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0';
const decoder=new TextDecoder();
function xml(s) {
  const d=new DOMParser().parseFromString(s,'application/xml');
  if(d.getElementsByTagName('parsererror').length)throw Error('The document contains invalid XML.');
  return d;
}
const descendants=(el,local)=>Array.from(el.getElementsByTagNameNS('*',local));
const children=(el,local)=>Array.from(el.children||[]).filter(x=>x.localName===local);
const attr=(el,local)=>Array.from(el?.attributes||[]).find(x=>x.localName===local)?.value;
const limit=64*1024*1024;
export async function unzipEntry(buffer,names){
  const u=new Uint8Array(buffer),v=new DataView(buffer);let e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-65557);i--)if(v.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw Error('This is not a readable .docx or .odt file. It may be encrypted or damaged.');
  const total=v.getUint16(e+10,true),off=v.getUint32(e+16,true);
  let p=off,result={};
  for(let n=0;n<total;n++){
    if(p+46>u.length||v.getUint32(p,true)!==0x02014b50)throw Error('Damaged document archive.');
    const flags=v.getUint16(p+8,true),method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),expanded=v.getUint32(p+24,true),fn=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),local=v.getUint32(p+42,true);
    const name=decoder.decode(u.subarray(p+46,p+46+fn));p+=46+fn+extra+comment;
    if(!names.includes(name))continue;
    if(flags&1)throw Error('Encrypted Word documents are not supported. Save an unencrypted copy first.');
    if(expanded>limit||size>limit||local+30>u.length)throw Error('A document component exceeds the supported size.');
    if(v.getUint32(local,true)!==0x04034b50)throw Error('Damaged document archive.');
    const start=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);
    if(start+size>u.length)throw Error('Damaged document archive.');
    let data=u.subarray(start,start+size);
    if(method===8){
      if(typeof DecompressionStream==='undefined')throw Error('Please use a current version of Chrome, Edge, Firefox, or Safari.');
      let stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const reader=stream.getReader(),chunks=[];let bytes=0;
      for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>limit){await reader.cancel();throw Error('Document component is too large.')}chunks.push(value)}
      data=new Uint8Array(bytes);let pos=0;for(let c of chunks){data.set(c,pos);pos+=c.length}
    }else if(method!==0)throw Error('This document uses an unsupported ZIP compression method.');
    if(expanded!==data.length)throw Error('Document component is damaged.');
    result[name]=decoder.decode(data);
  }
  return result
}
function getWordStyleMap(source) {
  if(!source)return new Map();let d=xml(source),map=new Map();
  for(let st of descendants(d,'style')){
    let id=attr(st,'styleId'),p=children(st,'rPr')[0],i=p&&children(p,'i')[0],base=children(st,'basedOn')[0];
    if(id)map.set(id,{italic:i?attr(i,'val')!=='0'&&attr(i,'val')!=='false'&&attr(i,'val')!=='off':null,base:attr(base,'val')});
  }
  return map
}
function styledItalic(id,map,seen=new Set()){
  if(!id||seen.has(id))return false;seen.add(id);let s=map.get(id);return s?(s.italic??styledItalic(s.base,map,seen)):false;
}
function runText(run){
  let result='';
  for(let el of run.children){
    if(el.localName==='t')result+=el.textContent;
    else if(el.localName==='tab'||el.localName==='br'||el.localName==='cr')result+=' ';
    else if(el.localName==='noBreakHyphen')result+='‑';
    else if(el.localName==='softHyphen')result+='\u00ad';
  }
  return result
}
function getWordNote(el,map){
  let out='';
  for(let para of descendants(el,'p')){
    let ital=false,part='';
    let pPr=children(para,'pPr')[0],pStyle=pPr&&children(pPr,'pStyle')[0];
    for(let run of descendants(para,'r')){
      // Skip deleted tracked changes and annotation content, retain displayed field results.
      if(run.closest?.('w\\:del'))continue;
      const text=runText(run);if(!text)continue;
      let p=children(run,'rPr')[0],i=p&&children(p,'i')[0],st=p&&children(p,'rStyle')[0];
      let ri=i?!['0','false','off'].includes(attr(i,'val')):(styledItalic(attr(st,'val'),map)||styledItalic(attr(pStyle,'val'),map));
      if(ri!==ital){part+=ri?OPEN:CLOSE;ital=ri}
      part+=text;
    }
    if(ital)part+=CLOSE;
    out+=(out?' ':'')+part;
  }
  return out.trim()
}
export async function readDocx(buffer){
  let data=await unzipEntry(buffer,['word/footnotes.xml','word/endnotes.xml','word/document.xml','word/styles.xml']);
  if(!data['word/document.xml'])throw Error('The file is not a valid Word .docx document.');
  let map=getWordStyleMap(data['word/styles.xml']),order=xml(data['word/document.xml']),notes=[];
  for(let kind of ['footnote','endnote']){
    let raw=data['word/'+kind+'s.xml'];if(!raw)continue;
    let d=xml(raw), items=new Map();
    for(let el of descendants(d,kind)){
      const id=attr(el,'id'),t=attr(el,'type');
      if(id==null||Number(id)<0||['separator','continuationSeparator','continuationNotice'].includes(t))continue;
      const text=getWordNote(el,map);
      if(text)items.set(id,text);
    }
    let refs=descendants(order,kind+'Reference').map(el=>attr(el,'id')),seen=new Set();
    if(!refs.length)refs=Array.from(items.keys());
    let i=0;for(let id of refs){if(seen.has(id)||!items.has(id))continue;seen.add(id);i++;notes.push({id:kind==='endnote'?'E'+i:String(i),text:items.get(id)})}
  }
  return notes;
}
function odtStyleMap(...docs){
  let map=new Map();
  for(let d of docs.filter(Boolean))for(let st of descendants(d,'style')){
    const name=st.getAttributeNS(ODF_STYLE,'name'),p=children(st,'text-properties')[0];
    if(name&&p){let value=p.getAttributeNS(ODF_FO,'font-style');if(value)map.set(name,value==='italic'||value==='oblique')}
  }
  return map
}
function odtNote(el,map){
  let out='',was=false;
  function write(t,ital){if(!t)return;if(ital!==was){out+=ital?OPEN:CLOSE;was=ital}out+=t}
  function walk(n,ital=false){
    if(n.nodeType===3){write(n.nodeValue,ital);return}
    if(n.nodeType!==1)return;let st=n.getAttributeNS(ODF_TEXT,'style-name');if(map.has(st))ital=map.get(st);
    if(n.localName==='s'){write(' '.repeat(Math.min(100,Number(n.getAttributeNS(ODF_TEXT,'c'))||1)),ital);return}
    if(['tab','line-break'].includes(n.localName)){write(' ',ital);return}
    for(let ch of n.childNodes)walk(ch,ital);
    if(n.localName==='p')write(' ',ital)
  }
  walk(el);if(was)out+=CLOSE;return out.trim()
}
export async function readOdt(buffer){
  const files=await unzipEntry(buffer,['content.xml','styles.xml']);if(!files['content.xml'])throw Error('The file is not a valid OpenDocument text file.');
  const d=xml(files['content.xml']),map=odtStyleMap(d,files['styles.xml']?xml(files['styles.xml']):null);
  return descendants(d,'note').map((el,i)=>({id:descendants(el,'note-citation')[0]?.textContent||String(i+1),text:odtNote(descendants(el,'note-body')[0]||el,map)})).filter(n=>n.text)
}
export function readText(s){
  // Text files should contain only footnotes. Recognize numbered multiline notes.
  s=s.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if(!s)return [];
  let numbered=s.split(/\n(?=\s*\d{1,5}[.)\]\t]\s*)/),blocks=numbered.length>1?numbered:s.split(/\n\s*\n|\n(?=\S)/);
  return blocks.map((t,i)=>{let m=t.match(/^\s*(\d+)[.)\]\t]\s*/);return {id:m?.[1]||String(i+1),text:t.replace(/^\s*\d+[.)\]\t]\s*/,'').replace(/\*([^*\n]+)\*/g,OPEN+'$1'+CLOSE).trim()}}).filter(n=>n.text)
}
export function readRtf(s){
  // Collect actual RTF footnote destination groups, respecting escaped braces.
  let notes=[],stack=[],capture=null,italic=false,skipNext=0,uc=1;
  function append(t){if(capture&&!stack.at(-1)?.skip){if(italic!==capture.italic){capture.text+=italic?OPEN:CLOSE;capture.italic=italic}capture.text+=t}}
  for(let i=0;i<s.length;i++){
    let ch=s[i];
    if(ch==='{'){stack.push({italic,skip:stack.at(-1)?.skip||false,uc});continue}
    if(ch==='}'){
      if(capture&&capture.depth===stack.length){if(capture.italic)capture.text+=CLOSE;notes.push({id:String(notes.length+1),text:capture.text.trim()});capture=null}
      let last=stack.pop();if(last){italic=last.italic;uc=last.uc}continue
    }
    if(ch==='\r'||ch==='\n')continue;
    if(ch==='\\'){
      let rest=s.slice(i+1),hex=rest.match(/^'([0-9a-f]{2})/i);
      if(hex){i+=3;if(skipNext)skipNext--;else append(new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(hex[1],16))));continue}
      let c=rest.match(/^([a-z]+)(-?\d+)? ?/i);
      if(c){
        let word=c[1].toLowerCase(),num=c[2]===undefined?null:Number(c[2]);i+=c[0].length;
        if(word==='footnote'&&!capture){capture={depth:stack.length,text:'',italic:false};if(stack.length)stack.at(-1).skip=false}
        else if(word==='i')italic=num!==0;
        else if(word==='plain')italic=false;
        else if(word==='uc')uc=num??1;
        else if(word==='u'){append(String.fromCharCode((num+65536)%65536));skipNext=uc}
        else if(['par','line','tab'].includes(word))append(' ');
        else if(word==='emdash')append('—');else if(word==='endash')append('–');else if(word==='lquote')append('‘');else if(word==='rquote')append('’');else if(word==='ldblquote')append('“');else if(word==='rdblquote')append('”');
        else if(['fonttbl','colortbl','stylesheet','pict','object','fldinst'].includes(word)&&stack.length)stack.at(-1).skip=true;
      }else{let symbol=rest[0];i++;if(symbol==='*'){if(stack.length)stack.at(-1).skip=true}else if(skipNext)skipNext--;else if(['{','}','\\'].includes(symbol))append(symbol);else if(symbol==='~')append(' ')}
      continue
    }
    if(skipNext){skipNext--;continue}
    append(ch)
  }
  return notes.filter(n=>n.text)
}
export async function extractFile(file){
  if(file.size>100*1024*1024)throw Error('Please choose a document smaller than 100 MB.');
  const ext=file.name.split('.').pop().toLowerCase();
  if(ext==='docx'||ext==='docm')return await readDocx(await file.arrayBuffer());
  if(ext==='odt')return await readOdt(await file.arrayBuffer());
  if(ext==='rtf')return readRtf(await file.text());
  if(ext==='txt')return readText(await file.text());
  if(ext==='doc')throw Error('Legacy .doc files must be saved as .docx, .odt, or .rtf first.');
  throw Error('Choose a .docx, .docm, .odt, .rtf, or .txt file. PDF files are not supported.');
}
