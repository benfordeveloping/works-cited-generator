/**
 * Local, heuristic footnote-to-bibliography engine.
 * The private-use delimiters enclose italic text extracted from document runs.
 */
export const OPEN = '\uE000', CLOSE = '\uE001';
const yearRE = /\b(?:1[0-9]{3}|20[0-9]{2}|21[0-9]{2})(?:[a-z])?\b/;
const rangeRE = /\d{1,5}\s*[-–—]\s*\d{1,5}/;
const missing = field => '[' + field.toUpperCase() + ' MISSING]';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ital = s => '<i>' + esc(s) + '</i>';
const strip = s => String(s ?? '').replace(/[\uE000\uE001]/g,'').replace(/\*/g,'').trim();
const trim = s => strip(s).replace(/^[\s,:;.]+|[\s,:;.]+$/g,'').trim();
const norm = s => strip(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const nTitle = s => norm(s).replace(/^(?:the|a|an) /,'');
const quoteRE = /[‘“"]([^’”"]+)[’”"]|'([^']+)'/;
// A quoted title may contain apostrophes, so use closing quote followed by a separator.
const quotedTitleRE = /(?:‘(.+?)’(?=\s*(?:[,.;:\)])|\s+in\b|$)|“(.+?)”|"(.*?)"|'(.+?)'(?=\s*(?:[,.;:\)])|\s+in\b|$))/;
const locRE = /^(?:p{1,2}\.?\s*)?(?:\d+[a-z]?|[ivxlcdm]+)(?:\s*[-–—]\s*(?:\d+[a-z]?|[ivxlcdm]+))?(?:\s*,\s*(?:\d+[a-z]?|[ivxlcdm]+)(?:\s*[-–—]\s*\d+)?)?(?:\s*(?:ff\.?|f\.?|n\.?\s*\d+))?$/i;
const removePrefix = s => s.replace(/^\s*(?:\d+[.)]\s+)?(?:\s*(?:see\s+also|see\s+esp\.?|see\s+especially|see|cf\.?|compare|for example|e\.g\.|e\.g|cited in|quoted in|consult|on this, see)\s*[,;:]?\s*)+/i,'').trim();
const tidyTitle = s => trim(s).replace(/^[‘“"']|[’”"']$/g,'').trim();
const clean = s => String(s ?? '').replace(/\u00a0/g,' ').replace(/[\u200b\u200e\u200f]/g,'').replace(/\s+/g,' ').replace(/\s+([,;])/g,'$1').trim();
function splitTop(s, sep=',') {
  let out=[], start=0, deep=0, quote='', it=false;
  for(let j=0;j<s.length;j++){
    let c=s[j];
    if(c===OPEN){it=true;continue} if(c===CLOSE){it=false;continue}
    if(it)continue;
    if(quote){
      if(c===quote && !(/[’']/.test(c)&&/\p{L}/u.test(s[j+1]||'')&&/\p{L}/u.test(s[j-1]||''))) quote='';
      continue
    }
    if(c==='“'||c==='"'||c==='‘'||(c==="'"&&!/\p{L}/u.test(s[j-1]||''))) {quote=c==='“'?'”':c==='‘'?'’':c;continue}
    if(c==='('||c==='[')deep++;
    if(c===')'||c===']')deep=Math.max(0,deep-1);
    if(c===sep&&!deep){out.push(s.slice(start,j).trim());start=j+1}
  }
  out.push(s.slice(start).trim());return out.filter(Boolean);
}
function splitCitations(s){
  // Split semicolons outside title/parenthetical content; also recognize an explicit transition.
  return splitTop(s,';').flatMap(x=>x.split(/\.\s+(?=(?:See also|See further|Cf\.)\s+)/i)).map(removePrefix).filter(Boolean);
}
function stripLocator(s) {
  let arr=splitTop(s);
  while(arr.length>1&&locRE.test(trim(arr.at(-1))))arr.pop();
  return arr.join(', ');
}
function parseName(s){
  let v=trim(s).replace(/\s+(?:\(eds?\.?\)|\(trans\.?\))$/i,'').replace(/,?\s+(?:eds?\.|editors?|trans\.)$/i,'').trim();
  if(!v)return {given:'',last:''};
  if(v.includes(',')){let [last,...rest]=v.split(',');return {last:trim(last),given:trim(rest.join(','))}}
  let words=v.split(/\s+/);if(words.length===1)return {given:'',last:words[0]};
  // Institutional authors should not be inverted.
  if(/\b(?:University|Society|Association|Commission|Committee|Council|Church of|Press|Institute|Department|Organization|Organisation|Library|Museum|Government|Office|Academy|Board|Ministry)\b/i.test(v)) return {given:'',last:v};
  let n=words.length-1;
  if(/^(?:Jr\.?|Sr\.?|II|III|IV)$/.test(words[n])&&n>0)n--;
  while(n>0&&/^(?:de|del|della|di|da|dos|du|van|von|der|den|la|le|al|bin|ten|ter)$/i.test(words[n-1]))n--;
  return {given:words.slice(0,n).join(' '),last:words.slice(n).join(' ')};
}
function parseAuthors(s){
  s=trim(s).replace(/^by\s+/i,'').replace(/\s+(?:et al\.|and others)\.?$/i,';et al.');
  let editor=/\b(?:ed\.|eds\.|editor|editors)\)?\s*$/i.test(s);
  s=s.replace(/,?\s*\(?\b(?:eds?\.?|editors?)\)?$/i,'').trim();
  let chunks=s.split(/\s+(?:and|&)\s+|\s*;\s*/i).map(x=>trim(x)).filter(Boolean);
  const list=[];
  for(let c of chunks){
    if(c==='et al'){list.push({last:'et al.',given:''});continue}
    // Oxford-comma lists of natural-order names.
    let a=c.split(/\s*,\s*/);
    if(a.length>=2&&a.every(x=>x.includes(' ')))a.forEach(x=>list.push(parseName(x)));
    else list.push(parseName(c));
  }
  return {authors:list.filter(x=>x.last),editor};
}
const authorLast = r=>r.authors?.[0]?.last||'';
const nameNatural = p=>[p.given,p.last].filter(Boolean).join(' ');
const nameInvert = p=>p.given?p.last+', '+p.given:p.last;
const initials = given=>given.split(/\s+/).filter(Boolean).map(w=>w.split('-').map(x=>x[0]?.toUpperCase()+'.').join('-')).join(' ');
function authorsText(r,style){
  let names=r.authors||[];
  if(!names.length)return missing('author');
  if(style==='mhra'&&(names.length>3||names.some(n=>n.last==='et al.')))return nameInvert(names[0])+', and others';
  if(style==='mla'&&(names.length>2||names.some(n=>n.last==='et al.')))return nameInvert(names[0])+', et al.';
  if(style==='chicago'&&(names.length>6||names.some(n=>n.last==='et al.')))return nameInvert(names[0])+', et al.';
  let a=names.map((p,i)=>style==='apa'?p.last+(p.given?', '+initials(p.given):''):i===0?nameInvert(p):nameNatural(p));
  if(a.length>1){let last=a.pop();return a.join(', ')+(a.length>1||style!=='chicago'?', ':' ')+(style==='apa'?'& ':'and ')+last}
  return a[0];
}
function looksAuthor(s){
  let t=trim(s);
  if(!t||t.length>155||yearRE.test(t)||/[!?;:]/.test(t))return false;
  if(/^(?:The author|For |In |As |This |These |There |It |On |At |With |From |He |She |They |Note |See |A discussion)/i.test(t))return false;
  // Name words, including initials and some particles, but not a sentence of commentary.
  return t.split(/\s+/).length<=15 && t.split(/\s+/).filter(w=>/^[\p{Lu}\d]/u.test(w)).length>=1 &&
    !/\b(?:argues|suggests|discusses|writes|notes|claims|observes|explains|says|demonstrates|refers|according|mentioned|quoted|here|therefore)\b/i.test(t)
}
function splitAuthorTitle(s){
  // If document formatting is available it is a considerably stronger signal than commas.
  let i=s.indexOf(OPEN), q=s.match(quotedTitleRE);
  if(q && (i<0||q.index<i)){
    let a=trim(s.slice(0,q.index));
    if(looksAuthor(a)||!a)return {a,title:tidyTitle(q.slice(1).find(Boolean)),rest:s.slice(q.index+q[0].length),quoted:true,certain:true};
  }
  if(i>=0){
    let j=s.indexOf(CLOSE,i+1);
    if(j>=0){let a=trim(s.slice(0,i));const prev=splitTop(a);
      if(prev.length===2&&looksAuthor(prev[0])&&prev[0].split(/\s+/).length>1&&prev[1].split(/\s+/).length>1&&yearRE.test(s.slice(j+1))){
        return {a:prev[0],title:tidyTitle(prev[1]),rest:s.slice(i),quoted:true,certain:false};
      }
      if(looksAuthor(a)||!a)return {a,title:tidyTitle(s.slice(i+1,j)),rest:s.slice(j+1),quoted:false,certain:true}}
  }
  let a=splitTop(s);
  if(a.length>=2){
    let ix=1;
    // Inverted first name already supplied: e.g. Smith, John, Book.
    if(a.length>=3&&/^[\p{Lu}][\p{L}'’.-]*(?:\s+(?:[\p{Lu}][\p{L}'’.-]*|[A-Z]\.))*$/u.test(trim(a[1]))&&trim(a[0]).split(/\s+/).length===1&& !locRE.test(trim(a[2])) && !/^\(/.test(a[2]))ix=2;
    let name=a.slice(0,ix).join(', ');
    // A plain-text title may include its publication parenthesis.
    let t=a[ix]||'', tail=a.slice(ix+1).join(', '), p=t.search(/\s+\([^)]*(?:\d{4}|:)/);
    if(p>=0){tail=t.slice(p).trim()+(tail?', '+tail:'');t=t.slice(0,p)}
    if(looksAuthor(name)&&t&&!locRE.test(trim(t)))return {a:name,title:tidyTitle(t),rest:tail,quoted:/^[‘“"']/.test(t),certain:false};
  }
  // Bibliographic prose with surname/author period + title period.
  let m=s.match(/^(.+?\p{L}{2,})\.\s+(.+?)\.\s+(.+)$/u);
  if(m&&looksAuthor(m[1]))return {a:m[1],title:tidyTitle(m[2]),rest:m[3],quoted:/^[‘“"']/.test(m[2]),certain:false};
  // Author/title separated by dash followed by date.
  m=s.match(/^(.+?)\s+[–—]\s+(.+?)(?:\s+(\([^)]*\d{4}[^)]*\)))?$/);
  if(m&&looksAuthor(m[1]))return {a:m[1],title:tidyTitle(m[2]),rest:m[3]||'',quoted:false,certain:false};
  return null;
}
function parsePublication(s) {
  let rest=trim(s), year='', publisher='',place='', edition='',editor='',translator='', volumes='',url='',doi='';
  let d=rest.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi\s*:\s*)(10\.\d{4,9}\/[^\s<>\]()]+(?:\([^)]*\)[^\s<>\]]*)?)/i);
  if(d){doi=d[1].replace(/[.,;]+$/,'');rest=rest.replace(d[0],'').trim()}
  let u=rest.match(/https?:\/\/[^\s<>\]]+/i);if(u){url=u[0].replace(/[.,;)>]+$/,'');rest=rest.replace(u[0],'')}
  let e=rest.match(/\b((?:\d+(?:st|nd|rd|th)|new|rev(?:ised)?\.?)\s+(?:edn?\.?|edition))\b/i);
  if(e){edition=e[1];rest=rest.replace(e[0],'')}
  let v=rest.match(/\b((?:\d+\s+vols?\.?|vols?\.\s*[\divxlcdm]+))\b/i);
  if(v){volumes=v[1];rest=rest.replace(v[0],'')}
  let bracket=rest.match(/\(([^()]*(?:\b(?:1[0-9]{3}|20\d{2}|21\d{2})\b|\bn\.d\.|:[^()]+))\)/i);
  let pub=bracket?bracket[1]:rest;
  // Extract editor and translator from the information preceding publication.
  let front=bracket?rest.slice(0,bracket.index):rest;
  const ed=front.match(/\b(?:ed(?:ited)?\.?\s+by|ed\.\s*|editors?\s*:)\s*([^,(]+(?:,\s*and [^,(]+)?)/i);
  if(ed){editor=trim(ed[1]);if(!bracket)pub=pub.replace(ed[0],'')}
  const tr=front.match(/\b(?:trans(?:lated)?\.?\s+by|trans\.\s*)\s*([^,(]+)/i);
  if(tr){translator=trim(tr[1]);if(!bracket)pub=pub.replace(tr[0],'')}
  let y=pub.match(yearRE);
  if(y){year=y[0];let b=trim(pub.slice(0,y.index));b=b.replace(/^\(?\s*/,'').replace(/\s*\(?\s*$/,'');
    if(b.includes(':')){let [p,...others]=b.split(':');place=trim(p);publisher=trim(others.join(':'))}
    else {
      const parts=splitTop(b).map(trim).filter(x=>!locRE.test(x));
      if(parts.length>1 && /^[\p{Lu}][\p{L}.\s-]+$/u.test(parts[0]) && !/press|publisher|books|house|company|university/i.test(parts[0])){place=parts.shift();publisher=parts.join(', ')}
      else publisher=parts.join(', ');
    }
    publisher=publisher.replace(/^\(|\)$/g,'').trim();
    // Date-first APA-ish notes may put publication after the year.
    if(!publisher&&!bracket){let after=trim(pub.slice(y.index+y[0].length).replace(/^\s*\)/,''));after=stripLocator(after);if(after&&!locRE.test(after))publisher=after}
  }else if(/\bn\.d\./i.test(pub)){year='n.d.';publisher=trim(pub.replace(/\bn\.d\./i,''))}
  else{
    let b=stripLocator(pub).replace(/^\s*\(|\)\s*$/g,'').trim();
    if(b&&!locRE.test(b)&&!/^\d|^ch\.|^bk\.|^section|^s\.v\./i.test(b)&&/\p{L}/u.test(b)){
      if(b.includes(':')){let [p,...others]=b.split(':');place=trim(p);publisher=trim(others.join(':'))}
      else if(/press|publish|books|university|house|verlag|gesellschaft|sons|company|inc\.|ltd\./i.test(b))publisher=trim(b)
    }
  }
  return {year,publisher,place,edition,editor,translator,volumes,doi,url};
}
function journalData(s){
  let raw=trim(s), doi='',url='';
  const d=raw.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|\bdoi\s*:\s*)(10\.\d{4,9}\/[^\s<>\])]+)/i);
  if(d){doi=d[1].replace(/[.,;]+$/,'');raw=trim(raw.replace(d[0],''))}
  let u=raw.match(/https?:\/\/[^\s<>\]]+/i);if(u){url=u[0].replace(/[.,;)>]+$/,'');raw=trim(raw.replace(u[0],''))}
  let journal='', volume='',issue='',year='',pages='',pageConfidence=false;
  let y=raw.match(yearRE);if(y)year=y[0];
  let left=y?trim(raw.slice(0,y.index).replace(/\(\s*$/,'')):raw;
  let v=left.match(/(?:,?\s+|^)(?:vol(?:ume)?\.?\s*)?(\d+)(?:\s*(?:[.,:]\s*(?:no\.?\s*)?|\(\s*|\s+no\.?\s*|\s+issue\s+)(\d+)\)?)?$/i);
  if(v){volume=v[1];issue=v[2]||'';journal=trim(left.slice(0,v.index))}
  else journal=trim(left.replace(/\b(?:vol\.?|no\.?)\s*$/i,''));
  let tail=y?raw.slice(y.index+year.length).replace(/^\s*\)\s*/, '').trim():'';
  let r=tail.match(rangeRE);if(r){pages=r[0].replace(/\s*[-–—]\s*/,'–');pageConfidence=true}
  // Chicago/MLA may have a journal title with year after volume issue, or year before volume.
  if(!volume&&tail){
    let m=tail.match(/^[,\s]*vol\.?\s*(\d+)(?:\s*,?\s*no\.?\s*(\d+))?/i);
    if(m){volume=m[1];issue=m[2]||''}
  }
  if(!year&&!volume&&journal){let a=splitTop(journal);if(a.length>1&&locRE.test(trim(a.at(-1))))journal=trim(a[0]);if(locRE.test(journal))journal=''}
  return {journal,volume,issue,year,pages,doi,url,pageConfidence};
}
function chapterData(s){
  let x=s.replace(/^\s*[,.:]\s*/,'').replace(/^in\s+/i,'').trim(),container='',rest='';
  let i=x.indexOf(OPEN), j=x.indexOf(CLOSE,i+1);
  if(i>=0&&j>=0){container=tidyTitle(x.slice(i+1,j));rest=x.slice(j+1)}
  else{let p=x.search(/\s*\((?=[^)]*\d{4})|,\s*(?:ed\.|edited|eds\.|trans\.)/i);let arr=splitTop(x);if(p>=0){container=tidyTitle(x.slice(0,p));rest=x.slice(p)}else{container=tidyTitle(arr.shift()||'');rest=arr.join(', ')}}
  let b=parsePublication(rest);
  let tail=rest.includes(')')?rest.slice(rest.lastIndexOf(')')+1):rest;
  let range=tail.match(rangeRE);
  return {...b,container,pages:range?range[0].replace(/\s*[-–—]\s*/,'–'):''}
}
function parseOne(raw, noteNo){
  let s=clean(removePrefix(raw)).replace(/^\s*\d+[.)]\s*/,'').trim();
  if(!s)return {skip:true};
  if(/^(?:ibid\.?|idem\.?|id\.?|ibidem)(?=\s|[,.;:]|$)/i.test(s))return {skip:true,short:true};
  if(/^(?:\d+\s*)?(?:[1-3]\s*)?(?:Gen(?:esis)?|Exod?(?:us)?|Lev(?:iticus)?|Matt?(?:hew)?|Mark|Luke|John|Acts|Rom(?:ans)?|Ps(?:alms)?|Isa(?:iah)?|Rev(?:elation)?|Heb(?:rews)?|Cor(?:inthians)?|Phil(?:ippians)?|Gal(?:atians)?|Eph(?:esians)?|Ezek(?:iel)?|Dan(?:iel)?|Jer(?:emiah)?)\.?\s+\d+[:.]\d+/i.test(s))return {review:'Scripture or other canonical reference (not automatically included)'};
  // Detect Zotero-like APA date-first quotation, with clear source metadata.
  let ap=s.match(/^(.+?)\s*\(((?:1[0-9]{3}|20\d{2})[a-z]?)\)\.\s+(.+)$/);
  if(ap&&looksAuthor(ap[1]))s=ap[1]+', '+ap[3].replace(/\.\s*$/,'')+', '+ap[2];
  let p=splitAuthorTitle(s);
  if(!p)return {review:'Could not separate the author and title'};
  let {authors,editor:editorRole}=parseAuthors(p.a), title=p.title, rest=trim(p.rest);
  // Ignore or review prose-looking title guesses.
  if(!title||title.length>400||/^(?:p{1,2}\.|\d|op\. cit\.|loc\. cit\.)/i.test(title))return {review:'Short reference or unclear title'};
  let r={authors,title,kind:'book',year:'',publisher:'',place:'',source:[noteNo],raw:[strip(raw)],editorRole,issues:[]};
  if(p.quoted){
    if(/^in\s+/i.test(rest)){r.kind='chapter';Object.assign(r,chapterData(rest))}
    else if(/https?:\/\//i.test(rest)&&!yearRE.test(rest)&&!/[,(]\s*\d+\s*\(/.test(rest)){r.kind='web';let u=rest.match(/https?:\/\/[^\s<>]+/i);r.url=u?.[0]?.replace(/[.,;)>]+$/,'');r.container=trim(rest.replace(u?.[0]||'',''))}
    else {r.kind='article';Object.assign(r,journalData(rest))}
  } else Object.assign(r,parsePublication(rest));
  // Full citation information even when author/title markup was inconsistent.
  if(r.kind==='book'&&r.publisher&&/^(?:p{1,2}\.|\d+[–-]?\d*|at\s+\d)/i.test(r.publisher))r.publisher='';
  const evidence=Boolean(r.year||r.publisher||r.journal||r.container||r.doi||r.url);
  if(!evidence){r.short=true;if(!p.certain && (!rest||locRE.test(rest))&&authors.length===0)return {review:'No identifiable publication information'}}
  if(!p.certain)r.issues.push('Title inferred from punctuation');
  if(!evidence)r.issues.push('Short or incomplete citation');
  if(!authors.length)r.issues.push('Author not identified');
  if(r.kind==='article'&&r.pages)r.issues.push('Verify that the page range is the whole article, not just the cited passage');
  if(r.kind==='chapter'&&r.pages)r.issues.push('Verify that the page range is the whole chapter, not just the cited passage');
  if(r.kind==='article'&&!r.journal&&r.short) r.short=true;
  return {record:r}
}
function sameAuthor(a,b){
  if(!authorLast(a)||!authorLast(b))return !authorLast(a)&&!authorLast(b);
  if(norm(authorLast(a))!==norm(authorLast(b)))return false;
  let x=a.authors[0].given,y=b.authors[0].given;
  return !x||!y||norm(x)===norm(y)||norm(initials(x))===norm(initials(y));
}
function compatible(a,b){
  return sameAuthor(a,b)&&(!a.year||!b.year||a.year===b.year)&&(!a.edition||!b.edition||norm(a.edition)===norm(b.edition))&&(!a.publisher||!b.publisher||norm(a.publisher)===norm(b.publisher)||norm(a.publisher).includes(norm(b.publisher))||norm(b.publisher).includes(norm(a.publisher)));
}
function sameTitle(a,b,short=false){
  let x=nTitle(a.title),y=nTitle(b.title);
  return x===y||short&&(x.startsWith(y+' ')||y.startsWith(x+' '));
}
function enrich(a,b){
  // Retain a single source entry, using the fuller given names and metadata.
  if((b.authors?.length||0)>(a.authors?.length||0)||(b.authors[0]?.given?.length||0)>(a.authors[0]?.given?.length||0))a.authors=b.authors;
  if(b.title.length>a.title.length && (!b.short||a.short))a.title=b.title;
  if(a.short&&!b.short)a.kind=b.kind;
  for(let k of ['year','publisher','place','edition','editor','translator','volumes','journal','volume','issue','pages','container','doi','url']){
    if(!a[k]&&b[k])a[k]=b[k];
  }
  a.source=[...new Set([...a.source,...b.source])];a.raw=[...new Set([...a.raw,...b.raw])];
  a.issues=[...new Set([...a.issues,...b.issues])];a.short=a.short&&b.short;
  if(!a.short)a.issues=a.issues.filter(x=>x!=='Short or incomplete citation');
  return a
}
export function analyzeNotes(notes){
  let records=[], partials=[], review=[], duplicateCount=0, shorthand=0;
  for(let i=0;i<notes.length;i++){
    let note=typeof notes[i]==='string'?{text:notes[i],id:i+1}:notes[i];
    for(let s of splitCitations(clean(note.text))){
      let p=parseOne(s,note.id??i+1);
      if(p.skip){if(p.short)shorthand++;continue}
      if(!p.record){review.push({note:note.id??i+1,text:strip(s),reason:p.review});continue}
      let r=p.record;if(r.short){partials.push(r);continue}
      const matches=records.filter(q=>(r.doi&&q.doi&&norm(r.doi)===norm(q.doi))||(compatible(q,r)&&sameTitle(q,r)));
      if(matches.length===1){enrich(matches[0],r);duplicateCount++}else records.push(r)
    }
  }
  for(let r of partials){
    let matches=records.filter(q=>compatible(q,r)&&sameTitle(q,r,true));
    if(matches.length===1){enrich(matches[0],r);duplicateCount++}
    else if(matches.length>1){review.push({note:r.source.join(', '),text:r.raw.join('; '),reason:'Short citation matches more than one work'});}
    else {
      let existing=records.filter(q=>compatible(q,r)&&sameTitle(q,r));
      if(existing.length===1){enrich(existing[0],r);duplicateCount++}
      else records.push(r)
    }
  }
  records.sort((a,b)=>(authorLast(a)||a.title).localeCompare(authorLast(b)||b.title,undefined,{sensitivity:'base'})||nTitle(a.title).localeCompare(nTitle(b.title))||String(a.year).localeCompare(String(b.year)));
  return {records,review,duplicateCount,shorthand,noteCount:notes.length}
}
const pubYear = r=>r.year||missing('publication date');
const pubName = r=>r.publisher||missing('publisher');
const placePub = r=>(r.place&&(/^1[0-8]/.test(r.year)||!r.publisher)?r.place+': ':'')+pubName(r);
const mhraPub=r=>'('+esc(placePub(r))+', '+esc(pubYear(r))+')';
const extra = (r,style)=>r.doi?(style==='mhra'?'doi:'+esc(r.doi):'https://doi.org/'+esc(r.doi)):r.url?esc(r.url):'';
const parts=(...v)=>v.filter(Boolean).join(', ');
const dots=(...v)=>v.filter(Boolean).map(x=>x.replace(/\.$/, '').replace(/”$/, '.”')).map((x,i,a)=>x.endsWith('.”')&&i<a.length-1?x+' ':x+(i<a.length-1?'. ':x.endsWith('.”')?'':'.')).join('');
const sentenceCase=s=>s? s.charAt(0).toUpperCase()+s.slice(1):s;
export function formatRecord(r,style='mhra'){
  let a=esc(authorsText(r,style)), t=esc(r.title||missing('title')), ti=ital(r.title||missing('title')), y=esc(pubYear(r)), p=esc(pubName(r)), ed=esc(r.editor||missing('editor')),
    j=ital(r.journal||missing('journal title')), c=ital(r.container||missing('book title')), pg=esc(r.pages||missing('page range')), v=esc(r.volume||missing('volume')), issue=esc(r.issue||''), e=esc(r.edition), tr=esc(r.translator), vol=esc(r.volumes), link=extra(r,style);
  // Avoid pretending to know page spans, editors, or dates that were absent in the notes.
  if(style==='mhra'){
    if(r.editorRole)a+=' (ed.)';
    if(r.kind==='article')return parts(a,'‘'+t+'’',j,v+(issue?'.'+issue:'.'+missing('issue number'))+' ('+y+')','pp. '+pg,link||missing('DOI'));
    if(r.kind==='chapter')return parts(a,'‘'+t+'’','in '+c,'ed. by '+ed+' '+mhraPub(r),'pp. '+pg,link);
    if(r.kind==='web')return parts(a,'‘'+t+'’',r.container?ital(r.container):missing('website'),y,link||missing('URL'));
    return parts(a,parts(ti,e,r.editor?'ed. by '+esc(r.editor):'',tr?'trans. by '+tr:'',vol)+' '+mhraPub(r),link)
  }
  if(style==='chicago'){
    if(r.editorRole)a+=', ed.';
    if(r.kind==='article')return dots(a,'“'+t+'”',j+' '+v+(issue?', no. '+issue:'')+' ('+y+'): '+pg,link);
    if(r.kind==='chapter')return dots(a,'“'+t+'”','In '+c+', edited by '+ed,p+', '+y,link);
    if(r.kind==='web')return dots(a,'“'+t+'”',r.container?ital(r.container):missing('website'),y,link||missing('URL'));
    return dots(a,ti,e,r.editor?'Edited by '+esc(r.editor):'',tr?'Translated by '+tr:'',vol,(r.place&&/^1[0-8]/.test(r.year)?esc(r.place)+': ':'')+p+', '+y,link)
  }
  if(style==='mla'){
    if(r.editorRole)a+=', editor';
    let tail=r.kind==='article'?parts(j,'vol. '+v,issue?'no. '+issue:'',y,'pp. '+pg,link):r.kind==='chapter'?parts(c,'edited by '+ed,p,y,'pp. '+pg,link):r.kind==='web'?parts(r.container?ital(r.container):missing('website'),y,link||missing('URL')):parts(e,r.editor?'edited by '+esc(r.editor):'',tr?'translated by '+tr:'',vol,p,y,link);
    return dots(a,r.kind==='book'?ti:'“'+t+'”',tail)
  }
  // APA 7; casing is deliberately preserved to avoid altering proper nouns.
  if(r.editorRole)a+=' (Ed.)';
  if(r.kind==='article')return dots(a+' ('+y+')',t,j+', '+ital(r.volume||missing('volume'))+(issue?'('+issue+')':'')+', '+pg,link);
  if(r.kind==='chapter')return dots(a+' ('+y+')',t,'In '+ed+' (Ed.), '+c+' (pp. '+pg+')',p,link);
  if(r.kind==='web')return dots(a+' ('+y+')',ti,r.container?esc(r.container):missing('website'),link||missing('URL'));
  return dots(a+' ('+y+')',ti+(e?' ('+e+')': ''),r.editor?'Edited by '+esc(r.editor):'',tr?'Translated by '+tr:'',p,link)
}
export function formatBibliography(records,style){
  return records.map(r=>formatRecord(r,style))
}
export function countMissing(r,style){
  return (formatRecord(r,style).match(/\[[A-Z ]+ MISSING\]/g)||[]).length
}
